import { DataTexture, DoubleSide, FrontSide, Matrix3, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { fromLocal, localCoordinates } from './coordinates.js';
import { sourceRecord } from './static-meshes.js';
import { paneDistances, paneGrain } from './pane-edges.js';

const ALONG = fromLocal(1, 0, 0);
const ACROSS = fromLocal(0, 1, 0);

const vertexShader = /* glsl */ `
  #ifdef HAND_GLASS
    attribute vec4 edgeMetres;
    varying vec4 paneEdges;
  #endif
  varying vec3 panePosition;
  varying vec3 paneViewNormal;
  void main() {
    panePosition = (modelMatrix * vec4(position, 1.0)).xyz;
    paneViewNormal = normalize(normalMatrix * normal);
    #ifdef HAND_GLASS
      paneEdges = edgeMetres;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  #ifdef HAND_GLASS
    uniform sampler2D grain;
    uniform float surfaceWear;
    varying vec4 paneEdges;
  #endif
  uniform sampler2D probeMap;
  uniform vec3 glassTint;
  uniform sampler2D alternateMap;
  uniform vec3 probePosition;
  uniform vec3 alternatePosition;
  uniform vec3 streetAlong;
  uniform vec3 streetAcross;
  uniform vec4 probePlane;
  uniform float gain;
  uniform float haze;
  uniform float reflectanceGain;
  uniform float absorption;
  uniform float splitS;
  uniform bool hasAlternate;
  uniform vec4 alternatePlane;
  uniform vec4 alternateOptical;
  varying vec3 panePosition;
  varying vec3 paneViewNormal;

  vec3 parallaxDirection(vec3 point, vec3 ray, vec3 origin, vec4 plane) {
    float distanceToHit = 150.0;
    bool valid = false;
    vec3 facadeNormal = plane.w == 1.0 ? streetAlong : streetAcross;
    float component = dot(ray, facadeNormal);
    if (plane.w < 2.0 && abs(component) > 0.0001) {
      float d = (plane.x - dot(point, facadeNormal)) / component;
      float height = point.y + d * ray.y;
      if (d > 0.01 && d < distanceToHit && height >= plane.z && height <= plane.y) {
        distanceToHit = d;
        valid = true;
      }
    }
    if (ray.y < -0.0001) {
      float d = (plane.z - point.y) / ray.y;
      if (d > 0.01 && d < distanceToHit) {
        distanceToHit = d;
        valid = true;
      }
    }
    return valid ? normalize(point + ray * distanceToHit - origin) : ray;
  }

  float paneFresnel(float cosine) {
    const float ior = 1.52;
    float transmitted = sqrt(max(0.0, 1.0 - (1.0 - cosine * cosine) / (ior * ior)));
    float s = (cosine - ior * transmitted) / (cosine + ior * transmitted);
    float p = (ior * cosine - transmitted) / (ior * cosine + transmitted);
    float interfaceReflection = 0.5 * (s * s + p * p);
    return 2.0 * interfaceReflection / (1.0 + interfaceReflection);
  }

  void main() {
    vec3 eye = normalize(cameraPosition - panePosition);
    vec3 normal = normalize(transpose(mat3(viewMatrix)) * paneViewNormal);
    if (dot(normal, eye) < 0.0) normal = -normal;
    bool useAlternate = hasAlternate && dot(panePosition, streetAlong) < splitS;
    vec3 origin = useAlternate ? alternatePosition : probePosition;
    vec4 plane = useAlternate ? alternatePlane : probePlane;
    vec4 optical = useAlternate ? alternateOptical : vec4(gain, haze, reflectanceGain, absorption);
    #ifdef HAND_GLASS
      vec3 axis = plane.w == 1.0 ? streetAcross : streetAlong;
      vec2 wall = vec2(dot(panePosition,axis),panePosition.y);
      float detail = (1.-smoothstep(6.,20.,length(cameraPosition-panePosition)))*surfaceWear;
      // Slightly irregular plate glass, fixed to each facade in metre space.
      vec2 ripple = vec2(
        texture2D(grain,wall*vec2(3.7,1.2)/128.).r,
        texture2D(grain,wall*vec2(1.1,3.8)/128.+.5).r
      )-.5;
      normal = normalize(normal + (axis*ripple.x + vec3(0.,ripple.y,0.))*.009*detail);
      float fibres = texture2D(grain,wall*vec2(1.51,.13)).r;
      float stain = texture2D(grain,wall*vec2(.127,.081)).r;
      float lowerEdge = exp(-paneEdges.z*20.);
      float frame = exp(-min(min(paneEdges.x,paneEdges.y),min(paneEdges.z,paneEdges.w))*36.);
      float dust = detail * ((lowerEdge*.066+frame*.117)*(.13+stain*.68+fibres*.42)
        + .019*smoothstep(.4,.94,stain)*(.32+fibres));
      // Dust settles in the corners below the reach of a wiping cloth.
      float sideEdge = exp(-min(paneEdges.x,paneEdges.y)*12.);
      float corner = sideEdge*exp(-paneEdges.z*6.);
      dust += detail * (corner*.115 + sideEdge*.031) * (.2+stain*.8+fibres*.44);
    #endif
    vec3 ray = parallaxDirection(panePosition, reflect(-eye, normal), origin, plane);
    float u = 0.5 + atan(dot(ray, streetAcross), dot(ray, streetAlong)) / 6.28318530718;
    float v = 0.5 + asin(clamp(ray.y, -1.0, 1.0)) / 3.14159265359;
    vec3 reflection = (useAlternate ? texture2D(alternateMap, vec2(u, v)).rgb : texture2D(probeMap, vec2(u, v)).rgb) * optical.x;
    float fresnel = min(0.98, paneFresnel(clamp(dot(normal, eye), 0.0, 1.0)) * optical.z);
    float scatter = optical.y * (1.0 - fresnel);
    #ifdef HAND_GLASS
      scatter += dust * (1.0-fresnel);
      reflection *= 1.0-dust*.74;
    #endif
    float alpha = min(0.99, fresnel + scatter + optical.w * (1.0 - fresnel));
    vec3 veiling = vec3(0.12, 0.15, 0.15);
    #ifdef HAND_GLASS
      veiling = mix(veiling,vec3(.27,.236,.175),smoothstep(.0,.064,dust));
    #endif
    gl_FragColor = vec4(glassTint * (reflection * fresnel + veiling * scatter) / max(alpha, 0.001), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function probeDirectionUV(direction) {
  const ray = direction.clone().normalize();
  return [0.5 + Math.atan2(ray.dot(ACROSS), ray.dot(ALONG)) / (2 * Math.PI),
    0.5 + Math.asin(Math.max(-1, Math.min(1, ray.y))) / Math.PI];
}

export function selectProbe(probes, point, record) {
  const { s, t } = localCoordinates(point.x, -point.z);
  let nearest = null, distance = Infinity;
  for (const probe of probes) {
    const [ps, pt] = probe.stz;
    if (probe.passports && !probe.passports.includes(record.passportId)) continue;
    if (probe.nodes && !probe.nodes.includes(record.stableId)) continue;
    if (Math.abs(s - ps) > probe.radiusS || Math.abs(t - pt) > probe.radiusT || point.y > probe.maxHeight) continue;
    const range = Math.hypot(s - ps, t - pt);
    if (range < distance) {
      nearest = probe;
      distance = range;
    }
  }
  return nearest;
}

function hasOpposingFaces(node, facingAxis) {
  const normal = node.geometry.getAttribute('normal');
  if (!normal) return false;
  const matrix = new Matrix3().getNormalMatrix(node.matrixWorld);
  const direction = new Vector3();
  let facing = false, opposite = false;
  for (let index = 0; index < normal.count; index++) {
    direction.fromBufferAttribute(normal, index).applyNormalMatrix(matrix);
    const cosine = direction.dot(facingAxis);
    facing ||= cosine > 0.55;
    opposite ||= cosine < -0.55;
    if (facing && opposite) return true;
  }
  return false;
}

export function glassFacadePlane(probe) {
  const transverse = Number.isFinite(probe.facadeS);
  const alongStreet = Number.isFinite(probe.facadeT);
  return [transverse ? probe.facadeS : alongStreet ? probe.facadeT : 0,
    probe.facadeTop ?? 15, probe.groundZ ?? 0, transverse ? 1 : alongStreet ? 0 : 2];
}

function paneMaterial(probe, texture, side, tuned, alternate, alternateTexture, grain, wear) {
  const [s, t, z] = probe.stz;
  const optical = tuned ? { ...probe, ...probe.tuned } : probe;
  const alternateOptions = alternate ? (tuned ? { ...alternate, ...alternate.tuned } : alternate) : optical;
  const material = new ShaderMaterial({
    name: `B01.Glass probe ${probe.id}`,
    defines: grain ? {HAND_GLASS:1} : {},
    transparent: true, depthWrite: false, toneMapped: true, side, vertexShader, fragmentShader,
    uniforms: {
      ...(grain && {grain:{value:grain},surfaceWear:{value:wear}}),
      probeMap: { value: texture }, probePosition: { value: fromLocal(s, t, z) },
      glassTint: { value: new Vector3(1, 1, 1) },
      streetAlong: { value: ALONG }, streetAcross: { value: ACROSS },
      probePlane: { value: glassFacadePlane(optical) },
      gain: { value: optical.gain ?? 1 }, haze: { value: optical.haze ?? 0.015 },
      reflectanceGain: { value: optical.reflectanceGain ?? 1 }, absorption: { value: optical.absorption ?? 0 },
      hasAlternate: { value: Boolean(alternate) }, splitS: { value: probe.splitS ?? 0 },
      alternateMap: { value: alternateTexture ?? texture }, alternatePosition: { value: fromLocal(...(alternate?.stz ?? probe.stz)) },
      alternatePlane: { value: glassFacadePlane(alternateOptions) },
      alternateOptical: { value: [alternateOptions.gain ?? 1, alternateOptions.haze ?? 0.015,
        alternateOptions.reflectanceGain ?? 1, alternateOptions.absorption ?? 0] },
    },
  });
  material.forceSinglePass = true;
  return material;
}

async function decodeProbes(manager, base, probes, count) {
  const pool = [];
  const textures = new Map();
  const pending = new Map();
  let failed;
  const fail = (reason) => {
    failed = reason;
    for (const job of pending.values()) job.reject(reason);
    pending.clear();
  };
  try {
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('./reflections.worker.js', import.meta.url), { type: 'module' });
      pool.push(worker);
      worker.onerror = (event) => fail(new Error(event.message || 'Не запустился декодер HDR'));
      worker.onmessage = ({ data: { index, image, error } }) => {
        const job = pending.get(index);
        if (!job) return;
        pending.delete(index);
        if (error) return job.reject(new Error(error));
        job.resolve(image);
      };
    }
    await Promise.all(probes.map(async (probe,index) => {
      const path = manager.resolveURL(new URL(probe.file, document.baseURI).href);
      const response = await fetch(path, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`${probe.file} — HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      if (failed) throw failed;
      const image = await new Promise((resolve,reject) => {
        pending.set(index, {resolve,reject});
        pool[index % count].postMessage({ index, bytes }, [bytes]);
      });
      const { width, height, data, type, colorSpace, minFilter, magFilter, generateMipmaps, flipY } = image;
      const texture = new DataTexture(data,width,height);
      Object.assign(texture,{ type,colorSpace,minFilter,magFilter,generateMipmaps,flipY,wrapS:RepeatWrapping });
      texture.needsUpdate = true;
      textures.set(probe.id,texture);
    }));
    return textures;
  } catch (error) {
    fail(error);
    throw error;
  } finally {
    for (const worker of pool) worker.terminate();
  }
}

