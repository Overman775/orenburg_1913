import assert from 'node:assert/strict';
import test from 'node:test';
import { ScenePlayback } from '../src/playback.js';

test('Часы сцены продолжаются без привязки к скорости зрителя и учитывают явный старт эпизода', () => {
  const clock = new ScenePlayback({
    stopStarts: { Church_N: 88 },
    cameraStarts: { Clock: 104 },
    routeStarts: { west: { forward: 0, reverse: 190 } },
  }, 231.625);
  assert.equal(clock.advance(0.25), 0.25);
  assert.equal(clock.cameraStarts.get('Clock'), 104);
  assert.equal(clock.stopStarts.get('Church_N'), 88);
  assert.equal(clock.routeTime('west', true), 190);
  assert.equal(clock.time, 0.25);
  clock.seek(clock.routeTime('west', true));
  assert.equal(clock.advance(0.5), 190.5);
  assert.equal(clock.advance(50), 231.625);
  assert.equal(clock.advance(1), 231.625);
});

test('Объявленный авторский стык сохраняет остаток времени, а неверный интервал отклоняется', () => {
  const clock = new ScenePlayback({ startSeconds: 8, loop: { start: 4, end: 10 } }, 10);
  assert.equal(clock.advance(3), 5);
  assert.equal(clock.advance(12.5), 5.5);
  clock.seek(10);
  assert.equal(clock.advance(0.25), 4.25);
  assert.throws(() => new ScenePlayback({ stopStarts: { Church_N: 88 } }, 30), /время эпизода/);
  assert.throws(() => new ScenePlayback({ loop: { start: 4, end: 3 } }, 5), /время эпизода/);
});
