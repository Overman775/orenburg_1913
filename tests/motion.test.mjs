import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AnimationClip, AnimationMixer, Bone, BoxGeometry, Float32BufferAttribute, Group, Matrix4, Mesh,
  MeshStandardMaterial, Raycaster, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3, VectorKeyframeTrack,
} from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { animatedSceneRoots, MotionPlayer, readMotion } from '../src/motion.js';
import { batchStaticMeshes, sourceRecord } from '../src/static-meshes.js';
import { World } from '../src/world.js';

const header = { version: 1, space: 'blender-world-z-up', fps: 24, frameStart: 1, referenceFrame: 1 };
const pose = (x = 0, y = 0, z = 0) => [x, y, z, 1, 0, 0, 0];
const track = (node, fields) => ({ node, kind: 'world-trs', ...fields });

function floats(...values) {
  const result = new ArrayBuffer(values.length * 4);
  const view = new DataView(result);
  values.forEach((value, i) => view.setFloat32(i * 4, value, true));
  return result;
}

function vectorNear(actual, expected) {
  assert.ok(actual.distanceTo(new Vector3(...expected)) < 1e-5, `${actual.toArray()} ≠ ${expected}`);
}

test('Двоичная дорожка читает offset в float и интерполирует между кадрами step', () => {
  const bytes = floats(29, -4, ...pose(1, 2, 3), ...pose(5, 6, 7));
  const motion = readMotion({ ...header, tracks: [track('cart', { offset: 2, count: 2, step: 4 })] }, bytes);
  const [item] = motion.tracks;
  const position = new Vector3();
  vectorNear(position.setFromMatrixPosition(item.matrixAt(1, new Matrix4())), [1, 3, -2]);
  vectorNear(position.setFromMatrixPosition(item.matrixAt(3, new Matrix4())), [3, 5, -4]);
  vectorNear(position.setFromMatrixPosition(item.matrixAt(5, new Matrix4())), [5, 7, -6]);
  vectorNear(position.setFromMatrixPosition(item.matrixAt(9, new Matrix4())), [5, 7, -6]);
});

test('Сборка воспроизводит вложенные абсолютные дорожки и исходное положение экспортированных узлов', () => {
  const scene = new Group();
  const body = new Group();
  const wheel = new Group();
  scene.add(body);
  body.add(wheel);
  body.userData.stableId = 'body';
  wheel.userData.stableId = 'wheel';
  body.position.set(2, 0, -1);
  wheel.position.set(0, 1, 0);
  const motion = readMotion({ ...header, tracks: [
    track('wheel', { samples: [pose(1, 0, 1), pose(3, 0, 2)] }),
    track('body', { samples: [pose(1, 0, 0), pose(3, 0, 0)] }),
  ] });
  const player = new MotionPlayer(scene, motion);
  player.setTime(0);
  vectorNear(body.getWorldPosition(new Vector3()), [2, 0, -1]);
  vectorNear(wheel.getWorldPosition(new Vector3()), [2, 1, -1]);
  player.setTime(1 / 24);
  vectorNear(body.getWorldPosition(new Vector3()), [4, 0, -1]);
  vectorNear(wheel.getWorldPosition(new Vector3()), [4, 2, -1]);
  player.setTime(0);
  vectorNear(wheel.getWorldPosition(new Vector3()), [2, 1, -1]);
});

test('Кватернион wxyz вращает вокруг оси Y после переноса из Blender и восстанавливает масштаб', () => {
  const s = Math.SQRT1_2;
  const bytes = floats(...pose(), 1, 1, 1, 0, 0, 0, s, 0, 0, s, 2, 3, 4);
  const motion = readMotion({ ...header, tracks: [track('wheel', { offset: 0, count: 2, stride: 10 })] }, bytes);
  const matrix = motion.tracks[0].matrixAt(2, new Matrix4());
  vectorNear(new Vector3(1, 0, 0).applyMatrix4(matrix), [0, 0, -2]);
  vectorNear(new Vector3(0, 1, 0).applyMatrix4(matrix), [0, 4, 0]);
});

