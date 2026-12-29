// Survey revision 104. H07 ends well beyond the former street line.
// Shift *one* entire branch, not the footprint of the textile shop.
import {fromLocal} from './coordinates.js';
export const eastShift=3.32;

export function surveyPlan(plan){
  for(const [id,shape] of Object.entries(plan.boards)){
    if(id.startsWith('Cross_1_1_0_bridge_'))shape[5]+=eastShift;
  }
}
export function surveyBound(box){
  if(box.id==='walkE1'||box.id==='drainE1')return {...box,s1:box.s1+eastShift};
  if(box.id==='cross11')return {...box,s0:box.s0+eastShift};
  if(/^GUARDCross_1_1_0/.test(box.id)||box.id==='cross_edge111'||box.id==='cross_drain111')
    return {...box,s0:box.s0+eastShift,s1:box.s1+eastShift};
  return box;
}

export function refitOutfalls(objects,step){
  if(step!==eastShift)throw Error('Расходятся отметки поперечной улицы');
  const delta=fromLocal(step,0,0);
  const margins=new Map();
  let shifts=0,straight=0,oldLeaves=0;
  for(const [key,owner] of objects){
    if(key.startsWith('Channel_grit_')){
      // The folded leaves are part of the lower bank now. Keep the
      // gravel in this older mesh, removing only the paper-thin reeds.
      const leaves=owner.children.filter(n=>n.isMesh&&/^B01\.(Reed|Grass)$/.test(n.material.name));
      for(const leaf of leaves)leaf.removeFromParent();
      oldLeaves+=leaves.length;
      continue;
    }
    // The old outer row of projecting setts would pierce the rolled lip.
    // Rebed just this row in its foundation. Retain shared geometry and
    // the other row, on the boundary with the rutted earth road.
    if(key.startsWith('Margins_')){
      owner.traverse(node=>{
        if(!node.isMesh)return;
        const source=node.geometry;
        if(!margins.has(source)){
          const g=source.clone(),p=g.attributes.position;
          for(let i=0;i<p.count;i++)if(p.getX(i)>4)p.setY(i,p.getY(i)-.046);
          g.computeBoundingBox();
          g.computeBoundingSphere();
          margins.set(source,g);
        }
        node.geometry=margins.get(source);
      });
      continue;
    }
    if(/^Cross_1_1_0_(?:gully|bridge_|post_)/.test(key)){
      owner.position.add(delta);
      owner.updateMatrix();
      shifts++;
    }
    const gully=/^Cross_[01]_-?1_[01]_gully$/.test(key);
    const walk=key.startsWith('B01_Walk_');
    const curb=key.startsWith('Curb_blocks_');
    if(!(gully||walk||curb||key==='B01_Surface'||key==='Cross_1_1_cobbles'))continue;
    owner.traverse(node=>{
      if(!node.isMesh)return;
      const mat=node.material.name.slice(4);
      if(curb&&mat!=='CurbStain')return;
      if(gully&&mat!=='CurbStain'&&mat!=='Kerb')return;
      if(walk&&key!=='B01_Walk_E1'&&mat!=='Ashlar')return;
      if(key==='B01_Surface'&&mat!=='Dust')return;
      const g=node.geometry.clone(),{position:p,uv,normal}=g.attributes;
      let changed=false;
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),s=-p.getZ(i),z=p.getY(i);
        let height=z,move=false;
        if(curb&&(Math.abs(z+.05749)<.0002||Math.abs(z+.13596)<.0002))height=-.178;
        if(walk&&mat==='Ashlar'&&Math.abs(z-.004)<.0001)height=-.112;
        if(gully&&mat==='CurbStain'&&Math.abs(z+.112)<.0001)height=-.176;
        if(gully&&mat==='Kerb'&&Math.abs(z-.02)<.0001)height=-.12;
        if(key==='B01_Walk_E1'&&s>225)move=true;
        if(key==='B01_Surface'&&x>7.6&&Math.abs(s-226.343)<.001)move=true;
        if(key==='Cross_1_1_cobbles'&&s<230)move=true;
        if(move){
          p.setZ(i,-s-step);
          // Keep the UV scale of the long street blocks. The new top is
          // covered by stone bedding on the short sidewalk extension.
          if(normal.getY(i)>.75&&key!=='B01_Walk_E1'){
            uv.setY(i,uv.getY(i)-step/(mat==='StreetSettsFar'?1.51:3.5));
          }
          changed=true;
        }
        if(height!==z){p.setY(i,height);changed=true;}
      }
      if(changed){
        g.computeBoundingBox();
        g.computeBoundingSphere();
        g.userData.streetShape=true;
        node.geometry=g;
        straight++;
      }
    });
  }
  if(shifts!==28||straight<30)throw Error('Не совпала разбивка лотков '+shifts+' / '+straight);
  return {shifts,straight,margins:margins.size,oldLeaves};
}
