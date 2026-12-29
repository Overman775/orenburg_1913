import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Texture, Vector3 } from 'three';
import { mergedFaceRecord, mergeStaticChunks } from '../src/merged-meshes.js';

function facade(root, material, x, id, lightmapU, section) {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  const uv1 = geometry.getAttribute('uv').clone();
  for (let index = 0; index < uv1.count; index++) uv1.setX(index, lightmapU);
  geometry.setAttribute('uv1', uv1);
  const mesh = new Mesh(geometry, material);
  mesh.name = id;
  mesh.position.x = x;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData = { passportId: `H-${id}`, stableId: id, section };
  root.add(mesh);
  return mesh;
}

test('Статический чанкинг сохраняет мировые координаты, UV2, тени и паспорта отдельных треугольников', () => {
  const section = new Group();
  section.position.set(4, 1, 0);
  const material = new MeshStandardMaterial();
  facade(section, material, 1, 'left', 0.27, 'street');
  facade(section, material, 2.2, 'right', 0.83, 'street');
  const result = mergeStaticChunks(section);
  assert.deepEqual(result, { chunks: 1, mergedMeshes: 2, mergedPassports: 2 });
  const [mesh] = section.children;
  section.updateMatrixWorld(true);
  assert.ok(mesh.castShadow && mesh.receiveShadow);
  for (const [x, id, uv] of [[5, 'left', 0.27], [6.2, 'right', 0.83]]) {
    const ray = new Raycaster(new Vector3(x, 1, 4), new Vector3(0, 0, -1));
    const [hit] = ray.intersectObject(section, true);
    const record = mergedFaceRecord(hit.object.userData.faceRanges, hit.faceIndex);
    assert.equal(record.passportId, `H-${id}`);
    assert.equal(record.stableId, id);
    assert.ok(Math.abs(hit.uv1.x - uv) < 1e-6);
    assert.ok(Math.abs(hit.point.z - 0.25) < 1e-6);
  }
  assert.equal(mergedFaceRecord(mesh.userData.faceRanges, 24), null);
});

test('Разные секции, маски альфа и движущиеся узлы сохраняются отдельно', () => {
  const root = new Group();
  const material = new MeshStandardMaterial();
  const moving = facade(root, material, 1, 'moving', 0.27, 'street');
  facade(root, material, 2.2, 'outside', 0.83, 'street');
  facade(root, material, 3, 'other', 0.8, 'other');
  const foliage = new MeshStandardMaterial({ alphaTest: 0.445 });
  facade(root, foliage, 3.1, 'foliage-a', 0.6, 'street');
  facade(root, foliage, 3.4, 'foliage-b', 0.6, 'street');
  assert.equal(mergeStaticChunks(root, {}, new Set([moving])).chunks, 0);
  assert.equal(root.children.length, 5);
});

test('Выкладка товаров остаётся отдельным слоем при общем материале фасада', () => {
  const root = new Group();
  const material = new MeshStandardMaterial();
  const first = facade(root, material, 1, 'display-a', 0.27, 'street');
  const second = facade(root, material, 2.2, 'display-b', 0.83, 'street');
  const wall = facade(root, material, 3, 'wall', 0.8, 'street');
  first.userData.layer = second.userData.layer = 'Display';
  const result = mergeStaticChunks(root);
  assert.equal(result.chunks, 1);
  assert.equal(root.children[0], wall);
  assert.equal(root.children[1].userData.layer, 'Display');
  assert.deepEqual(root.children[1].userData.faceRanges.map(({ record }) => record.stableId), ['display-a', 'display-b']);
});

test('Однотонные материалы одной секции сохраняют линейный цвет, шероховатость, UV2 и выбор', () => {
  const root = new Group();
  const wine = new MeshStandardMaterial({ color: 0xbc3932, roughness: 0.9 });
  const metal = new MeshStandardMaterial({ color: 0x8a9b9a, roughness: 0.31, metalness: 0.8 });
  const tile = new MeshStandardMaterial({ map: new Texture() });
  for (const [x, material, id, section] of [[1, wine, 'wine', 'front'], [2, metal, 'metal', 'front'],
    [3, tile, 'tile', 'front'], [4, metal, 'other', 'back']]) {
    facade(root, material, x, id, 0.6, section).userData.layer = 'Architecture';
  }

  assert.equal(mergeStaticChunks(root, {}, new Set(), true).chunks, 1);
  const merged = root.children.find(({ material }) => material.vertexColors);
  assert.ok(merged && root.children.some(({ userData }) => userData.stableId === 'tile')
    && root.children.some(({ userData }) => userData.stableId === 'other'));
  root.updateMatrixWorld(true);
  const rgb = merged.geometry.getAttribute('color');
  const surface = merged.geometry.getAttribute('b01Surface');
  assert.ok(Math.abs(rgb.getX(0) - wine.color.r) < 1e-6);
  assert.ok(Math.abs(rgb.getZ(24) - metal.color.b) < 1e-6);
  assert.ok(Math.abs(surface.getX(0) - wine.roughness) < 1e-6);
  assert.ok(Math.abs(surface.getY(24) - metal.metalness) < 1e-6);
  const rays = [1, 2].map((x) => new Raycaster(new Vector3(x, 0, 4), new Vector3(0, 0, -1))
    .intersectObject(merged)[0]);
  assert.deepEqual(rays.map((hit) => mergedFaceRecord(merged.userData.faceRanges, hit.faceIndex).stableId), ['wine', 'metal']);
  assert.ok(rays.every(({ uv1 }) => Math.abs(uv1.x - 0.6) < 1e-6));
  const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader:
    '#include <common>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>' };
  merged.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vB01Surface = b01Surface/);
  assert.match(shader.fragmentShader, /float metalnessFactor = vB01Surface.y/);
});
