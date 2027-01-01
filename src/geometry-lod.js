import { BufferAttribute, BufferGeometry, MathUtils, Sphere } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function readGeometryLod(profile, version) {
  const [manifestResponse, binaryResponse] = await Promise.all([
    fetch(profile.manifest, { credentials: 'same-origin' }),
    fetch(profile.binary, { credentials: 'same-origin' }),
  ]);
  if (!manifestResponse.ok || !binaryResponse.ok) throw new Error('Не удалось загрузить индексы дальних мешей');
  const binary = profile.gzip ? new Response(binaryResponse.body.pipeThrough(new DecompressionStream('gzip'))) : binaryResponse;
  const [manifest, bytes] = await Promise.all([manifestResponse.json(), binary.arrayBuffer()]);
  if (manifest.version !== 1 || manifest.sourceVersion !== version || bytes.byteLength !== manifest.bytes
    || !Array.isArray(manifest.entries)) throw new Error('Индексы дальних мешей относятся к другой версии');
  await MeshoptDecoder.ready;
  const models = new Map();
  for (const entry of manifest.entries) {
    if (!['street', 'cast'].includes(entry.model) || !Number.isSafeInteger(entry.mesh)
      || !Number.isSafeInteger(entry.primitive) || ![2, 4].includes(entry.elementSize)
      || !Number.isSafeInteger(entry.vertexCount) || !Number.isSafeInteger(entry.originalIndexCount)
      || !Array.isArray(entry.levels) || entry.levels.length === 0) throw new Error('Некорректный уровень детализации');
    if (!models.has(entry.model)) models.set(entry.model, new Map());
    const entries = models.get(entry.model);
    const key = `${entry.mesh}/${entry.primitive}`;
    if (entries.has(key)) throw new Error(`Повтор индексов меша ${key}`);
    let previous = { count: entry.originalIndexCount, distance: 0 };
    const levels = entry.levels.map((level) => {
      const { indexCount, offset, byteLength, minDistance, maxError } = level;
      if (![indexCount, offset, byteLength].every(Number.isSafeInteger) || indexCount <= 0 || indexCount % 3 !== 0
        || indexCount >= previous.count || offset < 0 || byteLength <= 0 || offset + byteLength > bytes.byteLength
        || !Number.isFinite(minDistance) || minDistance <= previous.distance || !Number.isFinite(maxError) || maxError < 0) {
        throw new Error(`Некорректный диапазон индексов ${key}`);
      }
      previous = { count: indexCount, distance: minDistance };
      const packed = new Uint8Array(bytes, offset, byteLength);
      const output = new Uint8Array(indexCount * entry.elementSize);
      MeshoptDecoder.decodeIndexSequence(output, indexCount, entry.elementSize, packed);
      const array = entry.elementSize === 2 ? new Uint16Array(output.buffer) : new Uint32Array(output.buffer);
      if (array.some((index) => index >= entry.vertexCount)) throw new Error(`Индекс вне примитива ${key}`);
      return { index: new BufferAttribute(array, 1), minDistance, maxError };
    });
    entries.set(key, { ...entry, levels });
  }
  return models;
}

