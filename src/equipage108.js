import {BufferAttribute,BufferGeometry,DataUtils,Matrix4,Vector3} from 'three';

export async function readGear108(){
  const response=await fetch('./street108/gear.bin');
  if(!response.ok)throw new Error('Не найдена отделка экипажа');
  const raw=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const view=new DataView(raw),len=view.getUint32(4,true);
  if(view.getUint32(0)!==0x42313038||len>65536||len%2)throw new Error('Версия отделки экипажа');
  const report=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,8,len)));
  return {report,stream:new Uint16Array(raw,8+len)};
}

// Existing seams split the normal at every strip of the curved back and
// mudguards. Share only shallow variations, preserving sharp painted edges.
function polishNormals(geometry){
  const {normal:n,position:p}=geometry.attributes;
  const bins=new Map(),before=n.clone();
  const t=new Vector3(),v=new Vector3(),sum=new Vector3();
  for(let i=0;i<n.count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(c=>Math.round(c*20000)).join('/');
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(i);
  }
  for(const same of bins.values())if(same.length>1){
    for(const i of same){
      sum.setScalar(0);
      t.fromBufferAttribute(before,i);
      for(const j of same){
        v.fromBufferAttribute(before,j);
        if(t.dot(v)>.803)sum.add(v);
      }
      sum.normalize();
      n.setXYZ(i,sum.x,sum.y,sum.z);
    }
  }
  n.needsUpdate=true;
}

function paint(mesh,key,part,stream,maps){
  const {width,start,count,stock}=part;
  const g=mesh.geometry;
  if(count!==g.attributes.position.count||start+count*width>stream.length||width!==(stock?5:3))
    throw Error('Сетка экипажа изменилась · '+key);
  const m=mesh.material=mesh.material.clone();
  const colors=new Float32Array(count*3),uv=stock?new Float32Array(count*2):null;
  const tinted=key==='Panel'||key==='WeatherRail'||key==='Pad';
  const gain=stock&&tinted?[...stock[1]]:[1,1,1];
  // Keep the seat dye in the livery table, including the film's original tone.
  if(key==='Pad')for(let j=0;j<3;j++)gain[j]*=[9.8,27.21,43.5][j];
  for(let i=0,t=start;i<count;i++,t+=width){
    for(let j=0;j<3;j++)colors[3*i+j]=DataUtils.fromHalfFloat(stream[t+j])*gain[j];
    if(uv)for(let j=0;j<2;j++)uv[2*i+j]=DataUtils.fromHalfFloat(stream[t+3+j]);
  }
  m.vertexColors=true;
  g.setAttribute('color',new BufferAttribute(colors,3));
  if(stock){
    const [tile,factor,strength,rough]=stock;
    if(!tinted)m.color.setRGB(...factor);
    m.map=maps[tile+'-c'];
    m.normalMap=maps[tile+'-n']??null;
    m.roughnessMap=maps[tile+'-r']??null;
    m.roughness=m.roughnessMap?rough:Math.min(.68,rough*.73);
    m.normalScale.setScalar(strength);
    g.setAttribute('uv',new BufferAttribute(uv,2));
    g.deleteAttribute('tangent');
  }
  if(key==='Panel'||key==='PaintedSpring')polishNormals(g);
  if(key==='Bay'){
    m.normalScale.multiplyScalar(.86);
    m.roughness*=.91;
  }
  if(key==='MareIris')m.roughness=.125;
  if(key==='Muzzle')m.roughness=.54;
  if(key==='Horsehair')m.roughness=.531;
  if(key==='GiltRim')m.roughness=.346;
  if(key==='IronRim')m.roughness=.465;
  m.needsUpdate=true;
}

