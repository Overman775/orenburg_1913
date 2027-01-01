import { Box3, BufferAttribute, BufferGeometry, FrontSide, Frustum, Group, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Object3D, Sphere, Vector3 } from 'three';
import { localCoordinates } from './coordinates.js';
import { SECTION_SELECTION_LAYER } from './split-shadows.js';
import { sourceRecord } from './static-meshes.js';
import { createStreetDepthGeometry, streetDepthPatches, windowDepthPairs } from './street-depth.js';

const COLOR_LAYER = 0;
const noRaycast = () => {};
const samplerAxes = [localCoordinates(1, 0), localCoordinates(0, -1)];
const isSpatial = (name) => name === 'position' || name === 'normal' || name === 'tangent';

function attributeSignature(geometry) {
  if (geometry.groups.length || geometry.drawRange.start || Number.isFinite(geometry.drawRange.count)
    || Object.keys(geometry.morphAttributes).length) return null;
  const { position, normal, tangent } = geometry.attributes;
  if (!position || position.itemSize !== 3 || (normal && normal.itemSize !== 3)
    || (tangent && tangent.itemSize !== 4)) return null;
  const signature = [];
  for (const name of Object.keys(geometry.attributes).sort()) {
    const attribute = geometry.attributes[name];
    if (attribute.isInterleavedBufferAttribute || attribute.isInstancedBufferAttribute
      || attribute.isGLBufferAttribute || attribute.isFloat16BufferAttribute || attribute.count !== position.count) return null;
    signature.push([name, attribute.itemSize, attribute.normalized, attribute.array.constructor.name, attribute.gpuType].join(':'));
  }
  return signature.join(',');
}

function sectionOf(node, root, exclude) {
  if (exclude.has(root) || root.userData.dynamicShadow === true) return null;
  let scope = root;
  for (let ancestor = node; ancestor && ancestor !== root; ancestor = ancestor.parent) {
    if (exclude.has(ancestor) || ancestor.userData.dynamicShadow === true || ancestor.isBone || ancestor.renderOrder) return null;
    if (scope === root && (ancestor.userData.section !== undefined || ancestor.userData.streetVisibility === true)) scope = ancestor;
  }
  return scope;
}

function collects(node) {
  return node.isMesh && !node.isInstancedMesh && !node.isSkinnedMesh && !node.isBatchedMesh
    && node.frustumCulled && !node.children.length && !node.customDepthMaterial && !node.customDistanceMaterial
    && node.layers.isEnabled(COLOR_LAYER) && !node.renderOrder && !node.morphTargetInfluences
    && !Array.isArray(node.material) && node.material.visible && !node.material.transparent && !node.material.transmission
    && (node.material.isMeshStandardMaterial || node.material.isMeshBasicMaterial) && !node.material.displacementMap
    && node.onBeforeRender === Object3D.prototype.onBeforeRender && node.onAfterRender === Object3D.prototype.onAfterRender
    && node.onBeforeShadow === Object3D.prototype.onBeforeShadow && node.onAfterShadow === Object3D.prototype.onAfterShadow
    && node.material.onBeforeCompile === MeshStandardMaterial.prototype.onBeforeCompile;
}

// WebGL2 can fetch directions in [-1,1] directly as normalized shorts.
// Preserve float positions to avoid quantizing roofs, seams and depth ties.
function storage(name,source,compact){
  if(!isSpatial(name))return source.array.constructor;
  return compact && name!=='position' ? Int16Array:Float32Array;
}

function bucketAttributes(entries, layout,compact) {
  const vertexCount = entries.reduce((sum, entry) => sum + entry.geometry.attributes.position.count, 0);
  const attributes = {};
  for (const [name, source] of Object.entries(layout)) {
    const spatial = isSpatial(name);
    const ArrayType = storage(name,source,compact);
    const normalized=spatial ? ArrayType===Int16Array : source.normalized;
    const attribute = new BufferAttribute(new ArrayType(vertexCount * source.itemSize), source.itemSize, normalized);
    if (!spatial) attribute.gpuType = source.gpuType;
    attributes[name] = attribute;
  }
  return attributes;
}

