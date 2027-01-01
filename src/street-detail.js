import { Box3, BufferAttribute, BufferGeometry, Sphere } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// At authoring time the packer sees the same, already repaired and batched
// street as the viewer. A changed packing order or index buffer falls back to
// the unabridged surface. Materials, vertices, picks and UVs stay in place.
function key(geometry,start,end){
  const indices=geometry.index.array, position=geometry.attributes.position;
  let h=2166136261;
  for(let i=start;i<end;i++)h=Math.imul(h^indices[i],16777619);
  for(let i=start;i<end;i+=Math.ceil((end-start)/12)){
    const v=indices[i];
    h=Math.imul(h^Math.round(position.getX(v)*1000),16777619);
    h=Math.imul(h^Math.round(position.getY(v)*1000),16777619);
    h=Math.imul(h^Math.round(position.getZ(v)*1000),16777619);
  }
  return [position.count,end-start,h>>>0].join('-');
}

export function* streetParts(street,root){
  for(const stream of street.streams){
    const {mesh,cells}=stream;
    if(mesh.userData.streetDepthOverlay || !['Architecture','Display','Street','Distance','Props','Fittings'].includes(mesh.userData.layer))continue;
    const first=cells[0].start, end=cells.at(-1).end;
    if(end-first<1800)continue;
    const pieces=[];
    // Group adjacent 4 m street cells. Keep long faces in their own
    // conservative box, otherwise a roof could change under the viewer.
    for(const cell of cells){
      const group=Math.floor(cell.section/4);
      if(pieces.at(-1)?.group!==group)pieces.push({group,start:cell.start,end:cell.start,box:new Box3()});
      const piece=pieces.at(-1);
      piece.box.union(cell.box);
      piece.end=cell.end;
    }
    yield {stream,mesh,pieces,key:key(mesh.geometry,first,end)};
  }
  const separate=[];
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || !mesh.layers.isEnabled(0) ||
       !mesh.name.startsWith('109_') || mesh.material.transparent || !mesh.geometry.index ||
       mesh.geometry.index.count<1250 || mesh.geometry.groups.length || mesh.geometry.drawRange.start ||
       Number.isFinite(mesh.geometry.drawRange.count))return;
    const end=mesh.geometry.index.count;
    separate.push({mesh,pieces:[{start:0,end}],key:key(mesh.geometry,0,end)});
  });
  yield* separate;
}

export async function readStreetDetail(path){
  const response=await fetch(path);
  if(!response.ok)throw Error('Не удалось загрузить дальние фасады');
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const view=new DataView(bytes),size=view.getUint32(4,true);
  if(view.getUint32(0)!==0x42313136 || size>bytes.byteLength-8)throw Error('Неверная версия дальних фасадов');
  const manifest=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,8,size)));
  const result=new Map();
  await MeshoptDecoder.ready;
  for(const [id,parts] of Object.entries(manifest)){
    result.set(id,parts.map(entry=>{
      if(!entry)return null;
      const [count,start,length,error]=entry;
      if(!(count>0&&count<=2400000&&count%3===0&&length>0&&error>=0))throw Error('Неверный диапазон индексов');
      const indices=new Uint32Array(count);
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer),count,4,new Uint8Array(bytes,start+8+size,length));
      return {indices,error};
    }));
  }
  return result;
}

function alternate(full,array){
  const g=new BufferGeometry();
  for(const [key,a] of Object.entries(full.attributes))g.setAttribute(key,a);
  g.setIndex(new BufferAttribute(array,1));
  g.boundingBox=full.boundingBox;
  g.boundingSphere=full.boundingSphere;
  return g;
}

