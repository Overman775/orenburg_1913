// Offline staging tool only. Recast and the WASM binary never reach the
// viewer. Use the same street, porches, ramps and obstacle boxes as the walk.
import { readFileSync, writeFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { init, NavMeshQuery } from 'recast-navigation';
import { generateSoloNavMesh } from 'recast-navigation/generators';
import { takes } from '../tests/character-pose.mjs';
import { readGround, landscapeBounds } from '../src/ground.js';
import { repairedBounds } from '../src/street-repairs.js';
import { bounds109 } from '../src/architecture109.js';
import { localCoordinates } from '../src/coordinates.js';
import { rectangleColliders } from '../src/colliders.js';

const file=name=>readFileSync(new URL('../public/'+name,import.meta.url));
const meta=JSON.parse(file('scene/street.json'));
const bytes=file('ground/summer104.bin');
const {plan}=readGround(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const boxes=bounds109(landscapeBounds(repairedBounds(meta.bounds),plan),plan);
if(process.env.B01_BOUNDS)writeFileSync(process.env.B01_BOUNDS,JSON.stringify(boxes)+'\n');
const ramps=new Set(boxes.filter(b=>b.ramp).map(b=>b.ramp));
const {graph}=rectangleColliders(boxes,meta.limits);

// Rotate into the survey frame to avoid a large empty volume on both sides
// of the block. This is a right-handed rotation around Three's vertical.
function streetPoint(v){
  const {s,t}=localCoordinates(v.x,-v.z);
  return {x:t,y:v.y,z:-s};
}
function collect(){
  const vertices=[],indices=[],v=new Vector3();
  graph.updateMatrixWorld(true);
  graph.traverse(m=>{
    if(!m.isMesh)return;
    const offset=vertices.length/3;
    const {index,attributes:{position}}=m.geometry;
    for(let i=0;i<position.count;i++){
      const {x,y,z}=streetPoint(v.fromBufferAttribute(position,i).applyMatrix4(m.matrixWorld));
      vertices.push(x,y,z);
    }
    for(let j=0;j<(index?.count??position.count);j++)indices.push(offset+(index?index.getX(j):j));
    m.geometry.dispose();
  });
  // The runtime samples a continuous top profile of each timber bridge.
  // Include that same crown in the mesh instead of rebuilding flat steps.
  for(const r of ramps){
    for(const [k,h] of r.heights.entries()){
      const u=r.length*k/(r.heights.length-1);
      const i=vertices.length/3;
      for(const v of [-r.half,r.half])vertices.push(r.t+u*r.dt+v*r.ds,h,-r.s-u*r.ds+v*r.dt);
      if(k)indices.push(i-2,i-1,i, i-1,i+1,i);
    }
  }
  return {vertices:Float32Array.from(vertices),indices:Uint32Array.from(indices)};
}

const config={cs:.0625,ch:.025,walkableHeight:72,walkableRadius:4,walkableClimb:9,
  walkableSlopeAngle:48,maxEdgeLen:128,maxSimplificationError:.75,minRegionArea:3,mergeRegionArea:9};
const round=value=>Math.round(value*1000)/1000;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const output={config,decks:ramps.size,actors:{}};
const {vertices,indices}=collect();
await init();
const result=generateSoloNavMesh(vertices,indices,config);
if(!result.success)throw Error(result.error);
const nav=result.navMesh;
const query=new NavMeshQuery(nav);
const search={halfExtents:{x:.48,y:.38,z:.48}};
try{
  const motion=takes(true), transform=new Matrix4(),v=new Vector3();
  for(const [actor,cue] of Object.entries(motion.procession)){
    const route=motion.tracks.find(t=>t.node===actor+'.Path');
    const frames=Math.round(cue.period*motion.fps);
    const row={frames,missed:0,maxXZ:0,maxY:0,paths:0,disconnected:0};
    let previous,peak=0;
    for(let frame=1;frame<=frames;frame++){
      const p=streetPoint(v.setFromMatrixPosition(route.matrixAt(frame,transform)));
      const hit=query.findClosestPoint(p,search);
      if(!hit.success||!hit.polyRef){
        row.missed++;
        row.firstMiss??={frame,s:round(-p.z),t:round(p.x)};
        continue;
      }
      const d=dist(p,hit.point);
      if(d>peak){
        peak=d;
        row.maxXZ=round(peak);
        row.closestEdge={frame,s:round(-p.z),t:round(p.x)};
      }
      row.maxY=round(Math.max(row.maxY,Math.abs(hit.point.y-p.y)));
      if(previous && frame!==frames && dist(previous,hit.point)<1.75)continue;
      if(previous&&dist(previous,hit.point)>.05){
        const link=query.computePath(previous,hit.point,search);
        row.paths++;
        // Detour can return a partial path with a success status.
        if(!link.success||!link.path.length||dist(link.path.at(-1),hit.point)>.08){
          row.disconnected++;
          row.firstBreak??={frame,s:round(-p.z),t:round(p.x)};
        }
      }
      previous=hit.point;
    }
    output.actors[actor]=row;
    console.log(actor,row.frames,row.maxXZ,row.maxY,row.missed,row.disconnected);
  }
}finally{query.destroy();nav.destroy();}
const actors=Object.values(output.actors);
const total=field=>actors.reduce((s,r)=>s+r[field],0);
output.summary={actors:actors.length,frames:total('frames'),missed:total('missed'),paths:total('paths'),disconnected:total('disconnected'),
  maxXZ:Math.max(...actors.map(r=>r.maxXZ)),maxY:Math.max(...actors.map(r=>r.maxY))};
console.log(output.summary);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(output,null,2)+'\n');
// Fail if even one track wanders materially off the pedestrian surface.
const {frames,missed,disconnected,maxXZ,maxY}=output.summary;
if(actors.length!==17 || !frames || missed || disconnected || maxXZ>.08 || maxY>.26)process.exitCode=1;
