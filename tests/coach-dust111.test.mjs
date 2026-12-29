import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {sampleDust111} from '../src/coach-dust111.js';
import {unpackRide,sampleRide} from '../src/ride.js';
import {localCoordinates} from '../src/coordinates.js';

test('111 · every impact matches the gait solver, wheels touch the actual coach track',()=>{
  const stances=JSON.parse(readFileSync('../data/cast/B01_v099/stances.json'));
  const bin=gunzipSync(readFileSync('public/life/ride099.bin'));
  const path=unpackRide(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength)).tracks.find(t=>t.node==='Cast_Equipage.Path');
  let landings=0,error=0,maximum=0;
  for(const [name,track] of Object.entries(stances))for(const [frame]of track.slice(1)){
    const matches=sampleDust111(183+frame/24+.0001).filter(c=>c.kind==='hoof'&&c.id===name&&c.age<.041);
    assert.equal(matches.length,1);landings++;
  }
  for(let j=0;j<204*24;j++){
    const t=j/24,clouds=sampleDust111(t);
    maximum=Math.max(maximum,clouds.length);
    if(!sampleRide(t).opacity)assert.equal(clouds.length,0);
    for(const c of clouds){
      assert.ok(c.age>=0&&c.age<=1.651&&c.h>.017&&c.h<.045&&c.weight>=0&&c.weight<=1);
      if(c.kind!=='wheel')continue;
      const q=path.poseAt(1+24*sampleRide(t-c.age).seconds).position;
      const {s,t:y}=localCoordinates(q.x,q.y);
      const front=c.id.startsWith('front');
      const ax=front?1.888:3.21,side=(front ? .659:.689)*(c.id.endsWith('L')?1:-1);
      error=Math.max(error,Math.abs(s+ax-c.s),Math.abs(y+side-c.t));
    }
  }
  assert.ok(error<.004&&maximum<53&&landings>700);
  console.log({landings,maximum,error});
  const shot=sampleDust111(36.2),shared=[];
  for(const t of [0,180,642,36.2])assert.equal(sampleDust111(t,shared),shared);
  assert.deepEqual(shot,shared);
});