function writeAttributes(entries, attributes, rootInverse, origin) {
  const matrix = new Matrix4();
  const normalMatrix = new Matrix3();
  const point = new Vector3();
  let offset = 0;
  for (const entry of entries) {
    entry.vertexOffset = offset;
    const { node, geometry } = entry;
    matrix.multiplyMatrices(rootInverse, node.matrixWorld);
    matrix.elements[12] -= origin.x;
    matrix.elements[13] -= origin.y;
    matrix.elements[14] -= origin.z;
    normalMatrix.getNormalMatrix(matrix);
    const e = matrix.elements;
    for (const [name, source] of Object.entries(geometry.attributes)) {
      const target = attributes[name];
      if (!isSpatial(name)) {
        target.array.set(source.array, offset * source.itemSize);
        continue;
      }
      if (name === 'position' && !source.normalized && e[3] === 0 && e[7] === 0 && e[11] === 0 && e[15] === 1) {
        const input = source.array, output = target.array;
        let at = offset * 3;
        for (let i = 0; i < input.length; i += 3) {
          const x = input[i], y = input[i + 1], z = input[i + 2];
          output[at++] = e[0] * x + e[4] * y + e[8] * z + e[12];
          output[at++] = e[1] * x + e[5] * y + e[9] * z + e[13];
          output[at++] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        continue;
      }
      for (let i = 0; i < source.count; i++) {
        point.fromBufferAttribute(source, i);
        if (name === 'position') point.applyMatrix4(matrix);
        else if (name === 'normal') point.applyNormalMatrix(normalMatrix);
        else point.transformDirection(matrix);
        if (name === 'tangent') target.setXYZW(offset + i, point.x, point.y, point.z, source.getW(i));
        else target.setXYZ(offset + i, point.x, point.y, point.z);
      }
    }
    offset += geometry.attributes.position.count;
  }
}

function streetAxes(rootMatrix, positions, origin, split) {
  const span = positions.length / 3;
  const along = new Float32Array(span);
  const across = split ? new Float32Array(span) : null;
  const e = rootMatrix.elements;
  const sx = samplerAxes[0].s * e[0] + samplerAxes[1].s * e[2];
  const sy = samplerAxes[0].s * e[4] + samplerAxes[1].s * e[6];
  const sz = samplerAxes[0].s * e[8] + samplerAxes[1].s * e[10];
  const tx = samplerAxes[0].t * e[0] + samplerAxes[1].t * e[2];
  const ty = samplerAxes[0].t * e[4] + samplerAxes[1].t * e[6];
  const tz = samplerAxes[0].t * e[8] + samplerAxes[1].t * e[10];
  const s0 = samplerAxes[0].s * e[12] + samplerAxes[1].s * e[14] + sx * origin.x + sy * origin.y + sz * origin.z;
  const t0 = samplerAxes[0].t * e[12] + samplerAxes[1].t * e[14] + tx * origin.x + ty * origin.y + tz * origin.z;
  for (let i = 0; i < span; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    along[i] = s0 + sx * x + sy * y + sz * z;
    if (across) across[i] = t0 + tx * x + ty * y + tz * z;
  }
  return { along, across };
}

function growTriangleBox(box, array, a, b, c) {
  const { min, max } = box;
  const ax = a * 3, bx = b * 3, cx = c * 3;
  min.x = Math.min(min.x, array[ax], array[bx], array[cx]);
  min.y = Math.min(min.y, array[ax + 1], array[bx + 1], array[cx + 1]);
  min.z = Math.min(min.z, array[ax + 2], array[bx + 2], array[cx + 2]);
  max.x = Math.max(max.x, array[ax], array[bx], array[cx]);
  max.y = Math.max(max.y, array[ax + 1], array[bx + 1], array[cx + 1]);
  max.z = Math.max(max.z, array[ax + 2], array[bx + 2], array[cx + 2]);
}

function packIndices(entries, attributes, triangles, rootMatrix, origin, options) {
  const positions = attributes.position.array;
  const split = entries.length >= 8 && triangles >= options.splitTriangles;
  const { along, across } = streetAxes(rootMatrix, positions, origin, split);
  const { stripEdges } = options;
  const bands = Array.from({ length: split ? stripEdges.length + 2 : 1 }, () => new Map());
  const assignments = new Uint32Array(triangles);
  const cells = [];
  // Keep one assignment per triangle. The second pass can then write directly into a shared index buffer.
  let triangle = 0;
  for (const { geometry, count, vertexOffset } of entries) {
    const index = geometry.index?.array;
    for (let offset = 0; offset < count; offset += 3) {
      const a = vertexOffset + (index ? index[offset] : offset);
      const b = vertexOffset + (index ? index[offset + 1] : offset + 1);
      const c = vertexOffset + (index ? index[offset + 2] : offset + 2);
      const center = (along[a] + along[b] + along[c]) / 3;
      const section = Math.floor(center / options.cellLength);
      const long = split && Math.max(along[a], along[b], along[c]) - Math.min(along[a], along[b], along[c]) > options.cellLength * 2;
      let band = 0;
      if (long) band = bands.length - 1;
      else if (split) {
        const t = (across[a] + across[b] + across[c]) / 3;
        while (band < stripEdges.length && t > stripEdges[band]) band++;
      }
      const map = bands[band];
      let cell = map.get(section);
      if (!cell) {
        cell = { id: cells.length, section, triangles: 0, box: new Box3() };
        cells.push(cell);
        map.set(section, cell);
      }
      cell.triangles++;
      growTriangleBox(cell.box, positions, a, b, c);
      assignments[triangle++] = cell.id;
    }
  }

  const streams = [];
  let offset = 0;
  for (const band of bands) {
    if (!band.size) continue;
    const streamCells = [...band.values()].sort((a, b) => a.section - b.section);
    const bound = new Box3();
    for (const cell of streamCells) {
      cell.start = cell.next = offset;
      offset += cell.triangles * 3;
      cell.end = offset;
      bound.union(cell.box);
    }
    streams.push({ cells: streamCells, bound });
  }

  const IndexArray = attributes.position.count <= 65535 ? Uint16Array : Uint32Array;
  const packed = new IndexArray(offset);
  triangle = 0;
  for (const { geometry, count, vertexOffset } of entries) {
    const index = geometry.index?.array;
    for (let start = 0; start < count; start += 3) {
      const cell = cells[assignments[triangle++]];
      const at = cell.next;
      packed[at] = vertexOffset + (index ? index[start] : start);
      packed[at + 1] = vertexOffset + (index ? index[start + 1] : start + 1);
      packed[at + 2] = vertexOffset + (index ? index[start + 2] : start + 2);
      cell.next += 3;
    }
  }
  return { streams, index: new BufferAttribute(packed, 1) };
}

function geometryView(attributes, index, bound, sphere) {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(index);
  geometry.boundingBox = bound;
  geometry.boundingSphere = sphere;
  return geometry;
}

function centerOfBucket(entries, rootInverse) {
  const bounds = new Box3();
  const box = new Box3();
  const matrix = new Matrix4();
  for (const { node, geometry } of entries) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    matrix.multiplyMatrices(rootInverse, node.matrixWorld);
    bounds.union(box.copy(geometry.boundingBox).applyMatrix4(matrix));
  }
  return bounds.getCenter(new Vector3()).divideScalar(4).round().multiplyScalar(4);
}

