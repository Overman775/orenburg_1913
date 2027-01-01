import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Object3D,PerspectiveCamera,Vector2,Vector3} from 'three';
import {offsets,OpticsState,readLook} from '../src/optics-state.js';
import {gpuNotice,hardwareAvailable,startGpu} from '../src/renderer-policy.js';

const mock=()=>{
  const camera=new PerspectiveCamera(59,16/9,.092,560);
  const size=new Vector2(1920,1080);
  const state=new OpticsState({mode:'art'});
  const path=new Object3D();
  const actors=new Map([['first',{path,id:'first',clock:{motionIndex:0}}]]);
  const world={animationTime:105,living:true,streetLife:{actors}};
  function draw(dt=0){
    world.animationTime+=dt;
    const original=camera.projectionMatrix.clone();
    const inverse=camera.projectionMatrixInverse.clone();
    if(!state.begin(world,camera,size))return;
    assert.ok(!camera.projectionMatrix.equals(original));
    state.restore(camera);
    assert.ok(camera.projectionMatrix.equals(original));
    assert.ok(camera.projectionMatrixInverse.equals(inverse));
    state.motion();
    state.end();
  }
  return {camera,size,state,path,world,draw};
};
test('Восемь центрированных смещений, матрицы камеры восстанавливаются точно',()=>{
  assert.equal(offsets.length,8);
  assert.equal(new Set(offsets.map(v=>v.x+','+v.y)).size,8);
  assert.ok(offsets.reduce((s,v)=>s.add(v),new Vector2()).length()<1e-12);
  const {state,draw}=mock();
  for(let i=0;i<8;i++)draw();
  assert.equal(state.metrics().samples,8);
  assert.equal(state.needsRender,false);
  assert.equal(state.resets,1);
});
test('Прыжок камеры, размер, время назад, монтаж и смена режима сбрасывают историю',()=>{
  const {camera,size,state,world,draw}=mock();
  draw();draw(.015);
  camera.position.x+=22;
  draw();assert.equal(state.restart,'jump');
  size.x=883;draw();assert.equal(state.restart,'resolution');
  draw(-.016);assert.equal(state.restart,'time');
  world.living=false;
  draw();assert.equal(state.restart,'mode');
  draw();state.reset('cut');draw();assert.equal(state.restart,'cut');
  assert.equal(state.age,1);
  state.set('normal',50);draw();assert.equal(state.age,0);
  state.set('art',55);draw();assert.equal(state.restart,'look');
  state.set('art',0);draw();assert.equal(state.active,false);
});
test('Мировая точка на повернувшемся экипаже попадает в предыдущий кадр',()=>{
  const {state,path,draw}=mock();
  path.position.set(57,0,-102);
  path.updateMatrixWorld();draw();
  const local=new Vector3(.1,1.67,-.6);
  const before=local.clone().applyMatrix4(path.matrixWorld);
  path.position.z+=.035;
  path.rotation.y+=.115;
  path.updateMatrixWorld();draw(.016);
  const delta=new Matrix4().fromArray(state.movements);
  assert.ok(before.distanceTo(local.applyMatrix4(path.matrixWorld).applyMatrix4(delta))<.00001);
});
test('Размытие выключено при ходьбе, в покое, при резкой смене плана',()=>{
  const {camera,state,draw}=mock();
  draw();
  camera.position.z-=.037; camera.rotation.y+=.002;draw(.016);
  assert.equal(state.turn,0);
  camera.rotation.y+=.064; draw(.016);
  assert.ok(state.turn>.99);
  draw(.016);assert.equal(state.turn,0);
  camera.rotation.y+=1.20;draw(.016);assert.equal(state.turn,0);
});
test('Лёгкий профиль сохраняет тонировку без истории и отражений',()=>{
  const state=new OpticsState({mode:'art',tier:'low'}).metrics();
  for(const k of ['taa','ssr','rays','bloom','blur'])assert.equal(state[k],false);
  assert.equal(state.grade,true);
  const mid=new OpticsState({mode:'art',tier:'balanced'}).metrics();
  assert.ok(mid.taa&&mid.rays&&!mid.ssr);
});
test('Необязательные настройки и параметры ссылки',()=>{
  const stored={getItem(){return '{"strength":45,"mode":"normal"}';}};
  assert.deepEqual(readLook(new URLSearchParams(),stored),{strength:45,mode:'normal'});
  assert.deepEqual(readLook(new URLSearchParams('look=art&strength=222'),stored),{strength:100,mode:'art'});
  assert.deepEqual(readLook(new URLSearchParams('look=no&strength=abc'),{getItem(){throw Error()}}),{mode:'art',strength:72});
});
test('Принимаем аппаратный WebGPU, в том числе с закрытыми данными об устройстве',()=>{
  assert.ok(hardwareAvailable({info:{vendor:'nvidia',architecture:'ampere'}}));
  assert.ok(hardwareAvailable({info:{vendor:'',description:''}}));
  assert.ok(hardwareAvailable({}));
  for(const a of [null,{isFallbackAdapter:true},{info:{isFallbackAdapter:true}},
    {info:{description:'SwiftShader'}},{info:{vendor:'Microsoft WARP'}}])assert.equal(hardwareAvailable(a),false);
  assert.match(gpuNotice('unavailable')[1],/WebGPU.*WebGL 2/);
  assert.match(gpuNotice('lost')[0],/видеокарт/);
  assert.match(gpuNotice('render','webgl2')[0],/WebGL 2/);
});
test('Если видеодрайвер не ответил, заставка прекращает ожидание',async()=>{
  assert.equal(await startGpu(()=>Promise.resolve(17),100),17);
  await assert.rejects(startGpu(()=>new Promise(()=>{}),10),/timed out/);
  await assert.rejects(startGpu(()=>Promise.reject(new Error('adapter'))),/adapter/);
});
