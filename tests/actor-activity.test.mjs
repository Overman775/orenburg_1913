import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D } from 'three';
import { bindActivities, advanceActivity, needsPose } from '../src/actor-activity.js';
import { processionClocks } from '../src/procession.js';
import { sampleRide } from '../src/ride.js';
import { castPoses } from './character-pose.mjs';

test('19 ролей подчиняются времени прогулки при перемотке, остановке и стыке',async()=>{
  const {walk}=await castPoses();
  const entries=walk.procession, timers=processionClocks(entries), ride={};
  const roles=new Map(timers.actors.map(id=>[id,{id,talk:entries[id].talk,period:entries[id].period,clock:{}}]));
  for(const id of ['Cast_Visitor','Cast_Driver'])roles.set(id,{id,clock:ride});
  bindActivities(roles,entries,ride);
  function at(time){
    for(const id of timers.actors)timers.sample(time,id,roles.get(id).clock);
    sampleRide(time,ride);
    const result={};
    for(const actor of roles.values()){
      advanceActivity(actor,true);
      result[actor.id.slice(5)]=actor.activity.value;
      assert.equal(advanceActivity(actor,true),false);
    }
    return result;
  }
  const seen=new Map([...roles.values()].map(actor=>[actor.id.slice(5),new Set()]));
  for(let i=0;i<204*4;i++)for(const [id,v] of Object.entries(at(i*.25)))seen.get(id).add(v);
  assert.equal(seen.size,19);
  for(const [name,set] of seen)assert.ok(set.size>=2,name);
  for(const name of ['Birch','Practice','Lilac','Sparrow']){
    for(const state of ['speaking','listening','walking'])assert.ok(seen.get(name).has(state),name+state);
  }
  assert.equal(at(64).Fawn,'greeting');
  assert.equal(at(64).Courier,'greeting');
  assert.equal(at(26.6).Trade,'parcel');
  assert.equal(at(68).Reader,'reading');
  assert.equal(at(168).Letter,'reading');
  assert.equal(at(196.5).Tobacco,'hailing');
  assert.ok(seen.get('Driver').has('driving')&&seen.get('Visitor').has('riding'));
  assert.ok(seen.get('Senior').has('bowing'));
  assert.deepEqual(at(0),at(204));
  assert.deepEqual(at(68),at(68-204));
  for(const actor of roles.values()){
    advanceActivity(actor,false);
    assert.equal(actor.activity.value,'still');
  }
});

test('Далёкая поза обновляется реже, приближение, новая реплика и перемотка сразу дают свежий кадр',()=>{
  const actor={id:'Cast_Reader',clock:{pass:0,frame:50},seed:.3,path:new Object3D()};
  bindActivities(new Map([[actor.id,actor]]));
  const eye={x:0,y:1,z:105};
  const sample=(time,continuous=true,changed=false)=>needsPose(actor,time,1000,eye,continuous,changed);
  let count=0;
  for(let f=0;f<60;f++)count+=Number(sample(f/60));
  assert.equal(count,9);
  assert.ok(sample(.99,true,true));
  assert.ok(sample(.991,false));
  eye.z=1;
  assert.ok(sample(1));
  assert.ok(sample(1.001));
  assert.equal(actor.poseHz,0);
});
