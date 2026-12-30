import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {encounterCues,nearTalk,wheelLoopEnd} from '../src/encounters.js';
import {hoofContacts,sampleRide,streetPeriod} from '../src/ride.js';
import {processionClocks} from '../src/procession.js';
import {takes} from './character-pose.mjs';

const {procession}=takes(true);
const clocks=processionClocks(procession);

function rehearsal(){
  const camera={position:new Vector3()};
  const team={clock:{},bones:{},visible:true};
  for(const {id} of hoofContacts)team.bones[id]={id};
  const life={active:true,actors:new Map([['Cast_Equipage',team]])};
  for(const id of clocks.actors){
    const {period,talk}=procession[id];
    life.actors.set(id,{clock:{},period,talk,visible:true,bones:{head:{id}}});
  }
  const output=[],clears=[];
  let now;
  const cues=encounterCues(life,camera,(kind,{id},start,len,rate,gain)=>{
    output.push({kind,id,start,len,rate,gain,now});
    if(kind==='talk')assert.equal(life.actors.get(id).clock.moving,false);
    else assert.ok(team.clock.opacity>0);
  },()=>clears.push(now));
  function play(time){
    now=time;
    sampleRide(time,team.clock);
    for(const id of clocks.actors)clocks.sample(time,id,life.actors.get(id).clock);
    cues.update(time);
  }
  return {output,clears,life,camera,play};
}

test('Реплики следуют за жестами обеих пар, удары копыт звучат по одному даже при низкой частоте кадров',()=>{
  const {output,play}=rehearsal();
  const spoken=new Map();
  for(let i=0;i<=streetPeriod*10;i++){
    play(i/10);
    play(i/10);
  }
  const hits=output.filter(c=>c.kind==='hoof');
  assert.equal(hits.length,hoofContacts.length);
  assert.ok(hits.every(h=>h.start>wheelLoopEnd&&h.start+h.len<=5.44));
  const turns=output.filter(c=>c.kind==='talk');
  for(const {id,now,len,start,rate} of turns){
    const {talk,offset,period}=procession[id];
    const when=(now-offset+period)%period;
    const entry=talk.find(([at])=>(when-at+period)%period<.101);
    assert.ok(entry&&len/rate<=entry[1],id);
    assert.ok(start>=0&&len>.5&&len+start<=14.609);
    const pair=/Birch|Practice/.test(id)?'theatre':'pharmacy';
    assert.ok((spoken.get(pair)??0)<now);
    spoken.set(pair,now+len/rate);
  }
  assert.equal(spoken.size,2);
  for(const [id,{talk,period}] of Object.entries(procession)){
    assert.equal(turns.filter(c=>c.id===id).length,(talk?.length??0)*streetPeriod/period,id);
  }
});

test('Событие на границе кадра не дублируется при 5, 24, 60 или 120 Гц',()=>{
  const expected=Object.values(procession).reduce((n,a)=>n+(a.talk?.length??0)*streetPeriod/a.period,0);
  for(const fps of [5,24,60,120]){
    const {output,play}=rehearsal();
    for(let i=0;i<=streetPeriod*fps;i++)play(i/fps);
    assert.equal(output.filter(c=>c.kind==='talk').length,expected,fps+' Hz');
  }
});

test('Тихий разговор слышен вблизи, перемотка, телепорт и пауза не накапливают реплики',()=>{
  assert.equal(nearTalk(0),1);
  assert.ok(nearTalk(2)>nearTalk(4)&&nearTalk(4)>nearTalk(8)&&nearTalk(8)>0);
  assert.equal(nearTalk(13),0);
  const {play,life,camera,clears,output}=rehearsal();
  play(9.74);play(9.84);
  assert.equal(output.at(-1).id,'Cast_Birch');
  const n=output.length;
  play(65);
  play(9.74);
  camera.position.x+=10;
  play(9.84);
  life.active=false;
  play(10);play(13.72);
  life.active=true;
  play(14.03);
  assert.equal(output.length,n);
  assert.equal(clears.length,4);
});
