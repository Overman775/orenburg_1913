import assert from 'node:assert/strict';
import test from 'node:test';
import { loadWorldAssets } from '../src/world-assets.js';

test('Повторяющиеся GLB загружаются один раз, в порядке улица, секции, персонажи', async () => {
  const calls = [], events = [], marks = [];
  const world = {
    profile: {
      model: 'street.glb', cast: 'cast.glb',
      sections: {first: {model:'street.glb'}, second: {model:'corner.glb'}},
    },
    loader: {
      async loadAsync(url, progress) {
        calls.push(url);
        progress({lengthComputable:true, loaded:1, total:1});
        return {scene:url};
      },
    },
  };
  const assets = await loadWorldAssets(world, {}, null, null, null,
    value => events.push(value), name => marks.push(name));
  assert.deepEqual(calls, ['street.glb', 'corner.glb', 'cast.glb']);
  assert.deepEqual(assets.models, calls);
  assert.deepEqual(assets.results.map(item => item.scene), calls);
  assert.deepEqual(events, [1/3, 2/3, 1]);
  assert.deepEqual(marks, ['models']);
  assert.equal(assets.ride108, false);
  assert.ok(!assets.teamLevels && !assets.ground && !assets.showcases);
});

test('Отсутствие моделей обнаруживается до загрузки оформления', async () => {
  await assert.rejects(loadWorldAssets({profile:{}}, {}), /GLB/);
});