test('Движущаяся ветвь исключается из статического инстансинга', () => {
  const node = new Group();
  node.userData.stableId = 'moving';
  const root = new Group();
  root.add(node);
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  const material = new MeshStandardMaterial();
  for (const [i, parent] of [node, root, root].entries()) {
    const mesh = new Mesh(geometry, material);
    mesh.position.x = i + 1;
    parent.add(mesh);
  }
  const motion = readMotion({ ...header, tracks: [track('moving', { samples: [pose()] })] });
  const player = new MotionPlayer(root, motion);
  const stats = batchStaticMeshes(root, {}, player.nodes);
  assert.equal(stats.instances, 2);
  assert.ok(node.children[0].isMesh);
  assert.ok(!node.children[0].isInstancedMesh);
});

test('Повреждённые диапазоны, опорные кадры и нулевые кватернионы отклоняются', () => {
  const bytes = floats(...pose());
  assert.throws(() => readMotion({ ...header, tracks: [track('x', { offset: 1, count: 1 })] }, bytes), /диапазон/);
  assert.throws(() => readMotion({ ...header, referenceFrame: 4, tracks: [track('x', { samples: [pose()] })] }), /опорный кадр/);
  assert.throws(() => readMotion({ ...header, tracks: [track('x', { samples: [[0, 0, 0, 0, 0, 0, 0]] })] }), /кватернион/);
});

test('Колесо, корпус и шаг персонажа используют одну шкалу при воспроизведении и повторном поиске кадра', () => {
  const scene = new Group();
  const cart = new Group(), wheel = new Group(), walker = new Group(), foot = new Group();
  cart.userData.stableId = 'cart';
  wheel.userData.stableId = 'wheel';
  walker.userData.stableId = 'walker';
  foot.name = 'Foot';
  const radius = 0.46;
  const distance = radius * Math.PI;
  wheel.position.set(0.8, radius, 0);
  walker.position.set(1, 0, -2);
  cart.add(wheel);
  walker.add(foot);
  scene.add(cart, walker);
  const atTimes = [0, 0.5, 1];
  const motion = readMotion({ ...header, tracks: [
    track('cart', { step: 12, samples: atTimes.map((t) => pose(0, distance * t, 0)) }),
    track('wheel', { step: 12, samples: atTimes.map((t) => [0.8, distance * t, radius,
      Math.cos(Math.PI * t / 2), Math.sin(Math.PI * t / 2), 0, 0]) }),
    track('walker', { step: 12, samples: atTimes.map((t) => pose(1 + t, 2, 0)) }),
  ] });
  const clip = new AnimationClip('step', 1, [new VectorKeyframeTrack('Foot.position', atTimes, [0, 0, 0, 0, 0.2, 0, 0, 0, 0])]);
  const mixer = new AnimationMixer(walker);
  mixer.clipAction(clip).play();
  const stage = { animationTime: 0, motion: new MotionPlayer(scene, motion), mixers: [mixer],
    renderer: { updateFrame() { this.started = true; }, render() { assert.equal(this.started,true); } },
    driver: { advance(t) { this.seconds = t; }, report(_,error) { throw error; } }, frameShadows() {} };

  function check(t) {
    vectorNear(cart.getWorldPosition(new Vector3()), [0, 0, -distance * t]);
    vectorNear(wheel.getWorldPosition(new Vector3()), [0.8, radius, -distance * t]);
    vectorNear(new Vector3(0, 1, 0).transformDirection(wheel.matrixWorld), [0, Math.cos(Math.PI * t), Math.sin(Math.PI * t)]);
    vectorNear(foot.getWorldPosition(new Vector3()), [1 + t, Math.min(t, 1-t) * 0.4, -2]);
  }

  World.prototype.setAnimationTime.call(stage, 0.25);
  check(0.25);
  World.prototype.render.call(stage, 0.375, true);
  assert.equal(stage.driver.seconds, .625);
  check(0.625);
  World.prototype.setAnimationTime.call(stage, 0.25);
  check(0.25);
});