function createStreams(group, entries, triangles, origin, { root, rootInverse, settings, stats }, overlayMaterial = null) {
  const [{ node: first, scope, layer, geometry: layout }] = entries;
  const attributes = bucketAttributes(entries, layout.attributes, settings.packedDirections);
  writeAttributes(entries, attributes, rootInverse, origin);
  const { streams, index } = packIndices(entries, attributes, triangles, root.matrixWorld, origin, settings);
  for (const stream of streams) {
    const sphere = stream.bound.getBoundingSphere(new Sphere());
    const geometry = geometryView(attributes, index, stream.bound, sphere);
    geometry.setDrawRange(0, 0);
    const mesh = new Mesh(geometry, overlayMaterial ?? first.material);
    mesh.name = `Street draw stream ${stats.streams + 1}`;
    mesh.position.copy(origin);
    mesh.receiveShadow = first.receiveShadow;
    mesh.frustumCulled = false;
    mesh.layers.set(COLOR_LAYER);
    mesh.visible = false;
    mesh.raycast = noRaycast;
    mesh.userData.layer = layer;
    mesh.userData.streetBatchProxy = true;
    if (overlayMaterial) {
      mesh.renderOrder = 1;
      mesh.userData.streetDepthOverlay = true;
      stats.depthStreams++;
    }
    group.add(mesh);
    Object.assign(stream, { mesh, scope });
    if (!overlayMaterial && settings.batchShadows && first.castShadow) {
      const shadowGeometry = geometryView(attributes, index, stream.bound, sphere);
      const { start } = stream.cells[0];
      const { end } = stream.cells.at(-1);
      shadowGeometry.setDrawRange(start, end - start);
      const shadow = new Mesh(shadowGeometry, first.material);
      shadow.name = `${mesh.name} · shadow`;
      shadow.position.copy(origin);
      shadow.castShadow = true;
      shadow.layers.disableAll(); // World includes the proxy in the configured static shadow layer.
      shadow.raycast = noRaycast;
      shadow.userData.layer = layer;
      shadow.userData.streetBatchProxy = true;
      group.add(shadow);
      stream.shadow = shadow;
      stats.shadowStreams++;
      stats.shadowTriangles += (end - start) / 3;
    }
    if (settings.localOrigin) {
      stream.bound = stream.bound.clone().translate(origin);
      for (const cell of stream.cells) cell.box.translate(origin);
    }
    stats.streams++;
    stats.cells += stream.cells.length;
  }
  const attributeBytes = Object.values(attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0);
  stats.attributeBytes += attributeBytes;
  stats.indexBytes += index.array.byteLength;
  if (overlayMaterial) {
    stats.depthAttributeBytes += attributeBytes;
    stats.depthIndexBytes += index.array.byteLength;
  }
  return streams;
}

