import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveScale, displayScale, levels } from '../src/quality.js';
import { devicePlan, chooseTier, rememberGraphics, storeCalibration, forgetCalibration, frameGate } from '../src/calibration.js';

const profile={streetBatches:true,model:'street',cast:'cast',skinBounds:'bounds',geometryLod:{},
  compact:{model:'lite street',cast:'lite cast'}};
const machine={memory:8,cores:12,width:1536,height:864,mobile:false,dpr:1};
const gpu={id:'webgpu',maximumTexture:16384};
function plan(query='',env={},storage,driver=gpu){
  return devicePlan(profile,new URLSearchParams(query),driver,{...machine,...env},storage);
}
test('Авто учитывает память и сенсорный экран до загрузки и оставляет выбор пользователю',()=>{
  const tiny=plan('',{memory:2,mobile:true});
  assert.equal(tiny.tier,'minimal');
  assert.equal(tiny.target,30);
  assert.equal(tiny.ceiling,'low');
  assert.equal(tiny.profile.cast,'lite cast');
  assert.equal(tiny.profile.useGeometryLod,true);
  const tablet=plan('',{mobile:true});
  assert.equal(tablet.tier,'low');
  assert.equal(tablet.ceiling,'balanced');
  assert.equal(plan('fps=60',{mobile:true}).target,60);
  assert.equal(plan('battery=1&fps=60').target,30);
  assert.equal(plan('quality=ultra',{memory:2}).profile.cast,'cast');
  for(const tier of levels)assert.equal(plan('quality='+tier).canTest,false);
  assert.ok(displayScale('minimal',1920,1080,1)<=.5);
  assert.equal(plan().canTest,true);
  assert.equal(plan('clean=1').canTest,false);
  assert.equal(plan('benchmark=1&clean=1').canTest,true);
});
test('Смена экрана, API, срока хранения или явный повтор требуют нового замера',()=>{
  const entries=new Map();
  const storage={getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
  const a=plan('',{},storage);
  a.calibration={cost:6,at:Date.now()};
  a.tier='ultra';
  storeCalibration(a,storage);
  const b=plan('',{},storage);
  assert.equal(b.tier,'ultra');
  assert.equal(b.canTest,false);
  assert.equal(b.calibration.cached,true);
  assert.equal(plan('',{width:3840,height:2160},storage).canTest,true);
  assert.equal(plan('',{width:864,height:1536},storage).canTest,false);
  assert.equal(plan('',{},storage,{...gpu,id:'webgl2'}).canTest,true);
  assert.equal(plan('benchmark=1',{},storage).canTest,true);
  forgetCalibration(a,storage);
  assert.equal(plan('',{},storage).canTest,true);
  a.calibration.at-=15*86400000;
  storeCalibration(a,storage);
  assert.equal(plan('',{},storage).canTest,true);
  rememberGraphics(storage,'balanced','30',false);
  assert.equal(plan('',{},storage).mode,'balanced');
  assert.equal(plan('',{},storage).target,30);
  assert.equal(plan('quality=auto&fps=60',{},storage).target,60);
  assert.equal(plan('',{},{getItem(){throw Error();}}).mode,'auto');
});
test('Запас времени кадра влияет на выбранный уровень, лимит устройства соблюдается',()=>{
  assert.equal(chooseTier(6,'high','ultra',60),'ultra');
  assert.equal(chooseTier(25,'high','ultra',60),'low');
  assert.equal(chooseTier(25,'balanced','balanced',30),'balanced');
  assert.equal(chooseTier(4,'minimal','low',30),'low');
  assert.equal(chooseTier(100,'low','balanced',30),'minimal');
});
test('На 60, 90, 120 и 144 Гц ритм не накапливает ошибку и не снижает качество на стабильных 30 кадрах/с',()=>{
  for (const goal of [30,60])for(const display of [60,90,120,144]){
    const gate=frameGate(goal), auto=new AdaptiveScale(goal,'low','low');
    let last=0,total=0;
    for(let i=0;i<display*30;i++){
      const now=i*1000/display;
      if(!gate.accept(now))continue;
      auto.observe(now,now-last);
      last=now;
      total++;
    }
    assert.ok(Math.abs(total-30*goal)<=1,display+' Hz');
    assert.equal(auto.tier,'low');
    assert.equal(auto.scale,1);
    gate.reset();assert.ok(gate.accept(1));
  }
});
test('Длительная перегрузка снижает эффекты, восстановление медленнее и ограничено',()=>{
  const auto=new AdaptiveScale(30,'balanced','balanced');
  let now=0;
  for(let i=0;i<105;i++)auto.observe(now+=70,70);
  assert.equal(auto.tier,'low');
  auto.reset(now);
  for(let i=0;i<415;i++)auto.observe(now+=33.33,33.33);
  assert.equal(auto.tier,'low');
  for(let i=0;i<3550;i++)auto.observe(now+=33.33,33.33);
  assert.equal(auto.tier,'balanced');
  assert.equal(auto.scale,1);
});
