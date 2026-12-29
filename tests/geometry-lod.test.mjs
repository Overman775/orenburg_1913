import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, BufferAttribute, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { GeometryLod } from '../src/geometry-lod.js';

test('Дальний индекс сохраняет исходные атрибуты, луч выбора и отдельный исходный меш тени', () => {
  const scene = new Scene();
  const geometry = new BoxGeometry();
  geometry.clearGroups();
  geometry.setAttribute('uv1', geometry.getAttribute('uv').clone());
  const color = new BufferAttribute(new Uint16Array(geometry.getAttribute('position').count * 3), 3, true);
  geometry.setAttribute('color', color);
  const mesh = new Mesh(geometry, new MeshBasicMaterial());
  mesh.castShadow = true;
  mesh.layers.enable(20);
  mesh.userData.stableId = 'StreetSetts1';
  let raycastGeometry;
  mesh.raycast = function () { raycastGeometry = this.geometry; };
  scene.add(mesh);
  scene.updateMatrixWorld(true);

  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 600);
  const system = new GeometryLod();
  assert.ok(system.add(mesh, { originalIndexCount: geometry.index.count, vertexCount: color.count,
    levels: [{ index: new BufferAttribute(new Uint16Array([0, 2, 1]), 1), minDistance: 50, maxError: 0.025 }] }));
  system.preserveShadows();
  const proxy = system.shadowMeshes.get(mesh);
  assert.equal(proxy.geometry, geometry);
  assert.ok(proxy.castShadow && proxy.layers.isEnabled(20));
  assert.ok(!mesh.castShadow && !proxy.layers.isEnabled(0));

  camera.position.z = 60;
  system.apply(camera, 1080, new Map());
  assert.equal(mesh.geometry.index.count, 3);
  assert.equal(mesh.geometry.getAttribute('uv1'), geometry.getAttribute('uv1'));
  assert.equal(mesh.geometry.getAttribute('color'), color);
  mesh.raycast();
  assert.equal(raycastGeometry, geometry);
  assert.equal(mesh.geometry.index.count, 3);
  assert.equal(mesh.userData.stableId, 'StreetSetts1');
  camera.position.z = 12;
  system.apply(camera, 1080, new Map());
  assert.equal(mesh.geometry, geometry);
});
