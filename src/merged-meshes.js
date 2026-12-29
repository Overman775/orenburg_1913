import { luminousKind } from './window-field.js';
import { BufferAttribute, Mesh, MeshStandardMaterial, NormalBlending, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { localCoordinates } from './coordinates.js';
import { sourceRecord } from './static-meshes.js';

const LENGTH = 18;
const WIDTH = 8;
const TRIANGLE_LIMIT = 9000;
const FLAT_GROUP_LAYERS = new Set(['Architecture', 'Distance', 'Display', 'Props']);

function flatMaterialKey(material, record, geometry) {
  if (!FLAT_GROUP_LAYERS.has(record.layer) || material.type !== 'MeshStandardMaterial'
    || material.opacity !== 1 || material.vertexColors || geometry.hasAttribute('color')
    || !material.depthWrite || !material.depthTest || material.polygonOffset || material.stencilWrite
    || material.alphaHash || material.alphaToCoverage || material.clippingPlanes?.length
    || material.blending !== NormalBlending || material.emissive.r || material.emissive.g || material.emissive.b
    || material.onBeforeCompile !== MeshStandardMaterial.prototype.onBeforeCompile
    || Object.values(material).some((value) => value?.isTexture)) return null;
  return [material.side, material.shadowSide, material.flatShading, material.dithering,
    material.toneMapped, material.fog, material.depthFunc, material.colorWrite].join(':');
}

function flatMaterial(source) {
  const material = source.clone();
  material.name = 'B01 · однотонные материалы';
  material.vertexColors = true;
  material.color.setScalar(1);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 b01Surface;\nvarying vec2 vB01Surface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvB01Surface = b01Surface.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vB01Surface;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vB01Surface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vB01Surface.y;');
  };
  material.customProgramCacheKey = () => 'B01-flat-material';
  return material;
}

function addFlatAttributes(geometry, material) {
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  const surfaces = new Float32Array(count * 3);
  const emit = luminousKind(material.name);
  for (let i = 0; i < count; i++) {
    material.color.toArray(colors, i * 3);
    surfaces[i * 3] = material.roughness;
    surfaces[i * 3 + 1] = material.metalness;
    surfaces[i * 3 + 2] = emit;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('b01Surface', new BufferAttribute(surfaces, 3));
}

export function mergedFaceRecord(ranges, faceIndex) {
  if (!ranges || !Number.isInteger(faceIndex) || faceIndex < 0) return null;
  let left = 0, right = ranges.length;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (faceIndex >= ranges[middle].end) left = middle + 1;
    else right = middle;
  }
  return ranges[left]?.record ?? null;
}

function movingOrSection(node, moving) {
  let section = '';
  for (let current = node; current; current = current.parent) {
    if (moving.has(current) || current.userData.dynamicShadow === true) return null;
    if (!section && current.userData.section !== undefined) section = current.userData.section;
  }
  return section;
}

function geometrySignature(geometry) {
  const parts = [];
  for (const name of Object.keys(geometry.attributes).sort()) {
    const attribute = geometry.attributes[name];
    if (attribute.isInterleavedBufferAttribute) return null;
    parts.push([name, attribute.itemSize, attribute.normalized, attribute.array.constructor.name, attribute.gpuType].join(':'));
  }
  return parts.join(',');
}

export function mergeStaticChunks(root, byNode = {}, moving = new Set(), flatGroups = false) {
  const groups = new Map();
  const materials = new Map();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((node) => {
    if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.children.length || node.morphTargetInfluences
      || Array.isArray(node.material) || node.material.transparent || node.material.alphaTest > 0
      || node.customDepthMaterial || node.customDistanceMaterial || node.matrixWorld.determinant() <= 0) return;
    const section = movingOrSection(node, moving);
    if (section === null) return;
    const { geometry } = node;
    if (geometry.drawRange.start || Number.isFinite(geometry.drawRange.count)) return;
    const triangles = (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3;
    if (!Number.isInteger(triangles) || triangles <= 0 || triangles > TRIANGLE_LIMIT) return;
    const signature = geometrySignature(geometry);
    if (!signature) return;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox.clone().applyMatrix4(node.matrixWorld);
    if (box.getSize(new Vector3()).lengthSq() > 26 ** 2) return;
    const center = box.getCenter(new Vector3());
    const { s, t } = localCoordinates(center.x, -center.z);
    const flags = [node.castShadow, node.receiveShadow, node.renderOrder, node.layers.mask, node.frustumCulled, Boolean(geometry.index)];
    const record = sourceRecord(node, byNode);
    const flat = flatGroups ? flatMaterialKey(node.material, record, geometry) : null;
    const materialKey = flat === null ? node.material.uuid : `flat:${flat}`;
    const key = [section, record.layer, materialKey, Math.floor(s / LENGTH), Math.floor(t / WIDTH), Math.floor(center.y / 12), signature, ...flags].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ node, triangles, center, record, flat });
  });

  const rootInverse = root.matrixWorld.clone().invert();
  const totals = { chunks: 0, mergedMeshes: 0, mergedPassports: 0 };
  for (const group of groups.values()) {
    let segment = [], triangles = 0;
    const segments = [];
    for (const entry of group) {
      if (triangles + entry.triangles > TRIANGLE_LIMIT) {
        segments.push(segment);
        segment = [];
        triangles = 0;
      }
      segment.push(entry);
      triangles += entry.triangles;
    }
    segments.push(segment);
    for (const entries of segments) {
      if (entries.length < 2) continue;
      const { node: first, center, record: firstRecord, flat } = entries[0];
      const useFlatMaterial = flat !== null && entries.some(({ node }) => node.material !== first.material);
      const origin = center.clone().applyMatrix4(rootInverse);
      const transformed = entries.map(({ node }) => {
        const matrix = rootInverse.clone().multiply(node.matrixWorld);
        const local = new Vector3().setFromMatrixPosition(matrix).sub(origin);
        matrix.setPosition(local);
        const geometry = node.geometry.clone().applyMatrix4(matrix);
        if (useFlatMaterial) addFlatAttributes(geometry, node.material);
        return geometry;
      });
      const geometry = mergeGeometries(transformed);
      transformed.forEach((item) => item.dispose());
      if (!geometry) continue;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      if (useFlatMaterial && !materials.has(flat)) materials.set(flat, flatMaterial(first.material));
      const batch = new Mesh(geometry, useFlatMaterial ? materials.get(flat) : first.material);
      batch.name = `Static chunk ${totals.chunks + 1}`;
      batch.position.copy(origin);
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      batch.renderOrder = first.renderOrder;
      batch.layers.mask = first.layers.mask;
      batch.frustumCulled = first.frustumCulled;
      let end = 0;
      batch.userData.layer = firstRecord.layer;
      batch.userData.faceRanges = entries.map(({ node, triangles: count, record }) => {
        end += count;
        if (record.passportId) totals.mergedPassports++;
        node.removeFromParent();
        return { end, record };
      });
      root.add(batch);
      totals.chunks++;
      totals.mergedMeshes += entries.length;
    }
  }
  return totals;
}
