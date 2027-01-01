import assert from 'node:assert/strict';
import test from 'node:test';
import { worldOptions, diffuseOptions } from '../src/scene-options.js';

const profile = Object.freeze({
  useGeometryLod:true, skinBounds:'skin.json', anisotropy:4, parallelAssets:true,
  streetBudget:112, blockShadowTier:'low', streetBatches:true, useFarSections:true,
});

test('Обычная ссылка сохраняет настройки профиля и игнорирует отладочные параметры', () => {
  const options = new URLSearchParams('streetMB=900&blockShadow=high&af=16&skinCull=0&parallel=0&chunks=0');
  const result = worldOptions('b01', profile, options, true);
  assert.equal(result.streetBudget, 112);
  assert.equal(result.blockShadowTier, 'low');
  assert.equal(result.anisotropy, 4);
  assert.ok(result.streetWind && result.skinCulling && result.geometryLod && result.parallel);
  assert.equal(result.mergeChunks, false);
});

test('В диагностике допускаются нулевые бюджеты и отключение отдельных эффектов', () => {
  const options = new URLSearchParams('qa=1&blockShadow=0&parallel=0&streetMB=0&finish=0&sky=2&near=.01');
  const result = worldOptions('b01', profile, options, true);
  assert.equal(result.streetBudget, 0);
  assert.equal(result.blockShadowTier, null);
  assert.equal(result.parallel, false);
  assert.equal(result.streetWind, false);
  assert.equal(result.cloudCover, 1);
  assert.equal(result.near, .02);
  assert.equal(result.splitShadows, true);
  assert.equal(result.geometryLod, false);
  options.set('exposureEV', '13');
  assert.throws(() => worldOptions('b01', profile, options, true), /EV/);
});

test('Атласы требуют списка файлов и неотрицательного масштаба', () => {
  const options = new URLSearchParams('diffuse=1&diffuseScale=0&diffuseFlip=1');
  assert.throws(() => diffuseOptions('b01', profile, options), /атласы/);
  const files = ['light.bin'];
  assert.deepEqual(diffuseOptions('b01', {diffuseFiles:files}, options), {files, scale:0, flipY:true});
  options.set('diffuseScale','-1');
  assert.throws(() => diffuseOptions('b01', profile, options), /масштаб/);
});
