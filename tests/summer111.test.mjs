import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {localCoordinates,fromLocal} from '../src/coordinates.js';
import {lanterns111,swift111,swiftCount,moth111} from '../src/flight111.js';
import {cityMix111,crossed111,streetPan111} from '../src/city111.js';
import {statSync,readFileSync} from 'node:fs';
import cues from '../src/city-cues111.json' with {type:'json'};

test('111 · crossing wires, formation clearance and lamp glass across a complete ride',()=>{
  let wire=100,min=100,birds=100,shade=100,pair=100;
  for(let f=0;f<=204*24;f++){
    const t=f/24,centres=[];
    for(let i=0;i<swiftCount;i++){
      const {matrix,center,up,down,speed}=swift111(i,t);
      assert.ok(matrix.determinant()>.79&&up+down<=1&&speed>5&&speed<19);
      for(const prev of centres)birds=Math.min(birds,center.distanceTo(prev));
      centres.push(center);
      if(Math.abs(localCoordinates(center.x,-center.z).t)>5.9)wire=Math.min(wire,center.y);
      min=Math.min(min,center.y);
    }
    for(const [i,lamp]of lanterns111.entries()){
      const {center,matrix}=moth111(i,0,t);
      assert.ok(matrix.determinant()>.24);
      shade=Math.min(shade,center.distanceTo(lamp));
      if(i<5||i===6)pair=Math.min(pair,center.distanceTo(moth111(i,1,t).center));
    }
  }
  assert.ok(wire>10.43&&min>6.6&&birds>.6&&shade>.275&&pair>.09,
    JSON.stringify({wire,min,birds,shade,pair}));
  console.log({wire,min,birds,shade,pair});
});
test('111 · four hours, grove, market, left and right of a listener',()=>{
  const near=cityMix111(22,-10.9,0,'day'),far=cityMix111(22,11.4,0,'day');
  const park=cityMix111(-12,-15,0,'morning'),night=cityMix111(-12,-15,0,'night');
  assert.ok(near.rows>1.94*far.rows&&park.garden>near.garden*2.5);
  assert.equal(near.cricket,0);assert.equal(night.bronze+night.rows+night.door+night.garden,0);
  assert.ok(night.cricket>.25&&night.air<park.air);
  const cam=new PerspectiveCamera();
  cam.position.copy(fromLocal(22,0,1.6));
  cam.lookAt(fromLocal(37,0,1.6));cam.updateMatrixWorld();
  assert.ok(streetPan111(22,0,near.shop,cam)<-.95);
  cam.lookAt(fromLocal(15,0,1.6));cam.updateMatrixWorld();
  assert.ok(streetPan111(22,0,near.shop,cam)>.95);
});
test('111 · sounds happen once, no replay on cuts, pauses or hidden intervals',()=>{
  for(const kind of ['bronze','door']){
    const t=kind==='door'?5.4:14.7;
    for(const offset of [0,264]){
      const mark=offset+t;
      assert.ok(crossed111(kind,mark-.1,mark+.1));
      for(const a of [null,mark+.1,mark+.14,mark-.85])assert.equal(crossed111(kind,a,mark+.1),false);
    }
  }
});
test('111 · the user receives one small ambience pack and two editable glTF models',()=>{
  assert.ok(statSync('public/sounds/city111.mp3').size<950000);
  assert.ok(readFileSync('public/air111/wings.bin').length<30000);
  const parts=Object.values(cues.clips);
  assert.equal(parts.length,5);
  for(const [[a,b],[c]] of parts.slice(0,-1).map((p,i)=>[p,parts[i+1]]))assert.ok(a+b+.43<c);
  assert.ok(parts.at(-1)[0]+parts.at(-1)[1]+.3<cues.duration);
});