export async function loadGlassTextures(manager, base, probes, workers = 0) {
  if (workers && typeof Worker === 'function' && probes.length > 1) {
    try {
      return await decodeProbes(manager,base,probes,Math.max(1,Math.min(3, workers, navigator.hardwareConcurrency - 1 || 1)));
    } catch (error) {
      console.warn('Загружаю отражения в основном потоке', error);
    }
  }
  const loader = new HDRLoader(manager);
  const textures = new Map();
  await Promise.all(probes.map(async (probe) => {
    const texture = await loader.loadAsync(new URL(probe.file, document.baseURI).href);
    texture.wrapS = RepeatWrapping;
    textures.set(probe.id, texture);
  }));
  return textures;
}

export async function applyGlassProbes(root, metadata, manager, base, config, tuned, preloaded, wear = 0) {
  if (config.schema !== 1 || config.axes !== 'b01-stz-equirect' || !Array.isArray(config.probes)) {
    throw new Error('Некорректный файл проб стекла');
  }
  const materials = new Map();
  const definitions = new Map(config.probes.map((probe) => [probe.id, probe]));
  const assignments = [];
  const used = new Set();
  const stats = Object.fromEntries(config.probes.map(({ id }) => [id, 0]));
  root.updateWorldMatrix(true, true);
  root.traverseVisible((node) => {
    if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.material?.name !== 'B01.Glass') return;
    node.geometry.computeBoundingBox();
    const center = node.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(node.matrixWorld);
    const probe = selectProbe(config.probes, center, sourceRecord(node, metadata.byNode ?? {}));
    if (!probe) return;
    assignments.push({ node, probe });
    stats[probe.id]++;
    used.add(probe.id);
    if (definitions.has(probe.alternate)) {
      used.add(probe.alternate);
      stats[probe.alternate]++;
    }
  });
  const textures = preloaded || await loadGlassTextures(manager, base, [...used].map((id) => definitions.get(id)));
  const grain = wear > 0 ? paneGrain() : null;
  for (const { node, probe } of assignments) {
    if (grain && !node.geometry.hasAttribute('edgeMetres')) node.geometry.setAttribute('edgeMetres',paneDistances(node.geometry));
    const side = hasOpposingFaces(node, Number.isFinite(probe.facadeS) ? ALONG : ACROSS) ? FrontSide : DoubleSide;
    const key = `${probe.id}:${side}`;
    if (!materials.has(key)) {
      materials.set(key, paneMaterial(probe, textures.get(probe.id), side, tuned,
        definitions.get(probe.alternate), textures.get(probe.alternate),grain,wear));
    }
    node.material = materials.get(key);
  }
  return stats;
}
