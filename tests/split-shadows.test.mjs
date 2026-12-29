import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoxGeometry, DirectionalLight, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial,
  OrthographicCamera, PerspectiveCamera, Scene, SkinnedMesh, Sphere, Vector3,
} from 'three';
import { installSkinCulling } from '../src/skin-culling.js';
import { fromLocal, solarGeometry } from '../src/coordinates.js';
import { blockShadowFit, blockShadowResolution } from '../src/shadows.js';
import { actorShadowFilter, combineDirectionalShadows, installSplitShadows, shadowCanReachView } from '../src/split-shadows.js';

test('Неподвижные карты теней охватывают углы квартала и весь диапазон актёров', () => {
  const limits = { s0:-18, s1:270.975, t0:-22.5, t1:21.5 };
  for (const [azimuth,elevation] of [[241,39],[246,12],[179,60],[16,8],[65,30]]) {
    const {direction} = solarGeometry({azimuth, elevation});
    for (const moving of [false,true]) {
      const {width,height,center} = blockShadowFit(direction,limits,moving);
      const camera = new OrthographicCamera(-width,width,height,-height,0.2,Math.max(width,height)*6);
      camera.position.copy(center).addScaledVector(direction,Math.max(width,height)*3);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      for (const s of [limits.s0-(moving?9:43),limits.s1+(moving?9:43)]) {
        for (const t of [limits.t0-(moving?4:17),limits.t1+(moving?4:17)]) {
          for (const z of [-2, moving?6:33]) {
            const point = fromLocal(s,t,z).project(camera);
            assert.ok(point.toArray().every(v => Math.abs(v) < 1), JSON.stringify({s,t,z,point}));
          }
        }
      }
    }
  }
  for (const limit of [2048,4096,8192,16384]) {
    for (const tier of ['high','balanced']) for (const moving of [true,false]) {
      const {width,height} = blockShadowResolution(limit,tier,moving);
      assert.ok(width <= limit && height <= limit && height > 0 && width > height);
    }
  }
});

function frustum(camera) {
  camera.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4()
    .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

test('Отсечение сохраняет падающую в кадр тень невидимого персонажа и возвращает её на повороте', () => {
  const camera = new OrthographicCamera(-2,2,2,-2,.1,20);
  const region = frustum(camera);
  const sphere = new Sphere(new Vector3(3,1,-5),.4);
  const light = new Vector3(2,1,0).normalize();
  assert.equal(region.intersectsSphere(sphere),false);
  assert.equal(shadowCanReachView(region,sphere,light,0),true);
  assert.equal(shadowCanReachView(region,sphere,light.clone().setX(-light.x),0),false);
  const mesh = new Mesh();
  const anchor = new Group();
  mesh.layers.enable(21);
  const filter = actorShadowFilter([{sphere,anchor,meshes:[mesh]}],null,0);
  assert.equal(filter.update(camera,light),false);
  sphere.center.x=20;
  assert.equal(filter.update(camera,light),true);
  assert.equal(mesh.layers.isEnabled(21),false);
  assert.equal(mesh.layers.isEnabled(0),true);
  assert.equal(filter.update(camera,light),false);
  camera.position.x=20;
  camera.updateMatrixWorld();
  assert.equal(filter.update(camera,light),true);
  assert.equal(mesh.layers.isEnabled(21),true);
});

test('Две карты содержат свои группы объектов, основной свет учитывает обе', () => {
  const scene = new Scene();
  const root = new Group();
  const moving = new Group();
  const material = new MeshStandardMaterial();
  const wall = new Mesh(new BoxGeometry(), material);
  const carriage = new Mesh(new BoxGeometry(), material);
  const sun = new DirectionalLight(0xffffff, 5.5);
  moving.add(carriage);
  root.add(wall, moving);
  scene.add(root, sun, sun.target);
  const extra = installSplitShadows(scene, root, sun, new Set([moving]));
  assert.equal(extra.intensity, 0);
  assert.equal(sun.intensity, 5.5);
  assert.ok(wall.layers.test(sun.shadow.camera.layers));
  assert.ok(!wall.layers.test(extra.shadow.camera.layers));
  assert.ok(carriage.layers.test(extra.shadow.camera.layers));
  assert.ok(!carriage.layers.test(sun.shadow.camera.layers));
  assert.ok(wall.layers.isEnabled(0) && carriage.layers.isEnabled(0));
  assert.equal(sun.shadow.autoUpdate, false);
  assert.equal(extra.shadow.autoUpdate, false);
  assert.match(combineDirectionalShadows(), /min\( staticVisibility, movingVisibility \)/);
});

test('Фигура за краем кадра сохраняет тень и исходную проверку лучом', () => {
  const mesh = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial());
  mesh.userData.stableId = 'pedestrian';
  const horse = new Group();
  horse.userData.actor = 'horse';
  horse.position.set(4, 0, 0);
  horse.updateMatrixWorld();
  const originalRaycast = mesh.raycast;
  const groups = installSkinCulling([mesh], { worldBindings: [{ node: horse, track: { node: 'horse.Path' } }] },
    { pedestrian: { anchor: 'horse.Path', center: [0, 1, 0], radius: 1.5 } });
  assert.equal(groups.length, 1);
  const eye = new PerspectiveCamera(30, 1, 0.1, 20);
  eye.position.set(0, 1.7, 5);
  eye.lookAt(0, 1.7, 0);
  const shadow = new OrthographicCamera(-8, 8, 8, -8, 0.1, 20);
  shadow.position.set(0, 5, 10);
  shadow.lookAt(0, 0, 0);
  assert.ok(!mesh.intersectsFrustum(frustum(eye)));
  assert.ok(mesh.intersectsFrustum(frustum(shadow)));
  assert.equal(mesh.raycast, originalRaycast);
  horse.position.x = 0;
  horse.updateMatrixWorld();
  assert.ok(mesh.intersectsFrustum(frustum(eye)));
});

test('Граница непрозрачного костюма следует за опорой без пересчёта всех вершин', () => {
  const actor = new Group();
  const suit = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial());
  const lens = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial({transparent:true}));
  const shot = new PerspectiveCamera(70, 1, .1, 100);
  actor.userData.actor = suit.userData.stableId = lens.userData.stableId = 'passenger';
  suit.position.set(-2, 2, 0);
  suit.rotation.y = .35;
  suit.scale.setScalar(1.2);
  suit.updateMatrixWorld();
  const originalRaycast = suit.raycast;
  installSkinCulling([suit, lens], {worldBindings:[{node:actor,track:{node:'root'}}]},
    {passenger:{center:[0,1,0],radius:1.6}},true);
  for (const x of [0, 2, -12, 0]) {
    actor.position.set(x,1,-7);
    actor.updateMatrixWorld();
    suit.boundingSphere = null;
    assert.equal(suit.intersectsFrustum(frustum(shot)), x !== -12);
    lens.intersectsFrustum(frustum(shot));
    const worldSphere = suit.boundingSphere.clone().applyMatrix4(suit.matrixWorld);
    assert.ok(worldSphere.center.distanceTo(new Vector3(x,2,-7)) < 1e-6);
    assert.ok(Math.abs(worldSphere.radius-1.6)<1e-6);
    assert.equal(lens.boundingSphere, null);
    assert.equal(suit.raycast,originalRaycast);
  }
});