function depthMaterial(source, units, materials) {
  if (!materials.has(source)) {
    const material = source.clone();
    material.name = `${source.name} · coplanar trim`;
    material.side = FrontSide;
    material.polygonOffset = true;
    // Use a fixed number of depth buffer units, independent of the surface slope.
    material.polygonOffsetFactor = 0;
    material.polygonOffsetUnits = -units;
    materials.set(source, material);
  }
  return materials.get(source);
}

function setColorRange(stream, frustum) {
  if (!frustum.intersectsBox(stream.bound)) return 0;
  const { cells } = stream;
  let first = 0;
  while (first < cells.length && !frustum.intersectsBox(cells[first].box)) first++;
  if (first === cells.length) return 0;
  let last = cells.length - 1;
  while (last > first && !frustum.intersectsBox(cells[last].box)) last--;
  const { start } = cells[first];
  const count = cells[last].end - start;
  const { geometry } = stream.mesh;
  if (geometry.drawRange.start !== start || geometry.drawRange.count !== count) geometry.setDrawRange(start, count);
  return count;
}

function visibleScope(scope, root) {
  for (let node = scope; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === root) return true;
  }
  return false;
}

// The frozen street also serves as the precise raycast model. Three visits
// even layer-masked leaves for transforms and both drawing lists. Keep the
// full hierarchy outside synchronous rendering, including all source IDs.
function frozenDrawList(root, originals, stats) {
  const branches = [];
  stats.selectionOnly = 0;
  function keep(node) {
    if (node.matrixAutoUpdate || node.isBone || node.isSkinnedMesh) return true;
    if (originals.has(node) && !node.castShadow && !node.layers.isEnabled(COLOR_LAYER)) {
      stats.selectionOnly++;
      return false;
    }
    const all = node.children;
    if (!all.length) return true;
    const draw = all.filter(keep);
    if (!draw.length && node !== root && (node.isGroup || node.type === 'Object3D')) return false;
    if (draw.length !== all.length) branches.push({ node, all, draw });
    return true;
  }
  keep(root);
  stats.filteredParents = branches.length;
  return function drawOnly(enabled) {
    for (let i = 0; i < branches.length; i++) {
      const branch = branches[i];
      branch.node.children = enabled ? branch.draw : branch.all;
    }
  };
}

