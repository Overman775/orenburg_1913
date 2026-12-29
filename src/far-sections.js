import { Box3, BufferAttribute, Matrix4, Mesh, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { localCoordinates } from './coordinates.js';
import { makeSectionAtlas, sectionMaterialKey, supportsSectionAtlas } from './section-atlas.js';
import { SECTION_SELECTION_LAYER } from './split-shadows.js';
import { sourceRecord } from './static-meshes.js';

const PIECE_TRIANGLES = 14_000;
const SECTOR_TRIANGLES = 90_000;

export async function readFarSections(url, version) {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Не удалось загрузить секционный профиль · HTTP ${response.status}`);
  const recipe = await response.json();
  if (recipe.version !== 1 || recipe.sourceVersion !== version || ![256, 512, 1024].includes(recipe.resolution)
    || ![recipe.length, recipe.width, recipe.distance].every((number) => Number.isFinite(number) && number >= 8)
    || !Array.isArray(recipe.groups) || recipe.groups.some((group) => !Array.isArray(group)
      || group.some(({ name }) => typeof name !== 'string' || !name))) throw new Error('Некорректный секционный профиль');
  return recipe;
}

function layout(geometry) {
  const attrs = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b));
  if (attrs.some(([, attr]) => attr.isInterleavedBufferAttribute)) return null;
  return [Boolean(geometry.index), ...attrs.map(([name, attr]) =>
    [name, attr.itemSize, attr.normalized, attr.array.constructor.name, attr.gpuType].join(':'))].join(';');
}

function sceneSection(mesh, dynamic) {
  let section = '';
  for (let node = mesh; node; node = node.parent) {
    if (dynamic.has(node) || node.userData.dynamicShadow === true) return null;
    if (!section && node.userData.section !== undefined) section = node.userData.section;
  }
  return section;
}

function instanceRecords(mesh, byNode) {
  if (mesh.isInstancedMesh) return mesh.userData.instanceRecords?.length === mesh.count ? mesh.userData.instanceRecords : null;
  return [sourceRecord(mesh, byNode)];
}

function addAtlasAttributes(geometry, material, layer) {
  const count = geometry.getAttribute('position').count;
  const tint = new Float32Array(count * 3);
  const surface = new Float32Array(count * 4);
  const index = new Float32Array(count).fill(layer);
  for (let i = 0; i < count; i++) {
    material.color.toArray(tint, 3 * i);
    surface.set([material.roughness, material.metalness, material.normalScale.x, material.normalScale.y], 4 * i);
  }
  geometry.setAttribute('b01SectionColor', new BufferAttribute(tint, 3));
  geometry.setAttribute('b01SectionSurface', new BufferAttribute(surface, 4));
  geometry.setAttribute('b01SectionLayer', new BufferAttribute(index, 1));
}

function materialPools(candidates, recipe) {
  const buckets = new Map();
  const configured = new Map(recipe.groups.flatMap((group, index) => group.map(({ name }) => [name, index])));
  for (const { mesh } of candidates) {
    const material = mesh.material;
    const group = configured.get(material.name);
    if (group === undefined) continue;
    const key = `${group}/${sectionMaterialKey(material)}/${material.vertexColors}`;
    if (!buckets.has(key)) buckets.set(key, new Map());
    const names = buckets.get(key);
    if (!names.has(material.name)) names.set(material.name, material);
  }
  const manifest = new Map();
  for (const [key, entries] of buckets) {
    if (entries.size < 2) continue;
    const unique = [...entries.values()];
    const pool = { key, unique, indices: new Map(unique.map(({ name }, i) => [name, i])), material: null };
    for (const name of entries.keys()) manifest.set(`${name}/${key}`, pool);
  }
  return { manifest, configured };
}

function capacity(pieces) {
  const slices = [];
  let current = [], triangles = 0;
  for (const entry of pieces) {
    if (triangles + entry.triangles > SECTOR_TRIANGLES) {
      slices.push(current);
      current = [];
      triangles = 0;
    }
    current.push(entry);
    triangles += entry.triangles;
  }
  slices.push(current);
  return slices.filter((entries) => entries.length >= 3);
}

function visibleChain(mesh) {
  for (let node = mesh; node; node = node.parent) if (!node.visible) return false;
  return true;
}

export function buildFarSections(root, byNode, dynamic, recipe, createMaterial = makeSectionAtlas) {
  root.updateWorldMatrix(true, true);
  const candidates = [];
  const bySection = new Map();
  root.traverseVisible((mesh) => {
    const material = mesh.material;
    if (!mesh.isMesh || mesh.isSkinnedMesh || !mesh.frustumCulled || mesh.morphTargetInfluences?.length
      || mesh.customDepthMaterial || mesh.customDistanceMaterial || mesh.renderOrder !== 0
      || !(mesh.layers.mask & 1) || mesh.matrixWorld.determinant() <= 0 || !supportsSectionAtlas(material)) return;
    const section = sceneSection(mesh, dynamic);
    if (section === null || mesh.geometry.groups.length || mesh.geometry.drawRange.start
      || Number.isFinite(mesh.geometry.drawRange.count)) return;
    const records = instanceRecords(mesh, byNode);
    if (!records || !records[0] || records[0].layer === 'Lettering') return;
    const perInstance = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position')?.count) / 3;
    const triangles = perInstance * records.length;
    const signature = layout(mesh.geometry);
    if (!signature || !Number.isInteger(perInstance) || perInstance <= 0 || triangles > PIECE_TRIANGLES) return;
    const box = new Box3().setFromObject(mesh);
    if (box.isEmpty() || box.getSize(new Vector3()).lengthSq() > 28 ** 2) return;
    const center = box.getCenter(new Vector3());
    candidates.push({ mesh, records, perInstance, triangles, signature, section, center });
  });
  const { manifest, configured } = materialPools(candidates, recipe);
  for (const entry of candidates) {
    const { mesh, records, signature, section, center } = entry;
    const material = mesh.material;
    const key = `${configured.get(material.name)}/${sectionMaterialKey(material)}/${material.vertexColors}`;
    const pool = manifest.get(`${material.name}/${key}`);
    if (!pool) continue;
    const { s, t } = localCoordinates(center.x, -center.z);
    const cell = [pool.key, section, records[0].layer, Math.floor(s / recipe.length), Math.floor(t / recipe.width),
      Math.floor(center.y / 14), signature, mesh.receiveShadow, mesh.layers.mask].join('|');
    if (!bySection.has(cell)) bySection.set(cell, { pool, pieces: [] });
    bySection.get(cell).pieces.push(entry);
  }

  const inverse = root.matrixWorld.clone().invert();
  const childTransform = new Matrix4();
  const matrix = new Matrix4();
  const zero = new Vector3();
  const sectors = [];
  const stats = { meshes: 0, originals: 0, activeSectors: 0, savedCalls: 0, atlases: 0, atlasBytes: 0,
    geometryBytes: 0, entered: 0, exited: 0, switchMilliseconds: 0 };
  for (const { pool, pieces } of bySection.values()) {
    for (const entries of capacity(pieces)) {
      const first = entries[0];
      const origin = first.center.clone().applyMatrix4(inverse);
      const geometries = [];
      const faceRanges = [];
      let faces = 0;
      for (const { mesh, records, perInstance } of entries) {
        const layer = pool.indices.get(mesh.material.name);
        for (const [index, record] of records.entries()) {
          matrix.multiplyMatrices(inverse, mesh.matrixWorld);
          if (mesh.isInstancedMesh) {
            mesh.getMatrixAt(index, childTransform);
            matrix.multiply(childTransform);
          }
          matrix.setPosition(zero.setFromMatrixPosition(matrix).sub(origin));
          const geometry = mesh.geometry.clone().applyMatrix4(matrix);
          addAtlasAttributes(geometry, mesh.material, layer);
          geometries.push(geometry);
          faces += perInstance;
          faceRanges.push({ end: faces, record });
        }
      }
      const merged = mergeGeometries(geometries);
      for (const geometry of geometries) geometry.dispose();
      if (!merged) continue;
      if (!pool.material) {
        pool.material = createMaterial(pool.unique, recipe.resolution);
        stats.atlases++;
        stats.atlasBytes += pool.unique.length * recipe.resolution ** 2 * 12;
      }
      merged.computeBoundingSphere();
      const proxy = new Mesh(merged, pool.material);
      proxy.name = `Дальняя секция ${sectors.length + 1}`;
      proxy.position.copy(origin);
      proxy.receiveShadow = first.mesh.receiveShadow;
      proxy.layers.mask = first.mesh.layers.mask;
      proxy.layers.disable(0);
      proxy.raycast = () => {};
      proxy.userData = { layer: first.records[0].layer, faceRanges };
      proxy.visible = false;
      root.add(proxy);
      proxy.updateWorldMatrix(true, false);
      const bounds = new Sphere().copy(merged.boundingSphere).applyMatrix4(proxy.matrixWorld);
      const originals = entries.map(({ mesh }) => mesh);
      for (const mesh of originals) mesh.layers.enable(SECTION_SELECTION_LAYER);
      sectors.push({ proxy, bounds, originals });
      stats.meshes++;
      stats.originals += entries.length;
      stats.geometryBytes += (merged.index?.array.byteLength ?? 0)
        + Object.values(merged.attributes).reduce((bytes, attribute) => bytes + attribute.array.byteLength, 0);
    }
  }
  return { stats, apply(camera) {
    const start = performance.now();
    stats.activeSectors = stats.savedCalls = 0;
    for (const { proxy, bounds, originals } of sectors) {
      const memberDistance = camera.position.distanceTo(bounds.center) - bounds.radius;
      const active = memberDistance >= recipe.distance * (proxy.visible ? 0.9 : 1)
        && originals.every(visibleChain);
      if (active !== proxy.visible) {
        proxy.visible = active;
        if (active) {
          proxy.layers.enable(0);
          stats.entered++;
        } else {
          proxy.layers.disable(0);
          stats.exited++;
        }
        for (const mesh of originals) {
          if (active) mesh.layers.disable(0);
          else mesh.layers.enable(0);
        }
      }
      if (active) {
        stats.activeSectors++;
        stats.savedCalls += originals.length - 1;
      }
    }
    stats.switchMilliseconds = performance.now() - start;
  } };
}
