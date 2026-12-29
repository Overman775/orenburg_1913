import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { installDistanceDetail } from '../src/distance-detail.js';
import { sourceRecord } from '../src/static-meshes.js';

test('Мелкая выкладка скрывается в дальней перспективе и при приближении возвращает исходный паспорт', () => {
  const model = new Group();
  const material = new MeshStandardMaterial();
  const near = new Mesh(new BoxGeometry(0.18, 0.24, 0.2), material);
  const far = new Mesh(near.geometry, material);
  const moving = new Mesh(near.geometry, material);
  const facade = new Mesh(near.geometry, material);
  for (const [i, mesh] of [near, far, moving, facade].entries()) {
    mesh.position.set(i - 1, 0, i === 0 ? -20 : -120);
    mesh.userData = { layer: i === 3 ? 'Architecture' : 'Display', stableId: `object${i}`, passportId: 'B01' };
    mesh.layers.enable(20);
    model.add(mesh);
  }
  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 600);
  const detail = installDistanceDetail(model, {}, new Set([moving]));
  detail.apply(camera, 1080);
  assert.deepEqual(detail.stats, { candidates: 2, hidden: 1 });
  assert.equal(far.layers.isEnabled(0), false);
  assert.equal(far.layers.isEnabled(20), true);
  assert.ok(moving.layers.isEnabled(0) && facade.layers.isEnabled(0) && near.layers.isEnabled(0));
  camera.position.z = -112;
  detail.apply(camera, 1080);
  assert.equal(far.layers.isEnabled(0), true);
  assert.equal(detail.stats.hidden, 0);
  const ray = new Raycaster(new Vector3(0, 0, -112), new Vector3(0, 0, -1));
  assert.equal(sourceRecord(ray.intersectObject(far)[0].object, {}).stableId, 'object1');
});