function matchProtectedAssembly(node, root, materialSets, cache) {
  const parent = node.parent;
  if (!materialSets.length || !parent || parent === root || parent.children.length < 2) return false;
  if (!cache.has(parent)) {
    let matches = false;
    if (parent.children.every((child) => child.isMesh && !Array.isArray(child.material))) {
      const names = new Set(parent.children.map((child) => child.material.name));
      matches = materialSets.some((set) => set.every((name) => names.has(name)));
    }
    cache.set(parent, matches);
  }
  return cache.get(parent);
}

/**
 * Add the returned group to `root` after legacy batching, excluding `originals` from that pass.
 * Original meshes remain in the selection layer. With `batchShadows`, configure the static shadow layer after attaching the group.
 * Call `update(camera)` after updating the camera matrices. Shadow ranges cover their whole stream.
 * `depthTieBreak` optionally resolves explicitly prioritized coplanar pairs with local color overlays.
 */
export async function buildStreetBatches(root, byNode = {}, {
  exclude = new Set(), cellLength = 4, stripEdge = 5, stripEdges = [-stripEdge, stripEdge], splitTriangles = 48000, minMeshes = 3,
  maxAttributeBytes = Infinity, batchShadows = false, localOrigin = false, originSpan = 0, depthTieBreak = false,
  preserveLayers = [], preserveMaterials = [], preserveAssemblyMaterials = [], yieldWork = null,
  packedDirections = false,
} = {}) {
  if (!Number.isFinite(cellLength) || cellLength <= 0 || !Number.isSafeInteger(minMeshes) || minMeshes < 2
    || !Number.isSafeInteger(splitTriangles) || splitTriangles < 1 || !(maxAttributeBytes >= 0)
    || !Number.isFinite(originSpan) || originSpan < 0
    || !Array.isArray(stripEdges) || stripEdges.some((edge, i) => !Number.isFinite(edge) || (i > 0 && edge <= stripEdges[i - 1]))) {
    throw new Error('Некорректные параметры пакетной отрисовки улицы');
  }
  const group = new Group();
  group.name = 'Street draw streams';
  const originals = new Set();
  const originalSelection = new Set();
  const originalShadow = new Set();
  const originalsByLayer = new Map();
  const streams = [];
  const sections = new Map();
  const hiddenLayers = new Set();
  const protectedLayers = new Set(preserveLayers);
  const protectedMaterials = new Set(preserveMaterials);
  const assemblyProtection = new WeakMap();
  const depthRules = depthTieBreak === true ? windowDepthPairs : depthTieBreak?.pairs ?? [];
  const depthUnits = depthTieBreak?.units ?? 2;
  if (!Array.isArray(depthRules) || depthRules.some((rule) => !rule || typeof rule.foreground !== 'string' || !rule.foreground
      || typeof rule.background !== 'string' || !rule.background || rule.foreground === rule.background
      || (rule.assembly != null && typeof rule.assembly !== 'string')) || !Number.isFinite(depthUnits) || depthUnits <= 0) {
    throw new Error('Некорректные правила совпадающих поверхностей');
  }
  const depthCache = new Map();
  const overlayMaterials = new Map();
  const stats = { sourceMeshes: 0, candidates: 0, originals: 0, groups: 0, streams: 0, cells: 0, triangles: 0,
    activeCalls: 0, activeTriangles: 0, shadowStreams: 0, shadowTriangles: 0, depthSources: 0, depthStreams: 0,
    depthTriangles: 0, depthAttributeBytes: 0, depthIndexBytes: 0, attributeBytes: 0, indexBytes: 0 };
  root.updateWorldMatrix(true, true);
  const rootInverse = root.matrixWorld.clone().invert();
  const orientation = Math.sign(root.matrixWorld.determinant());
  const position = new Vector3();
  root.traverseVisible((node) => {
    if (!node.isMesh) return;
    stats.sourceMeshes++;
    if (!collects(node) || node.matrixWorld.determinant() * orientation <= 0 || protectedMaterials.has(node.material.name)) return;
    if (matchProtectedAssembly(node, root, preserveAssemblyMaterials, assemblyProtection)) return;
    const scope = sectionOf(node, root, exclude);
    if (!scope) return;
    const { geometry } = node;
    const signature = attributeSignature(geometry);
    const count = geometry.index?.count ?? geometry.attributes.position?.count ?? 0;
    if (!signature || !count || count % 3 !== 0) return;
    const { layer } = sourceRecord(node, byNode);
    if (protectedLayers.has(layer)) return;
    let sector = 0;
    if (originSpan) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      geometry.boundingBox.getCenter(position).applyMatrix4(node.matrixWorld);
      sector = Math.floor(localCoordinates(position.x, -position.z).s / originSpan);
    }
    const key = JSON.stringify([layer, node.receiveShadow, batchShadows && node.castShadow, node.material.uuid, signature, sector]);
    let section = sections.get(scope);
    if (!section) sections.set(scope, section = new Map());
    let entries = section.get(key);
    if (!entries) section.set(key, entries = []);
    entries.push({ node, geometry, scope, layer, count });
    stats.candidates++;
  });
  const work = [...sections.values()].flatMap((section) => [...section.values()])
    .filter((entries) => entries.length >= minMeshes)
    .map((entries) => ({ entries, triangles: entries.reduce((total, entry) => total + entry.count / 3, 0),
      bytes: entries.reduce((total, entry) => total + Object.entries(entry.geometry.attributes).reduce((size, [name, attribute]) =>
        size + attribute.count*attribute.itemSize*storage(name,attribute,packedDirections).BYTES_PER_ELEMENT,0),0) }));
  if (Number.isFinite(maxAttributeBytes)) work.sort((a, b) => b.entries.length / b.bytes - a.entries.length / a.bytes);
  const settings = { cellLength, stripEdges, splitTriangles, batchShadows, packedDirections, localOrigin: localOrigin || originSpan > 0 };
  const packing = { root, rootInverse, settings, stats };
  try {
    for (const { entries, triangles, bytes } of work) {
      if (stats.attributeBytes + bytes > maxAttributeBytes) continue;
      if (yieldWork && (stats.groups % 8 === 0 || triangles >= 100000)) await yieldWork();
      const origin = settings.localOrigin ? centerOfBucket(entries, rootInverse) : new Vector3();
      streams.push(...createStreams(group, entries, triangles, origin, packing));
      const sourceMaterial = entries[0].node.material;
      if (depthRules.some(({ foreground }) => sourceMaterial.name === foreground)) {
        const patches = [];
        let overlayTriangles = 0;
        const patchBytesPerVertex = Object.values(entries[0].geometry.attributes).reduce((sum, attribute) => sum + attribute.itemSize * 4, 0);
        for (const entry of entries) {
          const matches = streetDepthPatches(entry.node, depthRules, depthCache);
          if (!matches) continue;
          patches.push({ entry, matches });
          overlayTriangles += matches.length;
        }
        if (patches.length && stats.attributeBytes + overlayTriangles * 3 * patchBytesPerVertex <= maxAttributeBytes) {
          const overlayEntries = patches.map(({ entry, matches }) => ({
            ...entry, geometry: createStreetDepthGeometry(entry.geometry, matches), count: matches.length * 3,
          }));
          const material = depthMaterial(sourceMaterial, depthUnits, overlayMaterials);
          streams.push(...createStreams(group, overlayEntries, overlayTriangles, origin, packing, material));
          for (const { geometry } of overlayEntries) geometry.dispose();
          stats.depthSources += overlayEntries.length;
          stats.depthTriangles += overlayTriangles;
        }
      }
      for (const { node, layer } of entries) {
        originals.add(node);
        if (!originalsByLayer.has(layer)) originalsByLayer.set(layer, []);
        originalsByLayer.get(layer).push(node);
      }
      stats.groups++;
      stats.triangles += triangles;
    }
  } catch (error) {
    for (const mesh of group.children) mesh.geometry.dispose();
    for (const material of overlayMaterials.values()) material.dispose();
    throw error;
  }
  for (const node of originals) {
    if (node.layers.isEnabled(SECTION_SELECTION_LAYER)) originalSelection.add(node);
    node.layers.disable(COLOR_LAYER);
    node.layers.enable(SECTION_SELECTION_LAYER);
    if (batchShadows && node.castShadow) {
      node.castShadow = false;
      originalShadow.add(node);
    }
  }
  stats.originals = originals.size;

  const frustum = new Frustum();
  const matrix = new Matrix4();
  const clipMatrix = new Matrix4();
  const previousClipMatrix = new Matrix4();
  const scopeVisibility = new Map(streams.map(({ scope }) => [scope, null]));
  let visibilityDirty = true;
  return {
    group, originals, stats, streams,
    frozenDrawList() { return frozenDrawList(root, originals, stats); },
    setLayerVisible(layer, visible) {
      if (visible) hiddenLayers.delete(layer);
      else hiddenLayers.add(layer);
      for (const node of originalsByLayer.get(layer) ?? []) node.visible = visible;
      visibilityDirty = true;
    },
    update(camera,height=1080,tier='high') {
      if (!streams.length) return stats;
      const detail=this.detail;
      if(detail && (this.height!==height || this.tier!==tier)){
        this.height=height;
        this.tier=tier;
        visibilityDirty=true;
      }
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      clipMatrix.multiplyMatrices(matrix, root.matrixWorld);
      for (const [scope, previous] of scopeVisibility) {
        const visible = visibleScope(scope, root);
        if (visible === previous) continue;
        scopeVisibility.set(scope, visible);
        visibilityDirty = true;
      }
      if (!visibilityDirty && clipMatrix.equals(previousClipMatrix)) return stats;
      previousClipMatrix.copy(clipMatrix);
      visibilityDirty = false;
      frustum.setFromProjectionMatrix(clipMatrix, camera.coordinateSystem, camera.reversedDepth);
      detail?.update(camera,height,tier);
      stats.activeCalls = stats.activeTriangles = 0;
      for (const stream of streams) {
        const { mesh, scope, shadow } = stream;
        const allowed = scopeVisibility.get(scope) && !hiddenLayers.has(mesh.userData.layer);
        if (shadow) shadow.visible = allowed;
        const count = !allowed ? 0 : detail && stream.range ?
          stream.range(frustum,detail.eye,detail.threshold) : setColorRange(stream,frustum);
        mesh.visible = count > 0;
        if (!count) continue;
        stats.activeCalls++;
        stats.activeTriangles += count / 3;
      }
      return stats;
    },
    dispose() {
      for (const layer of hiddenLayers) for (const node of originalsByLayer.get(layer) ?? []) node.visible = true;
      group.removeFromParent();
      for (const mesh of group.children) mesh.geometry.dispose();
      for (const material of overlayMaterials.values()) material.dispose();
      streams.length = 0;
      group.clear();
      for (const node of originals) {
        node.layers.enable(COLOR_LAYER);
        if (!originalSelection.has(node)) node.layers.disable(SECTION_SELECTION_LAYER);
        if (originalShadow.has(node)) node.castShadow = true;
      }
      originals.clear();
      originalsByLayer.clear();
      originalSelection.clear();
      originalShadow.clear();
      overlayMaterials.clear();
      hiddenLayers.clear();
      scopeVisibility.clear();
    },
  };
}