function geometryView(full, index) {
  if (!full.boundingBox) full.computeBoundingBox();
  if (!full.boundingSphere) full.computeBoundingSphere();
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(full.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(index);
  geometry.boundingSphere = full.boundingSphere;
  geometry.boundingBox = full.boundingBox;
  return geometry;
}

export function isSmallAccent(material){
  return /^ACT\.(Sclera|Limbus|Iris\w+|EyeCore|Cornea|Button|PinBrass|MotherPearl|ShoeTrim|ChestnutHi|Horn)$/.test(material.name);
}

export class GeometryLod {
  constructor() {
    this.entries = [];
    this.protectedMeshes = new Set();
    this.views = new WeakMap();
    this.shadowMeshes = new WeakMap();
    this.distances = new Map();
    this.sphere = new Sphere();
    this.stats = { registered: 0, reduced: 0, trianglesRemoved: 0, shadowProxies: 0, peopleParts: 0 };
  }

  add(mesh, definition, actor, person = false) {
    const original = mesh.geometry;
    if (original.index?.count !== definition.originalIndexCount
      || original.getAttribute('position').count !== definition.vertexCount
      || mesh.morphTargetInfluences?.length || original.groups.length) return false;
    if (!this.views.has(original)) this.views.set(original, definition.levels.map((level) => ({
      ...level, geometry: geometryView(original, level.index),
    })));
    const levels = this.views.get(original);
    const raycast = mesh.raycast;
    mesh.raycast = function (ray, hits) {
      const displayed = this.geometry;
      this.geometry = original;
      try { raycast.call(this, ray, hits); }
      finally { this.geometry = displayed; }
    };
    const sphere = actor ? null : new Sphere().copy(original.boundingSphere).applyMatrix4(mesh.matrixWorld);
    const tiny=person && mesh.layers.isEnabled(0) && isSmallAccent(mesh.material);
    this.entries.push({ mesh, original, levels, sphere, actor, person, tiny, hidden:false, current: -1, scale: mesh.matrixWorld.getMaxScaleOnAxis() });
    this.protectedMeshes.add(mesh);
    if (person) this.stats.peopleParts++;
    this.stats.registered++;
    return true;
  }

  preserveShadows() {
    for (const { mesh, person } of this.entries) {
      // People already cast into the moving depth map. The silhouette uses
      // the same index as their colour pass, with no second full-size mesh.
      if (person || !mesh.castShadow) continue;
      const proxy = mesh.clone(false);
      proxy.name = `${mesh.name} · тень`;
      proxy.position.set(0, 0, 0);
      proxy.quaternion.identity();
      proxy.scale.setScalar(1);
      proxy.matrixAutoUpdate = true;
      proxy.updateMatrix();
      proxy.layers.disable(0);
      proxy.raycast = () => {};
      proxy.intersectsFrustum = (frustum) => mesh.intersectsFrustum(frustum);
      proxy.receiveShadow = false;
      mesh.castShadow = false;
      mesh.add(proxy);
      this.shadowMeshes.set(mesh, proxy);
      this.stats.shadowProxies++;
    }
  }

  apply(camera, height, actorBounds, tier='high', warmCast=false) {
    const pixelsPerMeterAtUnitDistance = height / (2 * Math.tan(MathUtils.degToRad(camera.getEffectiveFOV()) * 0.5));
    const { stats, distances } = this;
    // Keep each profile's minimum distances at 1080p. A zoom lens or larger
    // drawing buffer must keep full detail for proportionally longer.
    const lens = Math.max(1, pixelsPerMeterAtUnitDistance / 1080);
    let shadowChanged = false;
    distances.clear();
    stats.reduced = stats.trianglesRemoved = stats.smallPartsHidden = 0;
    for (const entry of this.entries) {
      let distance = distances.get(entry.actor);
      if (!entry.actor) {
        distance = camera.position.distanceTo(entry.sphere.center) - entry.sphere.radius;
      } else if (distance === undefined) {
        const group = actorBounds.get(entry.actor);
        if (!group) continue;
        const bounds = this.sphere.copy(group.sphere).applyMatrix4(group.anchor.matrixWorld);
        distance = camera.position.distanceTo(bounds.center) - bounds.radius;
        distances.set(entry.actor, distance);
      }
      // Hide only subpixel accents, never a person or a silhouette. Do
      // not affect the picking layer, shadow caster, path or audio emitter.
      if(entry.tiny){
        const pixels=tier==='minimal'?109:tier==='low'?84:56;
        const far=!warmCast && distance>Math.max(12,1.7*pixelsPerMeterAtUnitDistance/pixels)*(entry.hidden?.86:1);
        if(far!==entry.hidden){
          if(far)entry.mesh.layers.disable(0);
          else entry.mesh.layers.enable(0);
          entry.hidden=far;
        }
        if(far)stats.smallPartsHidden++;
      }
      let desired = -1;
      for (let level = 0; level < entry.levels.length; level++) {
        const { minDistance, maxError } = entry.levels[level];
        const margin = level <= entry.current ? 0.9 : 1;
        if (distance >= minDistance * margin * (entry.person ? lens : 1) && maxError * entry.scale * pixelsPerMeterAtUnitDistance * margin <= distance * 1.12) {
          desired = level;
        }
      }
      if (desired !== entry.current) {
        if (entry.person && entry.mesh.castShadow) shadowChanged = true;
        entry.current = desired;
        entry.mesh.geometry = entry.levels[desired]?.geometry ?? entry.original;
      }
      if (desired >= 0) {
        stats.reduced++;
        stats.trianglesRemoved += (entry.original.index.count - entry.mesh.geometry.index.count) / 3;
      }
    }
    return shadowChanged;
  }
}
