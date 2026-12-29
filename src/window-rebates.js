import {solids} from './street-repairs.js';

// Exterior depth is +Z in window-local glTF space (-Y in Blender).
// Rebate the three actual solids. A layer finishes on the face behind it,
// leaving exactly one visible inner cheek, including along a curved head.
// The outer lip and its baked front bevel retain their dimensions.
const near=(a,b)=>Math.abs(a-b)<.000075;

export function returnDepth(id,material,{l,r,b,t},lo,hi) {
  const thickness=hi-lo,wide=r-l>.85,tall=t-b>.72;
  if(tall&&wide){
    if(material==='Ivory'&&near(thickness,.105))return .064;
    if(material==='Ledge'||(id==='Palata_Ionic'&&material==='Buff')){
      if(near(thickness,.075))return .032;
      if(near(thickness,.083))return .009;
      if(id==='Palata_Ionic'&&near(lo,1.49)&&near(hi,1.603))return .032;
      if(near(thickness,.09)&&near(lo,-.051)&&!/^B01_H05_Shop/.test(id))return .051;
      if(id==='GD_Lower_Crypt'&&near(thickness,.166))return .079;
    }
  }
  return 0;
}
export function fitReveals(root,audit) {
  if(root.userData.rebates105)return root.userData.rebates105;
  const cache=new Map(),stats={openings:0,profiles:0,sills:0,unique:0};
  root.traverse(node=>{
    if(!node.isMesh||node.isSkinnedMesh)return;
    const part=node.material.name.slice(4);
    const id=node.parent?.userData.stableId||node.userData.stableId||'';
    const extra=(part==='Shadow'&&/^(B01_H05_(Shop|Entrance)_|Central_CornerShop)/.test(id))
      ||(part==='Buff'&&/^(Palata_Ionic|B01_H05_Shell|H07_Upper|GD_S\d_L\d+|Central_Side)$/.test(id))
      ||(part==='Civic'&&id==='Central_Body');
    if(!extra&&part!=='Ivory'&&part!=='Ledge')return;
    if(!/^(GD_|Central_|B01_H05_|Apteka_|Dukat_|Theatre_|Palata_|Timashev_|H0|Pair_)/.test(id))return;
    const geometry=node.geometry;
    const key=extra?id+'/'+geometry.uuid:geometry;
    let record=cache.get(key);
    if(!record){
      const p=geometry.attributes.position,changes=[];
      for(const box of solids(geometry)){
        const {indices,l,r,b,t}=box;
        let lo=Infinity,hi=-Infinity;
        for(const i of indices){lo=Math.min(lo,p.getZ(i));hi=Math.max(hi,p.getZ(i))}
        const dz=returnDepth(id,part,box,lo,hi);
        // The stone stool was embedded into the brickwork up to the exact
        // height of the reveal. Crown it 2 mm below the tin drip flashing.
        const dy=part==='Ledge'&&near(hi-lo,.4)&&near(t-b,.103)&&r-l>1?.003:0;
        const faces=[0,0,0,dy,dz,0]; // lower/upper for x, y and z
        if(part==='Shadow'&&near(hi,-.54)&&t-b>1&&near(r-l,.05)){
          // The interior lining starts after the counter or door jamb.
          faces[5]=-.112;
        }
        if(part==='Buff'){
          if(id==='B01_H05_Shell'&&r-l>15&&t>4.6){faces[0]=-.014;faces[1]=.014}
          if(id==='H07_Upper'&&near(lo,-1.06)){faces[0]=.017;faces[1]=-.017}
          if(id==='Central_Side'&&near(hi,0)&&near(lo,-.61)){faces[5]=-.014}
          if(id.startsWith('GD_S')&&near(t,4.547))faces[3]=-.193;
        }
        if(part==='Civic'&&id==='Central_Body'&&near(r,38.93)&&t>9&&b<1)faces[1]=-.027;
        if(faces.some(Boolean))changes.push({indices,dz,dy,faces,lo,hi,l,r,b,t});
      }
      const patched=changes.length?geometry.clone():geometry;
      if(changes.length){
        const attr=patched.attributes.position;
        for(const {indices,l,r,b,t,lo,hi,faces} of changes){
          const limits=[l,r,b,t,lo,hi];
          for(const i of indices)for(let side=0;side<6;side++){
            if(!faces[side])continue;
            const k=side>>1,coord=p.getComponent(i,k);
            if(Math.abs(coord-limits[side])<.0105)attr.setComponent(i,k,coord+faces[side]);
          }
        }
        patched.computeBoundingBox();
        patched.computeBoundingSphere();
        stats.unique++;
      }
      record={patched,changes};
      cache.set(key,record);
    }
    node.geometry=record.patched;
    for(const c of record.changes){
      if(c.dy)stats.sills++;
      if(c.dz)stats.profiles++;
      if(c.dz&&part==='Ivory')stats.openings++;
      audit?.(id,part,c);
    }
  });
  return root.userData.rebates105=stats;
}
