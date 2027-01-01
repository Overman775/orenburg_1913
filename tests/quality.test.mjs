import test from 'node:test';
import assert from 'node:assert/strict';
import { selectQuality, AdaptiveScale, displayScale, summarizeFrames } from '../src/quality.js';

test('Облегчение отрисовки не меняет модель, роли и доступ к профилю полной улицы', () => {
  const original = Object.freeze({streetBatches:true, cast:'c',model:'s',geometryLod:{},skinBounds:'b',
    blockShadowTier:'high',occlusion:1.5,anisotropy:8});
  const lite = selectQuality(original,'low').profile;
  assert.equal(lite.useGeometryLod,true);
  assert.equal(lite.occlusion,0);
  assert.equal(lite.cast,original.cast);
  assert.equal(lite.model,original.model);
  assert.equal(selectQuality(original,'auto',{gl:true}).tier,'low');
  assert.equal(selectQuality(original,'high',{gl:true}).tier,'high');
  assert.equal(selectQuality(original,'invalid').mode,'auto');
  assert.equal(selectQuality(original,'high').profile.occlusion,1.5);
  assert.equal(selectQuality(original,'auto',{smallDevice:true}).tier,'balanced');
  assert.equal(selectQuality({...original,cast:null},'low').profile.useGeometryLod,false);
  assert.equal(selectQuality({model:'diagnostic'},'low').enabled,false);
});
test('При 1080p DPR 1 обычный профиль рисует каждый пиксель, при 4K можно явно выбрать полный размер', () => {
  assert.equal(displayScale('auto',1920,1080,1),1);
  assert.equal(displayScale('auto',3840,2160,1),2/3);
  assert.equal(displayScale('high',3840,2160,1),1);
  assert.equal(displayScale('balanced',3840,2160,1),.5);
  assert.equal(displayScale('low',1920,1080,1),.75);
  assert.equal(displayScale('auto',1920,1080,2),4/3);
});
test('Падение разрешения требует повторяемой нагрузки, восстановление медленнее, скрытая вкладка не считается', () => {
  const auto = new AdaptiveScale();
  let now=0, changes=0;
  const frame=(ms) => { now+=ms; if(auto.observe(now,ms)) changes++; };
  for(let i=0;i<150;i++)frame(i===100 ? 100 : 16.67);
  frame(2000);
  assert.equal(changes,0);
  for(let i=0;i<180;i++)frame(32);
  assert.equal(auto.scale,.875);
  assert.equal(changes,1);
  for(let i=0;i<500;i++)frame(16.67);
  assert.equal(changes,1);
  for(let i=0;i<720;i++)frame(16.67);
  assert.equal(auto.scale,1);
  assert.equal(changes,2);
  for(let i=0;i<2600;i++)frame(40);
  assert.equal(auto.scale,.625);
});
test('Панель считает FPS по времени и p95 по кадрам', () => {
  assert.deepEqual(summarizeFrames([10,30]),{fps:50,p95:30});
  assert.equal(summarizeFrames(Array(19).fill(10).concat(100)).p95,10);
  assert.equal(summarizeFrames([]),null);
});
