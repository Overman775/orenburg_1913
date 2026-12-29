import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { rectangleColliders } from '../src/colliders.js';
import { cameraSettings, fromBlender, fromLocal, localCoordinates, positionCamera, projectAnchor, solarGeometry, toBlender } from '../src/coordinates.js';
import { EYE_HEIGHT, WALK_SPEED, Walker, WalkSurface } from '../src/walk.js';
import { streetShadowFit } from '../src/shadows.js';
import { batchStaticMeshes } from '../src/static-meshes.js';
import { glassFacadePlane, probeDirectionUV, selectProbe } from '../src/glass-probes.js';

function near(actual, expected, epsilon = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} ∉ ${expected} ± ${epsilon}`);
}

test('K05 и K06 согласованы с axis.csv, правая сторона сохраняет знак', () => {
  assert.deepEqual(toBlender(fromBlender([0, 0, 0])).map((value) => value || 0), [0, 0, 0]);
  const k06 = fromBlender([-82.72, 224.76, 0]);
  assert.deepEqual(k06.toArray(), [-82.72, 0, -224.76]);
  const local = localCoordinates(k06.x, -k06.z);
  near(local.s, 239.5, 0.02);
  near(local.t, 0);
  const right = fromLocal(145, 10, 1);
  near(localCoordinates(right.x, -right.z).s, 145);
  near(localCoordinates(right.x, -right.z).t, 10);
  near(right.y, 1);
  assert.ok(right.x > fromLocal(145, 0, 1).x);
});

test('Луч солнца и метровая тень сохраняют направление и длину', () => {
  const sun = solarGeometry({ azimuth: 241, elevation: 39 });
  near(sun.direction.length(), 1);
  near(sun.shadowAzimuth, 61);
  near(sun.shadowLengthPerMeter, 1.235, 0.001);
  const [east, north, up] = toBlender(sun.direction);
  assert.ok(east < 0 && north < 0 && up > 0);
  const projection = sun.direction.clone().multiplyScalar(-1 / sun.direction.y);
  near(Math.hypot(projection.x, projection.z), sun.shadowLengthPerMeter);
});

test('HDR-панорама сохраняет продольный азимут, стороны улицы и высоту', () => {
  near(probeDirectionUV(fromLocal(1, 0, 0))[0], 0.5);
  near(probeDirectionUV(fromLocal(0, -1, 0))[0], 0.25);
  near(probeDirectionUV(fromLocal(0, 1, 0))[0], 0.75);
  near(probeDirectionUV(new Vector3(0, 1, 0))[1], 1);
  near(probeDirectionUV(new Vector3(0, -1, 0))[1], 0);
});

test('Панорама поперечной улицы использует плоскость s и отдельные ID витрин', () => {
  const fruit = { id: 'Fruits', stz: [224.686, -26.667, 2.013], facadeS: 250.8,
    facadeTop: 14, radiusS: 4, radiusT: 9.5, maxHeight: 5.5, nodes: ['GD_Return_L01_00'] };
  const shanin = { id: 'Shanin', stz: [224.875, -32.057, 2.121], facadeS: 250.8,
    radiusS: 4, radiusT: 10.5, maxHeight: 5.5, nodes: ['GD_Return_L02_00'] };
  const point = fromLocal(224.175, -26.5, 2.26);
  assert.equal(selectProbe([shanin, fruit], point, { stableId: 'GD_Return_L01_00' }), fruit);
  assert.equal(selectProbe([shanin, fruit], point, { stableId: 'GD_Kiosk' }), null);
  assert.deepEqual(glassFacadePlane(fruit), [250.8, 14, 0, 1]);
  assert.deepEqual(glassFacadePlane({ facadeT: -10.6 }), [-10.6, 15, 0, 0]);
  assert.deepEqual(glassFacadePlane({ groundZ: 0.16 }), [0, 15, 0.16, 2]);
});

test('Камера сохраняет вертикальный угол поля зрения и положение ориентиров', () => {
  const camera = new PerspectiveCamera(1, 1, 0.04, 600);
  const settings = cameraSettings({ id: 'test', eye: [0, 0, 1], target: [0, 5, 1], vfov: 60, aspect: 16 / 9 });
  positionCamera(camera, settings);
  const center = projectAnchor(camera, fromBlender([0, 5, 1]), 1920, 1080);
  near(center.x, 960);
  near(center.y, 540);
  const top = projectAnchor(camera, fromBlender([0, 5, 1 + 5 * Math.tan(Math.PI / 6)]), 1920, 1080);
  near(top.y, 0);
  assert.equal(projectAnchor(camera, fromBlender([0, -5, 1]), 1920, 1080).visible, false);
});

function testWorld(bounds) {
  const limits = { s0: 0, s1: 10, t0: 0, t1: 4 };
  const floor = { ...limits, kind: 'floor', z: 0 };
  const { graph, allowed } = rectangleColliders([floor, ...bounds], limits);
  return new WalkSurface(graph, allowed);
}

function walk(surface, s, t, targetS, seconds) {
  const walker = new Walker(new PerspectiveCamera(55, 1), surface);
  assert.ok(walker.spawn(fromLocal(s, t, 0), fromLocal(targetS, t, EYE_HEIGHT)));
  walker.key('KeyW', true);
  for (let frame = 0; frame < seconds * 120; frame++) walker.update(1 / 120);
  return walker;
}

test('Идти можно с заданной скоростью, стены и край останавливают капсулу', () => {
  const wall = { s0: 6, s1: 6.2, t0: 0, t1: 4, z: 0, kind: 'wall' };
  const surface = testWorld([wall]);
  const oneSecond = walk(surface, 2, 2, 8, 1).feet();
  // Distance from rest is the sum of 120 velocity samples of the
  // exponential approach to the walking speed (lambda = 10 per second).
  assert.equal(WALK_SPEED,2.24);
  const decay = Math.exp(-10/120);
  const one = WALK_SPEED * (1 - decay * (1 - decay**120) / ((1-decay)*120));
  near(localCoordinates(oneSecond.x, -oneSecond.z).s, 2 + one, 0.002);
  const reachedWall = walk(surface, 2, 2, 8, 7).feet();
  near(localCoordinates(reachedWall.x, -reachedWall.z).s, 5.75, 0.025);
  const edge = walk(surface, 2, 2, -4, 5).feet();
  near(localCoordinates(edge.x, -edge.z).s, 0.25, 0.02);
  near(edge.y, 0);
});

test('Капсула поднимается и спускается по настилам в пределах высоты ступени', () => {
  const steps = [
    { s0: 3, s1: 6, t0: 1, t1: 3, z: 0.15, height: 0.15, kind: 'step' },
    { s0: 4.5, s1: 5, t0: 1, t1: 3, z: 0.32, height: 0.17, kind: 'step' },
  ];
  const surface = testWorld(steps);
  const raised = walk(surface, 2, 2, 8, 1).feet();
  near(raised.y, 0.15);
  const middle = 4.75;
  // Visit the middle of the short second tread before stepping down.
  const seconds = (middle-2)/WALK_SPEED + .096;
  const second = walk(surface, 2, 2, 8, seconds).feet();
  near(localCoordinates(second.x,-second.z).s, middle, .025);
  near(second.y, 0.32);
  const after = walk(surface, 2, 2, 8, 5).feet();
  near(after.y, 0);
  assert.ok(localCoordinates(after.x, -after.z).s > 8);
});

test('При диагональном спуске с мостка капсула учитывает боковую опору стопы', () => {
  const bounds = [
    { kind: 'floor', s0: 220, s1: 225.72, t0: -14, t1: -8.4, z: 0.16 },
    { kind: 'step', s0: 225.42, s1: 225.75425, t0: -10.784, t1: -9.278, z: 0.236125, height: 3.2 },
  ];
  const { graph } = rectangleColliders(bounds);
  const surface = new WalkSurface(graph);
  const start = fromLocal(225.2603, -9.83054, 0.236125);
  let capsule = surface.capsuleAt(start);
  const aim = fromLocal(223.46, -11.679, 0.236125);
  const move = aim.clone().sub(start).setLength(1.3 / 90);
  for (let step = 0; step < 40; step++) capsule = surface.advance(capsule, move);
  const end = surface.feet(capsule);
  near(end.y, 0.16);
  assert.ok(end.distanceTo(start) > 0.4);
});

test('Возврат и ручное управление используют текущую безопасную позицию', () => {
  const walker = new Walker(new PerspectiveCamera(55, 1), testWorld([]));
  assert.ok(walker.spawn(fromLocal(2, 2, 0), fromLocal(8, 2, EYE_HEIGHT)));
  const start = walker.feet();
  walker.follow([fromLocal(8, 2, 0)]);
  for (let frame = 0; frame < 120; frame++) walker.update(1 / 120);
  const during = walker.feet();
  assert.ok(during.distanceTo(start) > 1.25);
  walker.key('ArrowDown', true);
  assert.equal(walker.path, null);
  assert.deepEqual(walker.feet().toArray(), during.toArray());
  walker.reset();
  near(walker.feet().distanceTo(start), 0);
  near(walker.camera.position.y, EYE_HEIGHT);
});

test('Автопрогулка проходит в обе стороны и завершает обработку при блокировке', () => {
  const route = [fromLocal(2, 2, 0), fromLocal(4, 2, 0), fromLocal(8, 2, 0)];
  const wall = { s0: 6, s1: 6.2, t0: 0, t1: 4, z: 0, kind: 'wall' };
  const walker = new Walker(new PerspectiveCamera(55, 1), testWorld([]));
  for (const direction of [route, [...route].reverse()]) {
    assert.ok(walker.spawn(direction[0], direction[1].clone().setY(EYE_HEIGHT)));
    walker.follow(direction.slice(1));
    for (let frame = 0; frame < 90 * 7 && walker.path; frame++) walker.update(1 / 90);
    assert.equal(walker.pathResult, 'completed');
    assert.ok(walker.feet().distanceTo(direction.at(-1)) < 0.07);
  }
  const blocked = new Walker(new PerspectiveCamera(55, 1), testWorld([wall]));
  assert.ok(blocked.spawn(route[0], route[1].clone().setY(EYE_HEIGHT)));
  blocked.follow(route.slice(1));
  for (let frame = 0; frame < 90 * 7 && blocked.path; frame++) blocked.update(1 / 90);
  assert.equal(blocked.pathResult, 'blocked');
});

test('Область тени охватывает передний и дальний план архивного ракурса', () => {
  const camera = new PerspectiveCamera(28, 1.28, 0.04, 650);
  camera.position.copy(fromLocal(-50, 4, 12));
  camera.lookAt(fromLocal(53, 3, 6));
  const sun = solarGeometry({ azimuth: 241, elevation: 39 }).direction;
  const limits = { s0: -18, s1: 265, t0: -22, t1: 22 };
  const bounds = new Box3(new Vector3(-200, -1, -500), new Vector3(110, 34, 85));
  const fit = streetShadowFit(camera, sun, limits, bounds, 4096, 290, 37);
  const right = new Vector3(0, 1, 0).cross(sun).normalize();
  const up = sun.clone().cross(right);
  for (const s of [-26, 12, 80, 174, 225]) {
    const relative = fromLocal(s, 3, 0).sub(fit.center);
    assert.ok(Math.abs(relative.dot(right)) < fit.width && Math.abs(relative.dot(up)) < fit.height);
  }
});

test('Инстансы сохраняют alphaTest, флаги теней и отдельные паспорта при выборе мышью', () => {
  const root = new Group();
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  const material = new MeshStandardMaterial({ alphaTest: 0.445 });
  for (const n of [1, 2]) {
    const parent = new Group();
    parent.position.x = n;
    parent.name = `Node_${n}`;
    const item = new Mesh(geometry, material);
    item.userData.stableId = `Stable_${n}`;
    item.castShadow = item.receiveShadow = true;
    parent.add(item);
    root.add(parent);
  }
  const stats = batchStaticMeshes(root, { Node_1: 'H01', Node_2: 'H02' });
  assert.deepEqual(stats, { batches: 1, instances: 2, retainedPassports: 2, alphaTestInstances: 2 });
  root.updateMatrixWorld(true);
  for (const n of [1, 2]) {
    const ray = new Raycaster(new Vector3(n, 0, 4), new Vector3(0, 0, -1));
    const [hit] = ray.intersectObject(root, true);
    const record = hit.object.userData.instanceRecords[hit.instanceId];
    assert.equal(record.passportId, `H0${n}`);
    assert.equal(record.stableId, `Stable_${n}`);
    assert.equal(hit.object.material.alphaTest, 0.445);
    assert.ok(hit.object.castShadow && hit.object.receiveShadow);
  }
});