// One batched, skinned draw call for fastenings, lining, spoke collars and
// buckles. Every part belongs to the corresponding bone of the original team.
function attachTrim(template,motion,parts){
  const path=motion.worldBindings.find(b=>b.track.node==='Cast_Equipage.Path');
  const matrix=path.track.matrixAt(motion.motion.referenceFrame,new Matrix4());
  matrix.premultiply(template.bindMatrix.clone().invert());
  const bone=new Map(template.skeleton.bones.map((b,i)=>[b.userData.name??b.name,i]));
  const vertices=parts.children.reduce((total,o)=>total+o.geometry.attributes.position.count,0);
  const p=new Float32Array(vertices*3),normal=new Float32Array(vertices*3);
  const rgb=new Uint8Array(vertices*3),joints=new Uint16Array(vertices*4),w=new Float32Array(vertices*4);
  const indices=[];
  let begin=0;
  for(const o of parts.children){
    const at=bone.get(o.userData.bone108);
    if(at==null)throw new Error('Не найдена кость экипажа '+o.userData.bone108);
    const g=o.geometry;
    g.applyMatrix4(matrix);
    const a=g.attributes;
    p.set(a.position.array,3*begin);
    normal.set(a.normal.array,3*begin);
    for(let i=0;i<a.position.count;i++){
      const t=i+begin;
      for(let j=0;j<3;j++)rgb[t*3+j]=Math.round(a.color.getComponent(i,j)*255);
      joints[t*4]=at;
      w[t*4]=1;
    }
    for(const id of g.index.array)indices.push(begin+id);
    begin+=a.position.count;
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(p,3));
  g.setAttribute('normal',new BufferAttribute(normal,3));
  g.setAttribute('color',new BufferAttribute(rgb,3,true));
  g.setAttribute('skinIndex',new BufferAttribute(joints,4));
  g.setAttribute('skinWeight',new BufferAttribute(w,4));
  g.setIndex(indices);
  const mesh=template.clone(false);
  mesh.name='Trim108';
  mesh.material=parts.children[0].material;
  mesh.geometry=g;
  mesh.castShadow=false;
  mesh.receiveShadow=true;
  template.parent.add(mesh);
  return mesh;
}

export function equip108(meshes,motion,gear,parts,maps){
  const list=meshes.filter(m=>m.skeleton.bones.some(b=>(b.userData.name??b.name)==='axles'));
  const stat={base:0,painted:0,details:0};
  for(const mesh of list){
    const key=mesh.material.name.slice(4);
    stat.base+=mesh.geometry.index.count/3;
    if(!Object.hasOwn(gear.report,key))continue;
    paint(mesh,key,gear.report[key],gear.stream,maps);
    stat.painted++;
  }
  if(!list.length||stat.painted!==Object.keys(gear.report).length)throw Error('Отделка не совпала с экипажем');
  const trim=attachTrim(list.find(m=>m.material.name==='ACT.GiltRim'),motion,parts);
  meshes.push(trim);
  stat.details=trim.geometry.index.count/3;
  const path=motion.worldBindings.find(b=>b.track.node==='Cast_Equipage.Path').node;
  const p=new Vector3();
  Object.defineProperty(stat,'drawn',{enumerable:true,get:()=>list[0].visible?
    list.reduce((n,m)=>n+m.geometry.index.count/3,trim.visible?stat.details:0):0});
  return {stat,trim,update(camera,warmCast=false){
    p.setFromMatrixPosition(path.matrixWorld);
    trim.visible=list[0].visible&&(warmCast||p.distanceToSquared(camera.position)<19*19);
  }};
}

export function horseLod108(entry){
  // Reuse the existing verified index streams. The old global distances of
  // 28/55 metres ignored the very small errors of the continuous coat.
  if(entry.node!=='Cast_Equipage')return entry;
  const distances={
    'ACT.Bay':[.71,5.5],'ACT.Stocking':[3.5,11.5],'ACT.Horsehair':[8,32],
    'ACT.Plume':[6,24],'ACT.GiltRim':[5,29],'ACT.WeatherRail':[4,19],
    'ACT.Panel':[10,35],'ACT.PaintedSpring':[9,35],'ACT.IronRim':[10,36],'ACT.RussetRein':[9,38],
  }[entry.material];
  return distances?{...entry,levels:entry.levels.map((level,i)=>({...level,minDistance:distances[i]}))}:entry;
}