export function installStreetDetail(street,root,bank){
  const singles=[], sphere=new Sphere();
  const stats={segments:0,buildings:0,swaps:0,reduced:0,removed:0};
  for(const {mesh,stream,pieces,key} of streetParts(street,root)){
    const levels=bank.get(key),full=mesh.geometry;
    if(!levels||levels.length!==pieces.length)continue;
    if(levels.some(q=>q && q.indices.some(i=>i>=full.attributes.position.count)))continue;
    if(!stream){
      if(!levels[0])continue;
      const reduced=alternate(full,levels[0].indices);
      if(!full.boundingSphere)full.computeBoundingSphere();
      const bound=sphere.copy(full.boundingSphere).applyMatrix4(mesh.matrixWorld).clone();
      if(mesh.castShadow){
        // An individual facade may be outside the view when the user
        // switches hours. Do not bake a lower outline into the sun map.
        const caster=mesh.clone(false);
        caster.name=mesh.name+' · тень фасада';
        caster.layers.disableAll();
        caster.position.set(0,0,0);
        caster.quaternion.identity();
        caster.scale.setScalar(1);
        caster.updateMatrix();
        caster.raycast=()=>{};
        caster.receiveShadow=false;
        mesh.add(caster);
        mesh.castShadow=false;
      }
      const ray=mesh.raycast;
      mesh.raycast=function(raycaster,hits){
        const visible=this.geometry;
        this.geometry=full;
        try{ray.call(this,raycaster,hits);}finally{this.geometry=visible;}
      };
      singles.push({mesh,full,reduced,bound,error:levels[0].error*mesh.matrixWorld.getMaxScaleOnAxis()});
      stats.buildings++;
      continue;
    }
    const input=full.index.array;
    const index=new BufferAttribute(new input.constructor(pieces.at(-1).end-pieces[0].start),1);
    // Only the colour mesh gets a writable index. The separate static shadow
    // mesh keeps the complete original surface and never needs a recapture.
    full.setIndex(index);
    pieces.forEach((piece,i)=>{
      piece.original=input.subarray(piece.start,piece.end);
      piece.lod=levels[i];
      if(piece.lod)stats.segments++;
    });
    let initial=true;
    stream.range=(frustum,eye,threshold)=>{
      if(!frustum.intersectsBox(stream.bound))return 0;
      let changed=initial;
      initial=false;
      for(const piece of pieces){
        if(!piece.lod)continue;
        const far=piece.box.distanceToPoint(eye)>threshold(piece.lod.error,piece.far);
        if(far!==piece.far){changed=true;piece.far=far;}
      }
      let offset=0,first=-1,last=0;
      for(const piece of pieces){
        const slice=piece.far?piece.lod.indices:piece.original;
        if(changed)index.array.set(slice,offset);
        if(frustum.intersectsBox(piece.box)){
          if(first<0)first=offset;
          last=offset+slice.length;
        }
        offset+=slice.length;
      }
      if(changed){
        index.clearUpdateRanges();
        index.addUpdateRange(0,offset);
        index.needsUpdate=true;
        stats.swaps++;
      }
      if(first<0)return 0;
      full.setDrawRange(first,last-first);
      return last-first;
    };
  }
  const eye=root.position.clone(),inverse=root.matrixWorld.clone().invert();
  let minDistance=30,pixels=800;
  const threshold=(error,far)=>Math.max(minDistance,pixels*error)*(far?.86:1);
  return {stats,eye,threshold,update(camera,height,tier){
    eye.copy(camera.position).applyMatrix4(inverse);
    const factor=tier==='minimal'?1.85:tier==='low'?1.36:1.;
    minDistance=36/factor;
    pixels=height/(2*Math.tan(camera.getEffectiveFOV()*Math.PI/360)*factor);
    stats.reduced=stats.removed=0;
    for(const row of singles){
      const {mesh,bound,error,full,reduced}=row;
      const distance=camera.position.distanceTo(bound.center)-bound.radius;
      const far=distance>threshold(error,mesh.geometry===reduced);
      mesh.geometry=far?reduced:full;
      if(far){stats.reduced++;stats.removed+=(full.index.count-reduced.index.count)/3;}
    }
  }};
}
