import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {exercise} from './steps109.mjs';
import {revision109} from '../src/architecture-rev.js';
import {unpackRide,streetPeriod} from '../src/ride.js';
import {processionClocks} from '../src/procession.js';
import {localCoordinates} from '../src/coordinates.js';

const read=path=>readFileSync(new URL(path,import.meta.url));

test('109 carries the edited shells and shared castings into the shipped GLB',()=>{
  const bytes=read('../public/front109/architecture.bin');
  const raw=gunzipSync(bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,16),revision109);
  assert.equal(raw.toString('ascii',0,4),'glTF');
  assert.equal(raw.readUInt32LE(8),raw.length);
  const {nodes,meshes}=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  // The v110 export adds separate door, interior, shop and sign meshes.
  // Count the original architecture independently of those additions.
  const core=nodes.filter(({extras:e})=>!e.revision110&&!/^(Iron110_|Apteka_Room$)/.test(e.stableId));
  assert.equal(core.length,272);
  assert.equal(new Set(core.map(n=>n.mesh)).size,78);
  assert.equal(new Set(nodes.map(n=>n.extras.stableId)).size,nodes.length);
  for(const {mesh,extras} of nodes)assert.ok(meshes[mesh]&&extras.stableId&&extras.site109&&extras.refs);
  const subset=re=>nodes.filter(n=>re.test(n.extras.stableId));
  const variety=selected=>new Set(selected.map(n=>n.mesh)).size;
  assert.equal(subset(/^Palata_Shaft_/).length,6);
  assert.equal(subset(/^Palata_Sail/).length,27);
  const masks=subset(/^Palata_(Masque|EndMask)/);
  assert.equal(masks.length,11);
  assert.equal(masks.filter(n=>n.extras.label.startsWith('Маскарон')).length,7);
  assert.equal(masks.filter(n=>n.extras.label.startsWith('Розетка')).length,4);
  assert.equal(variety(masks),2);
  const sash=nodes.filter(n=>n.extras.site109==='Ряды · Верхние окна');
  assert.equal(sash.length,99);
  assert.equal(variety(sash),4);
  const porches=subset(/^GD_S\d_Porch_/);
  assert.equal(porches.length,10);
  assert.equal(variety(porches),2);
  for(const kind of ['Консоли','Парные стойки']){
    const section=porches.filter(n=>n.extras.site109.endsWith(kind));
    assert.equal(section.length,5);
    assert.equal(variety(section),1);
  }
  assert.equal(nodes.filter(n=>n.extras.site109.startsWith('Храм · ')).length,10);
  for(const id of ['GD_Drum','GD_Cupola','GD_Belfry_Low','GD_Belfry_High','Central_Canopy','Theatre_End','Garden_fence1']){
    assert.equal(nodes.filter(n=>n.extras.stableId===id).length,1,id);
  }
});

let current;
function streets(){
  if(!current){
    const routes=exercise(survey=>{current=survey;});
    current.routes=routes;
  }
  return current;
}

test('109 traverses both sides of the garden post, porches, bridges and flights and stops at solids',()=>{
  const {routes}=streets();
  assert.equal(routes.length,50);
  assert.deepEqual(routes.filter(r=>!r.ok),[]);
});

test('109 keeps all 17 packed pedestrian paths clear of the current walls, plantings and each other for the full loop',t=>{
  const {bounds,beds}=streets();
  const obstacles=bounds.filter(b=>b.kind==='wall').map(({s0,s1,t0,t1})=>[s0,s1,t0,t1]);
  for(const [,a,b,c,d]of beds)obstacles.push([a,b,c,d]);
  const data=gunzipSync(read('../public/life/walk105.bin'));
  const r=unpackRide(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),true);
  const ps=processionClocks(r.procession);
  const actors=ps.actors.map(id=>({id,tr:r.tracks.find(t=>t.node===id+'.Path')}));
  assert.equal(actors.length,17);
  assert.equal(r.fps,24);
  let spacing=Infinity,clearance=Infinity;
  const state={};
  for(let i=0;i<=streetPeriod*r.fps;i++){
    const centers=[];
    for(const {id,tr} of actors){
      ps.sample(i/r.fps,id,state);
      const q=tr.poseAt(r.frameStart+r.fps*state.seconds).position;
      const {s,t}=localCoordinates(q.x,q.y);
      for(const [u,v] of centers)spacing=Math.min(spacing,(s-u)**2+(t-v)**2);
      centers.push([s,t]);
      for(const [s0,s1,t0,t1] of obstacles){
        clearance=Math.min(clearance,Math.max(0,s0-s,s-s1)**2+Math.max(0,t0-t,t-t1)**2);
      }
    }
  }
  t.diagnostic('minimum centers '+Math.sqrt(spacing).toFixed(4)+' m, minimum clearance '+Math.sqrt(clearance).toFixed(4)+' m');
  assert.ok(spacing>.75**2);
  assert.ok(clearance>.38**2);
});