test('Клип защищает свою ветвь и не отключает инстансинг статических соседей', () => {
  const root = new Group();
  const actor = new Group();
  actor.name = 'Actor';
  root.add(actor);
  const geometry = new BoxGeometry(0.4, 0.4, 0.4);
  const material = new MeshStandardMaterial();
  for (const [i, parent] of [actor, root, root].entries()) {
    const mesh = new Mesh(geometry, material);
    mesh.position.x = i + 1;
    parent.add(mesh);
  }
  const clip = new AnimationClip('actor', 1, [new VectorKeyframeTrack('Actor.position', [0, 1], [0, 0, 0, 1, 0, 0])]);
  const moving = animatedSceneRoots(root, [clip]);
  assert.deepEqual([...moving], [actor]);
  assert.equal(batchStaticMeshes(root, {}, moving).instances, 2);
  assert.ok(!actor.children[0].isInstancedMesh);
  const unresolved = new AnimationClip('fallback', 1, [new VectorKeyframeTrack('Missing.position', [0, 1], [0, 0, 0, 1, 0, 0])]);
  assert.deepEqual([...animatedSceneRoots(root, [unresolved])], [root]);
});

test('Два нативных актёра делят меш и клип, сохраняя независимые позы и фазу при перемотке', () => {
  const template = new Group();
  const geometry = new BoxGeometry(0.3, 0.7, 0.3);
  const count = geometry.getAttribute('position').count;
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  const foot = new Bone();
  foot.name = 'Foot';
  template.add(mesh, foot);
  template.updateMatrixWorld(true);
  mesh.bind(new Skeleton([foot]), mesh.matrixWorld);

  const first = cloneRig(template);
  const second = cloneRig(template);
  const scene = new Group();
  scene.add(first, second);
  first.userData.stableId = 'actor.first';
  second.userData.stableId = 'actor.second';
  second.position.x = 2;
  scene.updateMatrixWorld(true);
  const [firstSkin] = first.children;
  const [secondSkin] = second.children;
  assert.equal(firstSkin.geometry, secondSkin.geometry);
  assert.equal(firstSkin.material, secondSkin.material);
  assert.notEqual(firstSkin.skeleton, secondSkin.skeleton);
  assert.equal(firstSkin.skeleton.bones[0], first.children[1]);
  assert.equal(secondSkin.skeleton.bones[0], second.children[1]);
  assert.notEqual(firstSkin.skeleton.bones[0], secondSkin.skeleton.bones[0]);
  const clip = new AnimationClip('walk', 1, [
    new VectorKeyframeTrack('Foot.position', [0, 0.5, 1], [0, 0, 0, 0, 0.4, 0, 0, 0, 0]),
  ]);
  const phases = [0, 0.25];
  const mixers = [first, second].map((actor) => {
    const mixer = new AnimationMixer(actor);
    mixer.clipAction(clip).play();
    return mixer;
  });
  const motion = readMotion({ ...header, tracks: [
    track('actor.first', { step: 24, samples: [pose(), pose(1)] }),
    track('actor.second', { step: 24, samples: [pose(2), pose(2, 1)] }),
  ] });
  const player = new MotionPlayer(scene, motion);
  function seek(seconds) {
    mixers.forEach((mixer, i) => mixer.setTime(seconds + phases[i]));
    player.setTime(seconds);
    scene.updateMatrixWorld(true);
    return [firstSkin, secondSkin].map((skin) => skin.applyBoneTransform(0, new Vector3()).applyMatrix4(skin.matrixWorld));
  }
  const firstFrame = seek(0.125);
  vectorNear(firstFrame[0], [0.125, 0.1, 0]);
  vectorNear(firstFrame[1], [2, 0.3, -0.125]);
  const nextFrame = seek(0.5);
  vectorNear(nextFrame[0], [0.5, 0.4, 0]);
  vectorNear(nextFrame[1], [2, 0.2, -0.5]);
  seek(0.125).forEach((point, index) => vectorNear(point, firstFrame[index].toArray()));
});

