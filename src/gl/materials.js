import { DataTexture, LinearFilter, Vector3 } from 'three';
import { fromLocal } from '../coordinates.js';
import { fieldGLSL } from '../baked-sky.js';
import { field, luminousKind, nightLamps, streetLamps, windowField } from '../window-field.js';

// One atlas for both floors and the same lantern centres as the WebGPU
// scene. Evaluate diffuse light only, skipping both sources in daylight.
const along = fromLocal(1, 0, 0);
const localLight = lampCount => /* glsl */ `
  uniform float b01Power;
  uniform sampler2D b01Windows;
  uniform vec4 b01Lamps[${lampCount}];

  vec3 b01Street(vec3 v) {
    const vec2 axis = vec2(${along.x}, ${along.z});
    return vec3(dot(v.xz, axis), dot(v.xz, vec2(-axis.y, axis.x)), v.y);
  }

  vec3 b01Light(vec3 point, vec3 n, vec3 base, float kind) {
    vec3 light = vec3(0.);
    if (b01Power > .001) {
      vec4 lamp = vec4(0.);
      float d = 220.;
      for (int j = 0; j < ${lampCount}; j++) {
        vec3 v = b01Lamps[j].xyz - point;
        float r = dot(v,v);
        if (r < d) {
          d = r;
          lamp = vec4(v, b01Lamps[j].w);
        }
      }
      float reach = lamp.w < .4 ? 67. : 220.;
      float fade = max(0., 1. - (d/reach)*(d/reach));
      float cosine = max(0., dot(n, lamp.xyz)) * inversesqrt(max(.0001, d));
      light = base * vec3(1., .641, .327) * (cosine * fade * fade * lamp.w * 52. / (d + .89));

      vec2 uv = (point.xy - vec2(${field.s}., ${field.t}.)) / vec2(${field.length}., ${2*field.width}.);
      uv.y += .5 * step(4.46, point.z);
      vec4 room = texture2D(b01Windows, uv);
      float power = room.a * smoothstep(0., .58, abs(point.z - 4.46)) * (1. - smoothstep(8.2, 9.9, point.z));
      vec3 delta = vec3((room.xy * 255. - 128.) / 15., room.z * 12.75 - point.z);
      float q = dot(delta, delta);
      cosine = max(0., dot(n, delta)) * inversesqrt(max(.0001, q));
      light += base * vec3(1., .533, .21) * (cosine * power * 6.6 / (q + 1.64));

      if (kind > .5 && kind < 1.5) {
        light += vec3(8.9, 5.31, 2.01) * (1. - smoothstep(.26, .32, sqrt(d)));
      } else if (kind >= 1.5) {
        float spread = mix(1., .32, smoothstep(.1, 2.75, sqrt(q)));
        light += vec3(1., .472, .153) * power * spread * (kind < 2.5 ? 1.34 : .56);
      }
    }
    return light * b01Power;
  }
`;

function installLighting(material, flat, uniforms, light) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const kind = flat ? 'vB01Surface.z' : luminousKind(material.name).toFixed(1);
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = light + shader.fragmentShader.replace('#include <lights_fragment_end>', `
      ${uniforms.b01SkyField ? 'irradiance *= skyVisibility(b01Street(cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition));' : ''}
      #include <lights_fragment_end>
      mat3 toWorld = transpose(mat3(viewMatrix));
      totalEmissiveRadiance += b01Light(b01Street(cameraPosition - toWorld * vViewPosition),
        b01Street(toWorld * normal), material.diffuseColor * (1. - material.metalness) * RECIPROCAL_PI, ${kind});
    `);
  };
  material.customProgramCacheKey = () => `${key}:gl-light:${kind}`;
}

// WebGLRenderer keeps the last program layout on the material. Shared
// ironwork and mouldings mix tangent-space and plain vertices in every
// camera view. Cache one material per layout without copying any texture.
export function splitLayouts(root){
  const families=new Map();
  let clones=0;
  root.traverse(mesh=>{
    const material=mesh.material;
    if(!mesh.isMesh || mesh.isSkinnedMesh || !mesh.layers.isEnabled(0) ||
       !material.isMeshStandardMaterial || material.transparent || !material.name.startsWith('B01.'))return;
    const {tangent,color}=mesh.geometry.attributes;
    const layout=(mesh.isInstancedMesh?1:0) | (tangent && (material.normalMap||material.anisotropy>0)?2:0) |
      (material.vertexColors && color?.itemSize===4?4:0);
    let variants=families.get(material);
    if(!variants){
      variants=new Map([[layout,material]]);
      families.set(material,variants);
    }
    if(!variants.has(layout)){
      const copy=material.clone();
      copy.onBeforeCompile=material.onBeforeCompile;
      copy.customProgramCacheKey=material.customProgramCacheKey;
      variants.set(layout,copy);
      clones++;
    }
    mesh.material=variants.get(layout);
  });
  return clones;
}

export function prepareGl(world, stats) {
  if(world.profile.stablePrograms)stats.layoutVariants=splitLayouts(world.model);
  const tint = new Vector3(1, 1, 1);
  const { windows = [], meshes = 0 } = world.openings ?? {};
  const lamps = world.front109 ? nightLamps : streetLamps;
  const light = localLight(lamps.length) + (world.skyField ? fieldGLSL : '');
  const power = { value: 0 };
  let uniforms;
  if (world.openings) {
    const { data, width, height } = windowField(windows);
    const image = new DataTexture(data, width, height);
    image.minFilter = image.magFilter = LinearFilter;
    image.needsUpdate = true;
    uniforms = {
      ...(world.skyField && { b01SkyField: { value: world.skyField } }),
      b01Power: power,
      b01Lamps: { value: new Float32Array(lamps.flat()) },
      b01Windows: { value: image },
    };
  }
  const seen = new Set();
  stats.glass = 0;
  world.model.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (const material of [].concat(mesh.material)) {
      if (seen.has(material)) continue;
      seen.add(material);
      if (material.uniforms?.glassTint) {
        material.uniforms.glassTint.value = tint;
        stats.glass++;
      } else if (uniforms && material.isMeshStandardMaterial) {
        installLighting(material, mesh.geometry.hasAttribute('b01Surface'), uniforms, light);
      }
    }
  });
  stats.materials = seen.size;
  const upper = windows.filter(w => w.level).length;
  world.lanterns = {
    stats: { fixtures: lamps.length, glass: meshes, upper, lower: windows.length - upper },
    set(profile) {
      power.value = profile.sky[3];
      tint.fromArray(profile.glass);
    },
  };
}
