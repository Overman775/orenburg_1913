import { DynamicDrawUsage, Frustum, InstancedMesh, Matrix4 } from 'three';
import { SECTION_SELECTION_LAYER } from './split-shadows.js';

// The two long strips of paving use five repeating 6 m tiles. A tile near
// the walker and a copy of it three blocks away may use different indices.
// Keep their individual LOD decisions and collect just the visible copies.
const fixedSurface='B01.StreetSetts';
export function collectPaving(root,lod){
  const groups=new Map(), inverse=root.matrixWorld.clone().invert();
  for(const entry of lod.entries){
    const {mesh,original,actor,sphere}=entry;
    if(actor || !sphere || mesh.isInstancedMesh || !mesh.layers.isEnabled(0) ||
       !mesh.frustumCulled || mesh.castShadow || mesh.renderOrder || mesh.material.transparent ||
       mesh.material.name!==fixedSurface || !/^Setts_[EW]_\d+$/.test(mesh.name))continue;
    const transform=new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    if(transform.determinant()<=0)continue;
    const key=original.id+'/'+mesh.material.id+'/'+mesh.receiveShadow;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({mesh,sphere,transform});
  }
  const rows=[],batches=[];
  for(const group of groups.values()){
    if(group.length<3)continue;
    const first=group[0].mesh,levels=new Map();
    for(const {geometry} of [{geometry:first.geometry},...lod.views.get(first.geometry)]){
      const batch=new InstancedMesh(geometry,first.material,group.length);
      batch.name='Мостовая · '+(batches.length+1);
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      batch.frustumCulled=false;
      batch.raycast=()=>{};
      batch.receiveShadow=first.receiveShadow;
      batch.userData.layer='Street';
      batch.visible=false;
      batch.count=0;
      root.add(batch);
      const pool={batch,order:[],count:0,dirty:false};
      levels.set(geometry,pool);
      batches.push(pool);
    }
    for(const row of group){
      row.mesh.layers.disable(0);
      row.mesh.layers.enable(SECTION_SELECTION_LAYER);
      row.levels=levels;
      rows.push(row);
    }
  }
  const clip=new Matrix4(),frustum=new Frustum();
  const stats={tiles:rows.length,visible:0,draws:0};
  return {stats,update(camera){
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    stats.visible=stats.draws=0;
    for(const row of rows){
      if(!row.mesh.visible || !frustum.intersectsSphere(row.sphere))continue;
      const pool=row.levels.get(row.mesh.geometry),i=pool.count++;
      if(pool.order[i]!==row){
        pool.batch.setMatrixAt(i,row.transform);
        pool.order[i]=row;
        pool.dirty=true;
      }
      stats.visible++;
    }
    for(const p of batches){
      p.batch.visible=!!p.count;
      p.batch.count=p.count;
      if(p.count)stats.draws++;
      if(p.dirty)p.batch.instanceMatrix.needsUpdate=true;
      p.count=0;
      p.dirty=false;
    }
  }};
}