function smallCastGlb() {
  const positions = floats(0, 1, 0, 1, 1, 0, 0, 1.2, 0);
  const indices = new Uint8Array(12);
  const weights = floats(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0);
  const inverseBind = floats(...new Matrix4().makeTranslation(0, -1, 0).toArray());
  const arrays = [positions, indices.buffer, weights, inverseBind];
  let bodyLength = 0;
  const bufferViews = arrays.map(({ byteLength }) => {
    const view = { buffer: 0, byteOffset: bodyLength, byteLength };
    bodyLength += byteLength;
    return view;
  });
  const spec = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 3] }],
    buffers: [{ byteLength: bodyLength }], bufferViews,
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 1, 0], max: [1, 1.2, 0] },
      { bufferView: 1, componentType: 5121, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: 1, type: 'MAT4' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
    skins: [{ joints: [2], inverseBindMatrices: 3 }, { joints: [5], inverseBindMatrices: 3 }],
    nodes: [
      { extras: { stableId: 'actor.01' }, children: [1, 2] },
      { mesh: 0, skin: 0, extras: { stableId: 'dress.01', passportId: 'B01-Cast' } },
      { name: 'shin.L', translation: [0, 1, 0] },
      { translation: [4, 0, 0], extras: { stableId: 'actor.02' }, children: [4, 5] },
      { mesh: 0, skin: 1, extras: { stableId: 'dress.02', passportId: 'B01-Cast' } },
      { name: 'shin.L', translation: [0, 1, 0] },
    ],
  };
  const json = Buffer.from(JSON.stringify(spec));
  const jsonPadded = Buffer.from(json.toString().padEnd(Math.ceil(json.length / 4) * 4, ' '));
  const prefix = Buffer.alloc(20);
  prefix.writeUInt32LE(0x46546c67, 0);
  prefix.writeUInt32LE(2, 4);
  prefix.writeUInt32LE(prefix.length + jsonPadded.length + 8 + bodyLength, 8);
  prefix.writeUInt32LE(jsonPadded.length, 12);
  prefix.writeUInt32LE(0x4e4f534a, 16);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(bodyLength, 0);
  binaryHeader.writeUInt32LE(0x004e4942, 4);
  const result = Buffer.concat([prefix, jsonPadded, binaryHeader, ...arrays.map((array) => Buffer.from(array))]);
  return result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
}

