import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Bone, BufferAttribute, Group, InterleavedBuffer, InterleavedBufferAttribute, Matrix4,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Skeleton, SkinnedMesh, Sphere,
} from 'three';
import { equip108 } from '../src/equipage108.js';
import { GeometryLod } from '../src/geometry-lod.js';
import { prepareSkinIndices } from '../src/gpu/renderer.js';
import { World } from '../src/world.js';

test('WebGPU сохраняет один формат индексов костей у всех уровней детализации', () => {
  for (const Type of [Uint8Array, Uint16Array]) {
    const geometry = new PlaneGeometry();
    const mesh = new SkinnedMesh(geometry);
    const values = new Type([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, Type === Uint8Array ? 255 : 513]);
    const joints = new BufferAttribute(values, 4);
    geometry.setAttribute('skinIndex', joints);
    const lod = new GeometryLod();
    const index = new BufferAttribute(new Uint16Array([0, 2, 1]), 1);
    assert.ok(lod.add(mesh, {originalIndexCount: 6, vertexCount: 4, levels: [{index}]}, 'actor', true));
    prepareSkinIndices([mesh]);
    const array = joints.array;
    assert.ok(array instanceof Uint32Array);
    assert.deepEqual([...array], [...values]);
    assert.equal(lod.views.get(geometry)[0].geometry.getAttribute('skinIndex'), joints);
    assert.ok(index.array instanceof Uint16Array);
    prepareSkinIndices([mesh]);
    assert.equal(joints.array, array);
  }
});

test('Подготовка WebGPU пропускает упакованные и нормализованные атрибуты', () => {
  const mesh = new SkinnedMesh(new PlaneGeometry());
  prepareSkinIndices([mesh]);
  const bytes = new Uint8Array(16);
  for (const joints of [
    new BufferAttribute(bytes, 4, true),
    new InterleavedBufferAttribute(new InterleavedBuffer(bytes, 4), 4, 0),
  ]) {
    mesh.geometry.setAttribute('skinIndex', joints);
    prepareSkinIndices([mesh]);
    assert.equal(joints.array, bytes);
  }
});

test('Скрытый кадр готовит пуговицы и отделку экипажа, затем снова работает отсечение по расстоянию', () => {
  const anchor = new Group();
  const bone = new Bone();
  bone.name = 'axles';
  const car = new SkinnedMesh(new PlaneGeometry(), new MeshBasicMaterial({name: 'ACT.GiltRim'}));
  anchor.add(car);
  car.bind(new Skeleton([bone]));
  const part = new PlaneGeometry();
  part.setAttribute('color', new BufferAttribute(new Float32Array(12), 3));
  const track = {node: 'Cast_Equipage.Path', matrixAt: () => new Matrix4()};
  const equipage108 = equip108([car], {motion: {referenceFrame: 0}, worldBindings: [{node: anchor, track}]},
    {report: {}}, {children: [{geometry: part, material: new MeshBasicMaterial(), userData: {bone108: bone.name}}]});

  const button = new SkinnedMesh(new PlaneGeometry(), new MeshBasicMaterial({name: 'ACT.Button'}));
  button.layers.enable(20);
  const geometryLod = new GeometryLod();
  assert.ok(geometryLod.add(button, {originalIndexCount: 6, vertexCount: 4, levels: []}, 'actor', true));
  const camera = new PerspectiveCamera(55, 1, .1, 400);
  const frames = [];
  const world = {
    camera, geometryLod, equipage108, liveTier: 'ultra',
    lodActorBounds: new Map([['actor', {anchor, sphere: new Sphere(undefined, 1)}]]),
    driver: {report(_, error) { throw error; }},
    renderer: {render() { frames.push([button.layers.isEnabled(0), equipage108.trim.visible]); }},
  };
  camera.position.z = 100;
  World.prototype.render.call(world, 0, false, undefined, true);
  World.prototype.render.call(world, 0, false);
  assert.ok(button.layers.isEnabled(20));
  camera.position.z = 3;
  World.prototype.render.call(world, 0, false);
  assert.deepEqual(frames, [[true, true], [false, false], [true, true]]);
});
