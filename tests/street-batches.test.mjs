import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BufferAttribute, BufferGeometry, Group, Matrix3, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3,
} from 'three';
import { fromLocal } from '../src/coordinates.js';
import { selectStaticShadowLayer, SECTION_SELECTION_LAYER } from '../src/split-shadows.js';
import { buildStreetBatches } from '../src/street-batches.js';
import { createStreetDepthGeometry, streetDepthPatches, windowDepthPairs } from '../src/street-depth.js';

function triangle() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.6, -0.5, 0, 0.6, -0.5, 0, 0, 0.65, 0]), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
  geometry.setAttribute('uv1', new BufferAttribute(new Float32Array([0.125, 0.25, 0.25, 0.5, 0.5, 1]), 2));
  geometry.setAttribute('color', new BufferAttribute(new Uint8Array([255, 70, 5, 100, 200, 30, 17, 11, 19]), 3, true));
  geometry.setAttribute('tangent', new BufferAttribute(new Float32Array([1, 0, 0, -1, 1, 0, 0, -1, 1, 0, 0, -1]), 4));
  geometry.setIndex([0, 1, 2]);
  return geometry;
}

function place(geometry, material, root, s, id) {
  const mesh = new Mesh(geometry, material);
  mesh.position.copy(fromLocal(s, 0, 0));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  Object.assign(mesh.userData, { layer: 'Display', passportId: 'B01', stableId: id });
  root.add(mesh);
  return mesh;
}