test('Отдельный GLB сохраняет кости, паспорта, тени и общий меш во внешней анимации', async () => {
  const cast = await new GLTFLoader().parseAsync(smallCastGlb(), '');
  const rootFrames = [1, 7, 11];
  const jointFrames = [1, 3, 7];
  const positions = [...pose(), ...pose(3), ...pose(5)];
  const rotations = [1, 0, 0, 0, Math.SQRT1_2, 0, 0, Math.SQRT1_2, 1, 0, 0, 0];
  const hips = [...pose(0, 1), ...pose(0, 1.5), ...pose(0, 1)];
  const rotationOffset = positions.length;
  const hipsOffset = rotationOffset + rotations.length;
  const rootFramesOffset = hipsOffset + hips.length;
  const bytes = floats(...positions, ...rotations, ...hips, ...rootFrames, ...jointFrames);
  const motion = readMotion({ ...header, tracks: [
    { ...track('actor.01', { offset: 0, count: 3 }), timesOffset: rootFramesOffset },
    { kind: 'joint-local-rotation', actor: 'actor.01', node: 'shin.L', offset: rotationOffset, count: 3,
      stride: 4, timesOffset: rootFramesOffset + rootFrames.length },
    { kind: 'joint-local-trs', actor: 'actor.02', node: 'shin.L', offset: hipsOffset, count: 3, step: 2, stride: 7 },
  ] }, bytes);
  const models = new Map([['/base.glb', { scene: new Group(), animations: [] }], ['/test.cast.glb', cast]]);
  const world = Object.assign(Object.create(World.prototype), {
    model: new Group(), mixers: [], skinnedMeshes: [], staticBatches: { batches: 0, instances: 0, retainedPassports: 0 },
    profile: { model: '/base.glb', cast: '/test.cast.glb' }, optimize: true,
    loader: { loadAsync: async (url) => models.get(url) },
    setupLight() {}, frameShadows() {}, renderer: { updateFrame() {}, render() { world.model.updateMatrixWorld(true); } },
    driver: { advance(t) { this.seconds = t; }, report(_,error) { throw error; } },
  });
  await world.load({ lighting: { directBaked: true } }, () => {}, motion);
  assert.equal(world.model.children.length, 2);
  assert.equal(world.motion.localBindings.length, 2);
  assert.equal(world.motion.worldBindings.length, 1);
  const [first, second] = world.skinnedMeshes;
  assert.equal(first.geometry, second.geometry);
  assert.equal(first.material, second.material);
  assert.equal(first.castShadow, true);
  assert.equal(first.receiveShadow, true);
  assert.equal(first.frustumCulled, false);
  assert.equal(sourceRecord(first, {}).stableId, 'dress.01');
  assert.equal(sourceRecord(second, {}).passportId, 'B01-Cast');
  assert.notEqual(first.skeleton.bones[0], second.skeleton.bones[0]);
  const vertex = (mesh) => mesh.applyBoneTransform(1, new Vector3(1, 1, 0)).applyMatrix4(mesh.matrixWorld);
  function seek(seconds) {
    world.setAnimationTime(seconds);
    world.render(0, false);
  }
  seek(2 / 24);
  vectorNear(vertex(first), [1, 2, 0]);
  vectorNear(vertex(second), [5, 1.5, 0]);
  const castRay = new Raycaster(new Vector3(0.95, 1.2, 1), new Vector3(0, 0, -1));
  assert.equal(castRay.intersectObject(first)[0]?.object, first);
  world.render(2 / 24, true);
  assert.equal(world.driver.seconds, 4 / 24);
  vectorNear(vertex(first), [2 + Math.SQRT1_2, 1 + Math.SQRT1_2, 0]);
  vectorNear(vertex(second), [5, 1, 0]);
  world.render(100, false);
  vectorNear(vertex(first), [2 + Math.SQRT1_2, 1 + Math.SQRT1_2, 0]);
  seek(2 / 24);
  vectorNear(vertex(first), [1, 2, 0]);
  assert.equal(castRay.intersectObject(first)[0]?.object, first);
  seek(30);
  vectorNear(vertex(first), [6, 1, 0]);
  assert.equal(castRay.intersectObject(first).length, 0);
  assert.deepEqual(world.motion.snapshot().filter(({ actor }) => actor).map(({ actor, node }) => [actor, node]), [
    ['actor.01', 'shin.L'], ['actor.02', 'shin.L'],
  ]);
  assert.throws(() => new MotionPlayer(world.model, motion, new Set([first.skeleton.bones[0]])), /встроенным клипом/);
});

test('Нерегулярные кадры проверяются на размер и строгий порядок', () => {
  const a = track('body', { count: 2, offset: 0, timesOffset: 14 });
  assert.throws(() => readMotion({ ...header, tracks: [a] }, floats(...pose(), ...pose(1), 1)), /timesOffset/);
  assert.throws(() => readMotion({ ...header, tracks: [a] }, floats(...pose(), ...pose(1), 1, 1)), /строго возрастать/);
  assert.throws(() => readMotion({ ...header, tracks: [a] }, floats(...pose(), ...pose(1), 2, 3)), /опорный кадр/);
});
