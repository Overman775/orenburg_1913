import { DirectionalLight, Frustum, Matrix4, ShaderChunk, Sphere } from 'three';

const STATIC_LAYER = 20;
const DYNAMIC_LAYER = 21;
export const SECTION_SELECTION_LAYER = 22;

// Test a swept, conservative actor envelope. A person outside the view can
// still project a shadow into it. Reject only when one plane separates the
// entire sweep (including the ground intersection) from the camera frustum.
export function shadowCanReachView(frustum, sphere, sun, groundY) {
  const radius = sphere.radius + .20;
  const distance = Math.max(0,sphere.center.y + radius - groundY)/sun.y;
  for (const plane of frustum.planes) {
    const reach = Math.max(0, -plane.normal.dot(sun)*distance);
    if (plane.distanceToPoint(sphere.center) + reach < -radius) return false;
  }
  return true;
}

export function actorShadowFilter(bounds, proxies, groundY = -2) {
  const matrix = new Matrix4();
  const frustum = new Frustum();
  const sphere = new Sphere();
  const slots = bounds.map(group => ({
    group, active:true, meshes:group.meshes.map(mesh=>proxies?.get(mesh) ?? mesh)
      .filter(mesh=>mesh.layers.isEnabled(DYNAMIC_LAYER)),
  }));
  const stats = { total:slots.length, active:slots.length, skipped:0 };
  return {
    stats,
    update(camera,sun) {
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix,camera.coordinateSystem,camera.reversedDepth);
      let changed = false;
      stats.active = stats.skipped = 0;
      for (const slot of slots) {
        const {group,meshes} = slot;
        sphere.copy(group.sphere).applyMatrix4(group.anchor.matrixWorld);
        const on = shadowCanReachView(frustum,sphere,sun,groundY);
        if (on) stats.active++;
        else stats.skipped += meshes.length;
        if (on === slot.active) continue;
        for (const mesh of meshes) {
          if (on) mesh.layers.enable(DYNAMIC_LAYER);
          else mesh.layers.disable(DYNAMIC_LAYER);
        }
        slot.active = on;
        changed = true;
      }
      return changed;
    },
  };
}
const SUN_SHADOW = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';

export function combineDirectionalShadows(chunk = ShaderChunk.lights_fragment_begin) {
  if (!chunk.includes(SUN_SHADOW)) throw new Error('Изменился шейдер направленных теней Three.js');
  return chunk.replace(SUN_SHADOW, `
    #if ( UNROLLED_LOOP_INDEX == 0 ) && NUM_DIR_LIGHT_SHADOWS == 2
      if ( directLight.visible && receiveShadow ) {
        DirectionalLightShadow movingShadow = directionalLightShadows[ 1 ];
        float staticVisibility = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
        float movingVisibility = getShadow( directionalShadowMap[ 1 ], movingShadow.shadowMapSize, movingShadow.shadowIntensity, movingShadow.shadowBias, movingShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] );
        directLight.color *= min( staticVisibility, movingVisibility );
      }
    #elif ( UNROLLED_LOOP_INDEX == 1 ) && NUM_DIR_LIGHT_SHADOWS == 2
      // The second light has no radiance. Its depth was consumed above.
      directLight.color = vec3(0.0);
    #else
      ${SUN_SHADOW}
    #endif`);
}

function moves(mesh, animated) {
  if (mesh.isSkinnedMesh) return true;
  for (let node = mesh; node; node = node.parent) {
    if (animated.has(node) || node.userData.dynamicShadow === true) return true;
  }
  return false;
}

export function selectStaticShadowLayer(model, sun) {
  sun.shadow.camera.layers.set(STATIC_LAYER);
  model.traverse((mesh) => {
    if (mesh.isMesh && mesh.castShadow) mesh.layers.enable(STATIC_LAYER);
  });
}

export function installSplitShadows(scene, model, sun, animated, nodeLighting=false) {
  // Keep the real sun first in Three's directional light list. The second light contributes only a depth map.
  const dynamicSun = new DirectionalLight(0xffffff, 0);
  dynamicSun.castShadow = true;
  sun.shadow.camera.layers.set(STATIC_LAYER);
  dynamicSun.shadow.camera.layers.set(DYNAMIC_LAYER);
  sun.shadow.autoUpdate = false;
  dynamicSun.shadow.autoUpdate = false;
  scene.add(dynamicSun, dynamicSun.target);
  const materials = new Set();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.layers.disable(STATIC_LAYER);
    mesh.layers.disable(DYNAMIC_LAYER);
    mesh.layers.enable(moves(mesh, animated) ? DYNAMIC_LAYER : STATIC_LAYER);
    if(!nodeLighting)for (const material of [].concat(mesh.material)) if (material.isMeshStandardMaterial) materials.add(material);
  });
  // WebGPU combines both depth maps in gpu/renderer.js. A GLSL cache
  // callback copied into a NodeMaterial supersedes its graph hash. Distinct
  // shutters, wood, painted frames and their samplers then share the first
  // shader built for a given vertex layout.
  if(nodeLighting)return dynamicSun;
  const lighting = combineDirectionalShadows();
  for (const material of materials) {
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lighting);
    };
    material.customProgramCacheKey = () => `${key}:split-sun-shadow`;
    material.needsUpdate = true;
  }
  return dynamicSun;
}