function face(camera, mesh) {
  const goal = mesh.getWorldPosition(new Vector3());
  const normal = new Vector3(0, 0, 1).applyMatrix3(new Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize();
  camera.position.copy(goal).addScaledVector(normal, 1.5);
  camera.lookAt(goal);
  camera.updateMatrixWorld();
}

test('street batches retain attributes, exact selection and independent full shadow range', async () => {
  const world = new Scene();
  const root = new Group();
  root.position.set(1, 0.5, -3);
  root.rotation.y = 0.4;
  root.scale.set(1.1, 0.75, 1.5);
  world.add(root);
  const section = new Group();
  section.userData.section = 'north';
  section.rotation.x = 0.15;
  root.add(section);
  const geometry = triangle();
  const material = new MeshStandardMaterial({ color: 0x737433, vertexColors: true, alphaTest: 0.2 });
  const meshes = [place(geometry, material, section, 0, 'D010'), place(geometry, material, section, 55, 'D011')];
  meshes[0].layers.enable(SECTION_SELECTION_LAYER);
  const moving = place(geometry, material, section, 70, 'Cast_Birch');
  const excluded = new Set([moving]);
  const glass = place(geometry, new MeshStandardMaterial({ transparent: true }), section, 90, 'D012');
  const camera = new PerspectiveCamera(12, 1.3, 0.02, 350);
  const batch = await buildStreetBatches(root, {}, { minMeshes: 2, exclude: excluded, batchShadows: true, localOrigin: true });
  assert.equal(batch.group.parent, null);
  assert.deepEqual([...batch.originals], meshes);
  assert.ok(meshes.every((mesh) => !mesh.layers.isEnabled(0) && mesh.layers.isEnabled(SECTION_SELECTION_LAYER) && !mesh.castShadow));
  assert.ok(moving.layers.isEnabled(0) && moving.castShadow);
  assert.ok(glass.layers.isEnabled(0) && glass.castShadow);
  const [color, shadow] = batch.group.children;
  assert.equal(color.material, material);
  assert.equal(shadow.material, material);
  assert.equal(shadow.geometry.index, color.geometry.index);
  assert.equal(shadow.geometry.attributes.position, color.geometry.attributes.position);
  assert.equal(shadow.geometry.attributes.uv1, color.geometry.attributes.uv1);
  assert.deepEqual(Array.from(color.geometry.attributes.uv1.array.slice(0, 6)), Array.from(geometry.attributes.uv1.array));
  assert.ok(color.geometry.attributes.color.normalized);
  assert.deepEqual(Array.from(color.geometry.attributes.color.array.slice(0, 9)), Array.from(geometry.attributes.color.array));
  assert.equal(color.geometry.attributes.tangent.getW(0), -1);
  assert.deepEqual(shadow.geometry.drawRange, { start: 0, count: 6 });
  assert.ok(!color.castShadow && shadow.castShadow);

  root.add(batch.group);
  world.updateMatrixWorld(true);
  const shadowCamera = new PerspectiveCamera();
  selectStaticShadowLayer(root, { shadow: { camera: shadowCamera } });
  assert.ok(shadowCamera.layers.test(shadow.layers));
  assert.ok(!shadow.layers.isEnabled(0));
  const ray = new Raycaster();
  ray.layers.enable(SECTION_SELECTION_LAYER);
  for (const [index, mesh] of meshes.entries()) {
    face(camera, mesh);
    batch.update(camera);
    assert.deepEqual(color.geometry.drawRange, { start: index * 3, count: 3 });
    assert.equal(batch.stats.activeCalls, 1);
    assert.equal(batch.stats.activeTriangles, 1);
    assert.equal(batch.stats.shadowTriangles, 2);
    assert.ok(shadow.visible && color.visible);
    ray.setFromCamera(new Vector2(), camera);
    assert.equal(ray.intersectObject(world, true)[0].object, mesh);
  }

  camera.rotateY(Math.PI);
  camera.updateMatrixWorld();
  batch.update(camera);
  assert.ok(!color.visible && shadow.visible);
  assert.equal(shadow.geometry.drawRange.count, 6);
  section.visible = false;
  batch.update(camera);
  assert.ok(!color.visible && !shadow.visible);
  section.visible = true;
  face(camera, meshes[0]);
  batch.setLayerVisible('Display', false);
  batch.update(camera);
  assert.ok(!color.visible && !shadow.visible && meshes.every((mesh) => !mesh.visible));
  batch.setLayerVisible('Display', true);
  batch.update(camera);
  assert.ok(color.visible && shadow.visible && meshes.every((mesh) => mesh.visible));
  batch.dispose();
  assert.equal(batch.group.parent, null);
  assert.ok(meshes.every((mesh) => mesh.layers.isEnabled(0) && mesh.castShadow));
  assert.ok(meshes[0].layers.isEnabled(SECTION_SELECTION_LAYER));
  assert.ok(!meshes[1].layers.isEnabled(SECTION_SELECTION_LAYER));
});

test('Временный список отрисовки сохраняет движение, стекло, тени и исходный выбор после ошибки', async () => {
  const root = new Group(), facade = new Group(), mixed = new Group();
  root.add(facade, mixed);
  const geometry = triangle(), material = new MeshStandardMaterial();
  const sign = place(geometry, material, facade, 0, 'D010');
  const railing = place(geometry, material, mixed, 4, 'D011');
  const glass = place(geometry, new MeshStandardMaterial({ transparent:true }), mixed, 11, 'glass');
  const moving = place(geometry, material, mixed, 16, 'Cast_Birch');
  const batch = await buildStreetBatches(root, {}, {minMeshes:2, batchShadows:true, exclude:new Set([moving])});
  root.add(batch.group);
  root.updateMatrixWorld(true);
  root.traverse(node => { if (node !== moving) node.matrixAutoUpdate=false; });
  const originals = [root.children, mixed.children];
  const render = batch.frozenDrawList();
  assert.equal(batch.stats.selectionOnly,2);
  assert.throws(() => {
    try {
      render(true);
      assert.deepEqual(root.children,[mixed,batch.group]);
      assert.deepEqual(mixed.children,[glass,moving]);
      assert.ok(batch.group.children.some(mesh => mesh.castShadow));
      throw Error('test render failure');
    } finally { render(false); }
  }, /test render failure/);
  assert.equal(root.children,originals[0]);
  assert.equal(mixed.children,originals[1]);
  assert.ok(mixed.children.includes(railing));
  const camera=new PerspectiveCamera(20,1,.05,100);
  face(camera,sign);
  const ray=new Raycaster();
  ray.layers.enable(SECTION_SELECTION_LAYER);
  ray.setFromCamera(new Vector2(),camera);
  assert.equal(ray.intersectObject(root,true)[0].object,sign);
});

test('shadow ownership and unindexed source stay intact when only color is batched', async () => {
  const root = new Group();
  const geometry = triangle().toNonIndexed();
  const material = new MeshStandardMaterial();
  const meshes = [place(geometry, material, root, 0, 'D010'), place(geometry, material, root, 1, 'D011')];
  meshes[1].castShadow = false;
  const batch = await buildStreetBatches(root, {}, { minMeshes: 2 });
  assert.equal(batch.originals.size, 2);
  assert.equal(batch.stats.shadowStreams, 0);
  assert.equal(batch.group.children[0].geometry.index.count, 6);
  assert.ok(meshes[0].castShadow);
  assert.ok(!meshes[1].castShadow);
  assert.equal(meshes[0].geometry.index, null);
  batch.dispose();
});

function depthTriangle(vertices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices.flat()), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.setAttribute('uv1', new BufferAttribute(new Float32Array(vertices.flatMap(([x, y]) => [x / 2, y / 2])), 2));
  geometry.setIndex([0, 1, 2]);
  return geometry;
}

