// Reconstruct one exported hierarchy without allocating textures or GPU resources.
// Exercise the same joint transforms and bind offsets the viewer actually uses.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Matrix4,Object3D} from 'three';
import {readScene,readStream} from './scene.mjs';
import {unpackRide} from '../src/ride.js';

export function takes(people){
  const bin=people ? readStream('walk') : gunzipSync(readFileSync(new URL('../public/life/ride099.bin',import.meta.url)));
  return unpackRide(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength),people);
}

export async function castPoses(){
  const glb=await readScene('cast');
  const {nodes}=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  const walk=takes(true),ride=takes(false);
  function rig(id,motion=walk){
    const bones={};
    function build(index){
      const def=nodes[index],n=new Object3D();
      if(def.translation)n.position.fromArray(def.translation);
      if(def.rotation)n.quaternion.fromArray(def.rotation);
      if(def.scale)n.scale.fromArray(def.scale);
      for(const c of def.children??[])n.add(build(c));
      bones[def.name]=n;
      return n;
    }
    const path=build(nodes.findIndex(n=>n.extras?.stableId===id+'.Path'));
    path.updateMatrixWorld(true);
    const anchor=walk.anchors.get(id+'.Path');
    const relative=anchor.matrixAt(1,new Matrix4()).invert().multiply(path.matrixWorld);
    const world=motion.tracks.find(t=>t.node===id+'.Path');
    const local=motion.tracks.filter(t=>t.actor===id&&t.local);
    path.matrixAutoUpdate=false;
    function pose(frame){
      for(const t of local)t.applyLocal(frame,bones[t.node]);
      world.matrixAt(frame,path.matrix).multiply(relative);
      path.updateMatrixWorld(true);
    }
    return {bones,path,pose};
  }
  return {walk,ride,rig};
}
