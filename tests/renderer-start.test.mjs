import assert from 'node:assert/strict';
import test from 'node:test';
import { startRenderer } from '../src/renderer-start.js';

function setup() {
  const attempts = [], errors = [];
  const canvas = {}, replacement = {};
  const gpu = {id: 'webgpu', renderer: {dispose() { gpu.disposed = true; }}};
  const gl = {id: 'webgl2'};
  const options = {
    canvas, preferGpu: true,
    onAttempt: id => attempts.push(id),
    report: code => errors.push(code),
    replaceCanvas(original) {
      assert.equal(original, canvas);
      return replacement;
    },
    gpu: async () => gpu,
    gl: async target => {
      assert.equal(target, options.preferGpu ? replacement : canvas);
      return gl;
    },
  };
  return {options, attempts, errors, gpu, gl};
}

test('WebGPU запускается первым, без создания второго контекста', async () => {
  const {options, attempts, gpu, errors} = setup();
  let report;
  options.gpu = async (canvas, notify) => {
    assert.equal(canvas, options.canvas);
    report = notify;
    return gpu;
  };
  assert.equal(await startRenderer(options), gpu);
  report('lost');
  assert.deepEqual(errors, ['lost']);
  assert.deepEqual(attempts, ['webgpu']);
});

test('Прямой запуск WebGL сохраняет исходный холст', async () => {
  const {options, attempts, gl} = setup();
  options.preferGpu = false;
  assert.equal(await startRenderer(options), gl);
  assert.deepEqual(attempts, ['webgl2']);
});

test('При отказе WebGPU новый холст получает WebGL 2', async () => {
  const {options, attempts, gl} = setup();
  options.gpu = async () => { throw new Error('adapter'); };
  assert.equal(await startRenderer(options), gl);
  assert.deepEqual(attempts, ['webgpu', 'webgl2']);
});

test('При потере устройства во время запуска освобождается первый рендерер', async () => {
  const {options, errors, gl, gpu} = setup();
  options.gpu = async (_, report) => {
    report('lost');
    return gpu;
  };
  assert.equal(await startRenderer(options), gl);
  assert.equal(gpu.disposed, true);
  assert.deepEqual(errors, []);
});

test('Запоздалый ответ WebGPU не прерывает работающую прогулку WebGL 2', async () => {
  const {options, errors, gl, gpu} = setup();
  let complete;
  options.timeout = 5;
  options.gpu = (_, report) => new Promise(resolve => {
    complete = () => { report('lost'); resolve(gpu); };
  });
  assert.equal(await startRenderer(options), gl);
  complete();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(gpu.disposed, true);
  assert.deepEqual(errors, []);
});
