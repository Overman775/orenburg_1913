import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {castPoses} from './character-pose.mjs';
import {sampleDust111} from '../src/coach-dust111.js';
import {hoofContacts,hotelStop,rideEpoch,sampleRide} from '../src/ride.js';
import {localCoordinates} from '../src/coordinates.js';

test('Контакт каждого копыта в готовой модели совпадает с пылью, колёса стоят у гостиницы',async t=>{
  const {ride,rig}=await castPoses();
  const {pose,bones}=rig('Cast_Equipage',ride);
  const path=ride.tracks.find(t=>t.node==='Cast_Equipage.Path');
  const p=new Vector3(),after=new Vector3();
  let landings=0,rest=0,error=0,maximum=0,slip=0,hoofError=0;
  for(const {id,frame,s,t:y,sec} of hoofContacts){
    const when=rideEpoch+sec;
    const matches=sampleDust111(when+.0001).filter(c=>c.kind==='hoof'&&c.id===id&&c.age<.041);
    assert.equal(matches.length,1);
    if(when>hotelStop[0]&&when<hotelStop[1]){
      rest++;
      assert.ok(matches[0].weight<.14);
    }
    // Independent check using the exported hierarchy and packed motion.
    pose(frame+1);
    p.setFromMatrixPosition(bones[id].matrixWorld);
    const printed=localCoordinates(p.x,-p.z);
    hoofError=Math.max(hoofError,Math.abs(printed.s-s),Math.abs(printed.t-y));
    assert.ok(Math.abs(p.y-.081-matches[0].h)<.008);
    pose(frame+3);
    after.setFromMatrixPosition(bones[id].matrixWorld);
    slip=Math.max(slip,p.distanceTo(after));
    landings++;
  }
  assert.equal(rest,2);
  assert.ok(hoofError<.001 && slip<.002);
  for(let j=0;j<204*24;j++){
    const t=j/24,clouds=sampleDust111(t);
    maximum=Math.max(maximum,clouds.length);
    if(!sampleRide(t).opacity)assert.equal(clouds.length,0);
    for(const c of clouds){
      assert.ok(c.age>=0&&c.age<=1.651&&c.h>.017&&c.h<.045&&c.weight>=0&&c.weight<=1);
      if(c.kind!=='wheel')continue;
      assert.ok(sampleRide(t-c.age).moving);
      const q=path.poseAt(1+24*sampleRide(t-c.age).seconds).position;
      const {s,t:y}=localCoordinates(q.x,q.y);
      const front=c.id.startsWith('front');
      const ax=front?1.888:3.21,side=(front ? .659:.689)*(c.id.endsWith('L')?1:-1);
      error=Math.max(error,Math.abs(s+ax-c.s),Math.abs(y+side-c.t));
    }
  }
  assert.ok(error<.004&&maximum<53&&landings>700);
  t.diagnostic(JSON.stringify({landings,rest,maximum,error,hoofError,slip}));
  const shot=sampleDust111(36.2),shared=[];
  for(const t of [0,180,642,36.2])assert.equal(sampleDust111(t,shared),shared);
  assert.deepEqual(shot,shared);
});