test('depth priority colors only the overlap of a known local pair; UV2, original selection and shadows stay exact', async () => {
  const root = new Group();
  const bodyMaterial = new MeshStandardMaterial({ name: 'B01.Civic' });
  const trimMaterial = new MeshStandardMaterial({ name: 'B01.Ledge' });
  const ambiguousMaterial = new MeshStandardMaterial({ name: 'B01.Ivory' });
  const foreground = depthTriangle([[0, 0, 0], [2, 0, 0], [0, 2, 0]]);
  const background = depthTriangle([[1, 0, 0], [2, 0, 0], [1, 1, 0]]);
  const originalMeshes = [];
  for (const s of [10, 35]) {
    const section = new Group();
    section.name = 'P_Window';
    section.position.copy(fromLocal(s, 10, 0));
    root.add(section);
    const trim = place(foreground, trimMaterial, section, 0, `Detail_${s}`);
    originalMeshes.push(trim);
    const body = place(background, bodyMaterial, section, 0, `Body_${s}`);
    const ambiguous = place(foreground, ambiguousMaterial, section, 0, `Ivory_${s}`);
    assert.equal(streetDepthPatches(ambiguous, windowDepthPairs, new Map()), null);
    const patches = streetDepthPatches(trim, windowDepthPairs, new Map());
    assert.equal(patches.length, 1);
    const geometry = createStreetDepthGeometry(foreground, patches);
    for (let i = 0; i < geometry.attributes.position.count; i++) {
      const position = geometry.attributes.position;
      const uv = geometry.attributes.uv1;
      assert.ok(position.getX(i) >= 1);
      assert.equal(uv.getX(i), position.getX(i) / 2);
      assert.equal(uv.getY(i), position.getY(i) / 2);
    }
    const p = geometry.attributes.position;
    const a = new Vector3().fromBufferAttribute(p, 0);
    const b = new Vector3().fromBufferAttribute(p, 1);
    const c = new Vector3().fromBufferAttribute(p, 2);
    assert.equal(b.sub(a).cross(c.sub(a)).length() / 2, 0.5);
    geometry.dispose();
    body.position.z += 0.002;
    body.updateMatrix();
    assert.equal(streetDepthPatches(trim, windowDepthPairs, new Map()), null);
    body.position.z -= 0.002;
    body.updateMatrix();
  }
  const batch = await buildStreetBatches(root, {}, { minMeshes: 2, batchShadows: true, localOrigin: true, depthTieBreak: true });
  assert.equal(batch.stats.depthStreams, 1);
  assert.equal(batch.stats.depthSources, 2);
  assert.equal(batch.stats.depthTriangles, 2);
  assert.equal(batch.stats.shadowTriangles, 6);
  const [overlay] = batch.group.children.filter((mesh) => mesh.userData.streetDepthOverlay);
  assert.equal(overlay.geometry.index.count, 6);
  assert.ok(overlay.material.polygonOffset && overlay.material.polygonOffsetUnits < 0 && !overlay.castShadow);
  assert.ok(!trimMaterial.polygonOffset);
  assert.equal(batch.originals.has(overlay), false);
  assert.ok(originalMeshes.every((mesh) => mesh.layers.isEnabled(SECTION_SELECTION_LAYER) && mesh.geometry === foreground));
  batch.dispose();
  assert.ok(originalMeshes.every((mesh) => mesh.castShadow && mesh.layers.isEnabled(0)));
});
