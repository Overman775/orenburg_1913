// A single survey in street metres is baked by scripts/pack_ground104.py.
// The matching editable Blender scene uses the same profiles and plant meshes.
// Do this before batching, while the paving still has its street-local frame.
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute,
  Mesh, MeshStandardMaterial, Uint16BufferAttribute, Vector3,
} from 'three';
import { fromLocal, localCoordinates } from './coordinates.js';
import { installFrontage, loadFrontage } from './frontage.js';
import { surveyPlan, surveyBound } from './drainage.js';

export function readGround(buffer){
  const file=new DataView(buffer);
  const start=8+file.getUint32(4,true);
  if(file.getUint32(0,false)!==0x42313032||start>=buffer.byteLength)throw Error('Не читаются данные мостовой');
  const plan=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,start-8)));
  if(plan.schema!==1||plan.alignment!==104||plan.rows!==1201||plan.cross.length<65||plan.beds.length!==5)throw Error('Неверный план улицы');
  const data=new DataView(buffer,start);
  let cursor=3*plan.rows*plan.cross.length;
  for(const patch of plan.patches)for(const [,offset,count,faces] of patch.groups){
    if(offset!==cursor||count>65535||faces>count/3)throw Error('Неверная сетка посадки');
    cursor+=9*count+Math.ceil(faces/8);
  }
  if(cursor!==data.byteLength)throw Error('Не все части улицы загрузились');
  surveyPlan(plan);
  return {plan,data};
}

export async function loadGround(file){
  const [res,frontage]=await Promise.all([
    fetch(file,{credentials:'same-origin'}),loadFrontage(),
  ]);
  if(!res.ok)throw Error('Не удалось загрузить профиль мостовой');
  return {...readGround(await res.arrayBuffer()),frontage};
}

function roadGeometry(part,{plan,data}) {
  const n=plan.cross.length;
  // A row shared with each adjacent patch gives identical edge normals.
  const points=new Float32Array(81*n*3),uv=new Float32Array(81*n*2);
  const color=new Uint8Array(81*n*3),indices=new Uint16Array(80*(n-1)*6);
  const normals=new Float32Array(points.length);
  const height=(row,i)=>data.getUint16(3*(n*row+i),true)*.0001;
  const normal=new Vector3();
  for(let j=0;j<=80;j++){
    const row=part*80+j;
    const s=-24+row*.25;
    const lo=Math.max(0,row-1),hi=Math.min(1200,row+1);
    for(let i=0;i<n;i++){
      const t=plan.cross[i],k=j*n+i,at=k*3;
      points[at]=t; points[at+1]=height(row,i); points[at+2]=-j*.25;
      uv[k*2]=t/3.41+.018*Math.sin(.76*s);
      uv[k*2+1]=1-s/4.337-.02*Math.sin(t*.55+s*.41);
      const v=data.getUint8(3*(row*n+i)+2);
      color[at]=v; color[at+1]=Math.round(v*.976); color[at+2]=Math.round(v*.935);
      const a=Math.max(0,i-1),b=Math.min(n-1,i+1);
      const across=(height(row,b)-height(row,a))/(plan.cross[b]-plan.cross[a]);
      const along=(height(hi,i)-height(lo,i))/((hi-lo)*.25);
      normal.set(-across,1,along).normalize().toArray(normals,at);
      if(i<n-1&&j<80){
        const q=(j*(n-1)+i)*6;
        indices[q]=k;indices[q+1]=k+1;indices[q+2]=k+n+1;
        indices[q+3]=k;indices[q+4]=k+n+1;indices[q+5]=k+n;
      }
    }
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(points,3));
  g.setAttribute('normal',new BufferAttribute(normals,3));
  g.setAttribute('uv',new BufferAttribute(uv,2));
  g.setAttribute('color',new BufferAttribute(color,3,true));
  g.setIndex(new Uint16BufferAttribute(indices,1));
  g.computeTangents();
  g.computeBoundingSphere();
  return g;
}

export function landscapeBounds(bounds,layout){
  if(!layout)return bounds;
  const {beds,boards,shrubs}=layout;
  const map=new Map(beds.map(b=>[b[6],[b[7],b[8]]]));
  shrubs.forEach(([id,s,t,scale])=>map.set(id.replace('shrub_','shrub'),[s,t,scale]));
  return bounds.map(surveyBound).flatMap(box=>{
    const guard=/^GUARD(Cross_\d_-?1_\d)([\d.]+)$/.exec(box.id);
    if(guard){
      const t=layout.clearances?.[guard[1]+'_post_'+Number(guard[2]).toFixed(1)];
      if(t!=null){
        const half=(box.t1-box.t0)/2;
        return {...box,t0:t-half,t1:t+half};
      }
    }
    const tree=map.get(box.id);
    if(tree){
      const [s,t,scale=1]=tree,x=(box.t1-box.t0)*.5*scale,y=(box.s1-box.s0)*.5*scale;
      return {...box,s0:s-y,s1:s+y,t0:t-x,t1:t+x};
    }
    const key=box.id.slice(0,-2),deck=boards[key];
    if(!deck)return box;
    // The source survey divides the curved deck into four or five flat
    // steps. Rebuild them once per deck at the pitch of the actual planks.
    if(!box.id.endsWith('_0'))return [];
    const [angle,scale,shift,cross,d,base,length,,count]=deck;
    const s0=(box.s0+box.s1)*.5;
    const t0=cross&&layout.clearances?.[key]!=null?layout.clearances[key]+d*shift:(box.t0+box.t1)*.5;
    const w=cross?(box.t1-box.t0)*.5:length*scale*.5/count;
    const h=cross?length*scale*.5/count:(box.s1-box.s0)*.5;
    // bridge_z in scripts/street.py, the mean of both ends of each board.
    const crown=({8:.063,16:.04,14:.09,7:.032})[count]-.009;
    const height=u=>.097+.136*u+4*crown*u*(1-u);
    const ramp={
      s:cross?base:s0+d*shift, t:cross?t0-d*shift:base,
      ds:d*(cross?Math.cos(angle):Math.sin(angle)),
      dt:d*(cross?-Math.sin(angle):Math.cos(angle)),
      half:cross?w:h, length:length*scale,
      heights:Array.from({length:count+1},(_,i)=>height(i/count))
    };
    return Array.from({length:count},(_,i)=>{
      const x=(i+.5)/count*length*scale;
      const along=base+d*Math.cos(angle)*x;
      const offset=d*(shift+Math.sin(angle)*x);
      const t=cross?t0-offset:along,s=cross?along:s0+offset;
      const z=.5*(height(i/count)+height((i+1)/count));
      return {...box,id:key+'_'+i,s0:s-h,s1:s+h,t0:t-w,t1:t+w,yaw:angle,z,ramp};
    });
  });
}

const paving={
  Curb_blocks_E1:[0],B01_Walk_E1:[0],
  Curb_blocks_W1:[1,2],B01_Walk_W1:[1,2],
  Cross_0_1_0_gully:[3],B01_Walk_E0:[3],
  Curb_blocks_E2:[4],B01_Walk_E2:[4],
};

function deckTimber(node,design,colors){
  const [,,,,,,length,span,count,seed]=design;
  const {material:m}=node;
  if(!colors.has(m)){
    const finish=m.clone();
    finish.userData.deck102=true;
    colors.set(m,finish);
  }
  node.material=colors.get(m);
  const g=node.geometry=node.geometry.clone();
  const p=g.getAttribute('position');
  const norm=g.getAttribute('normal');
  const uv=new Float32Array(p.count*2),local=new Float32Array(p.count*4);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)/length*count, y=-p.getZ(i);
    const board=Math.max(0,Math.min(count-1,Math.floor(x)));
    const roll=(seed*3+board*7+Math.floor(board*.45))%9;
    const noise=Math.sin(.73*seed+5.1*board)+.38*Math.cos(.31*seed-2.8*board);
    const edge=x-board-.5;
    // The wood texture contains nine slats. Sample one slat along its grain
    // instead of projecting several artificial joints on a single board.
    uv[2*i]=roll/9+edge*.089+(p.getY(i)-.17)*.29*norm.getX(i);
    uv[2*i+1]=1-(y*(.406+.056*noise)+.379*board+.23*seed)+(p.getY(i)-.17)*.47*norm.getZ(i);
    local[4*i]=edge*length/count;
    local[4*i+1]=y;
    local[4*i+2]=span;
    local[4*i+3]=noise;
  }
  g.setAttribute('uv',new BufferAttribute(uv,2));
  g.setAttribute('slat',new BufferAttribute(local,4));
  g.computeTangents();
  g.userData.streetShape=true;
}

export function installGround(scene,source){
  const {data,plan}=source;
  const stats={road:0,boards:0,openings:0,trimmed:0,moved:0,plants:0,triangles:0};
  const objects=new Map();
  const materials={};
  scene.traverse(node=>{
    if(node.userData.stableId)objects.set(node.userData.stableId,node);
    if(node.material?.name==='B01.WheelDust')materials.Soil=node.material;
    // A wire is much thinner than a sun-shadow texel over a whole block.
    // Keep the wires and hardware visible, suppress dotted lines on the road.
    if(node.material?.name==='B01.Wire'&&/^Lines_/.test(node.userData.stableId||node.parent?.userData.stableId||'')){
      node.castShadow=false;
      stats.wires=(stats.wires??0)+1;
    }
  });
  for(let i=0;i<15;i++){
    const node=objects.get('DustTrack_'+String(i).padStart(2,'0'));
    if(!node?.isMesh || node.material!==materials.Soil)throw Error('Не найдена полоса мостовой '+i);
    const geometry=roadGeometry(i,source);
    node.geometry=geometry;
    geometry.userData.streetShape=true;
    stats.road++;
  }
  for(const [key,slots] of Object.entries(paving)){
    const owner=objects.get(key);
    if(!owner)throw Error('Не найден край мостовой '+key);
    owner.traverse(n=>{
      if(!n.isMesh)return;
      const g=cutPaving(n.geometry,slots.map(i=>plan.beds[i]));
      if(g){
        g.userData.streetShape=true;
        n.geometry=g;
        stats.trimmed++;
      }
    });
  }
  for(const [,,,,,z,key,s,t] of plan.beds){
    const node=objects.get(key);
    node.position.copy(fromLocal(s,t,z));
    node.updateMatrix();
    stats.openings++;
  }
  for(const [key,s,t,scale] of plan.shrubs){
    const node=objects.get(key);
    node.position.copy(fromLocal(s,t,.147));
    node.scale.multiplyScalar(scale);
    node.updateMatrix();
    stats.moved++;
  }
  const wood=new Map();
  stats.sideDecks=0;
  for(const [key,design] of Object.entries(plan.boards)){
    const node=objects.get(key);
    const [angle,scale,shift,cross,d]=design;
    node.position.add(cross?fromLocal(0,-d*shift,0):fromLocal(d*shift,0,0));
    node.rotateY(angle);
    node.scale.x*=scale;
    node.updateMatrix();
    if(!cross||Number(key.slice(-1))<4)node.traverse(n=>{
      if(n.isMesh&&/^B01\.(BridgeOak|Plank)$/.test(n.material.name))deckTimber(n,design,wood);
    });
    if(cross)stats.sideDecks++;
    else stats.boards++;
  }
  for(const [key,t] of Object.entries(plan.clearances??{})){
    const node=objects.get(key);
    const {s}=localCoordinates(node.position.x,-node.position.z);
    node.position.copy(fromLocal(s,t,node.position.y));
    node.updateMatrix();
  }
  for(const k of ['Green','Rim','Root','Silt']){
    materials[k]=new MeshStandardMaterial({name:'B01.Land_'+k,vertexColors:true,roughness:k==='Green'?.83:.91,side:DoubleSide});
  }
  const azimuth=Math.atan2(82.72,224.76);
  for(const patch of plan.patches){
    for(const group of patch.groups){
      const key=group[0];
      const channel=key==='Green'&&patch.name.startsWith('Channel');
      const mesh=new Mesh(plantingGeometry(data,group),materials[channel?'Silt':key]);
      mesh.name='B01_102_'+patch.name+'_'+key;
      mesh.userData={stableId:mesh.name,grade:'D',layer:key==='Green'?'Trees':'Street',
        label:'Грунт и низкая растительность, реконструкция'};
      mesh.position.copy(fromLocal(patch.s,patch.t,0));
      mesh.rotation.y=azimuth;
      mesh.castShadow=mesh.receiveShadow=true;
      scene.add(mesh);
      stats.plants++;
      stats.triangles+=mesh.geometry.index.count/3;
    }
  }
  if(source.frontage)stats.frontage=installFrontage(scene,source.frontage,objects);
  scene.updateMatrixWorld(true);
  return {plan,stats};
}

// Trim only triangles actually touched by a planting opening. The remaining
// convex fragments retain the original UVs, colour, normals and tangent frame.
export function cutPaving(g,beds){
  const p=g.attributes.position,src=g.index;
  const kept=[],samples=[],extra=[];
  const value=(v,axis)=>v<p.count?(axis===0?p.getX(v):-p.getZ(v)):extra[v-p.count][axis];
  function intersect(a,b,f){
    if(f<=1e-6)return a;
    if(f>=.999999)return b;
    samples.push([a,b,f]);
    extra.push([0,1].map(k=>value(a,k)*(1-f)+value(b,k)*f));
    return p.count+samples.length-1;
  }
  function subtract(poly,box,result){
    let inside=poly;
    for(const [axis,edge,sign] of box.planes){
      const rest=[],clipped=[];
      let a=inside.at(-1),da=(value(a,axis)-edge)*sign;
      for(const b of inside){
        const db=(value(b,axis)-edge)*sign;
        if((da>0)!==(db>0)){
          const mid=intersect(a,b,da/(da-db));
          rest.push(mid);clipped.push(mid);
        }
        (db>0?clipped:rest).push(b);
        a=b;da=db;
      }
      if(rest.length>=3)result.push(rest);
      if(clipped.length<3)return;
      inside=clipped;
    }
  }
  const boxes=beds.map(([,s0,s1,t0,t1])=>({s0,s1,t0,t1,planes:[[0,t0,1],[0,t1,-1],[1,s0,1],[1,s1,-1]]}));
  let touched=0;
  for(let i=0;i<src.count;i+=3){
    const u=src.getX(i),v=src.getX(i+1),w=src.getX(i+2);
    const a=p.getX(u),b=p.getX(v),c=p.getX(w),x=-p.getZ(u),y=-p.getZ(v),z=-p.getZ(w);
    let polys;
    for(const box of boxes){
      if(Math.max(a,b,c)<=box.t0||Math.min(a,b,c)>=box.t1||Math.max(x,y,z)<=box.s0||Math.min(x,y,z)>=box.s1)continue;
      const list=[];
      for(const poly of polys??[[u,v,w]])subtract(poly,box,list);
      polys=list;
    }
    if(!polys){kept.push(u,v,w);continue;}
    touched++;
    for(const poly of polys)for(let j=2;j<poly.length;j++){
      const i0=poly[0],i1=poly[j-1],i2=poly[j];
      if(i0!==i1&&i0!==i2&&i1!==i2)kept.push(i0,i1,i2);
    }
  }
  if(!touched)return null;
  const dest=new BufferGeometry();
  for(const [name,attr] of Object.entries(g.attributes)){
    const size=attr.itemSize;
    const out=new BufferAttribute(new attr.array.constructor((p.count+samples.length)*size),size,attr.normalized);
    if(!attr.isInterleavedBufferAttribute)out.array.set(attr.array);
    else for(let i=0;i<p.count;i++)for(let k=0;k<size;k++)out.setComponent(i,k,attr.getComponent(i,k));
    for(let i=0;i<samples.length;i++){
      const [l,r,t]=samples[i];
      for(let k=0;k<size;k++)out.setComponent(p.count+i,k,out.getComponent(l,k)*(1-t)+out.getComponent(r,k)*t);
    }
    dest.setAttribute(name,out);
  }
  dest.setIndex(kept);
  dest.computeBoundingSphere();
  return dest;
}

function plantingGeometry(data,[kind,offset,count,faces]){
  const pos=new Float32Array(3*count),colors=new Uint8Array(count*3);
  const uv=kind==='Soil'?new Float32Array(count*2):null;
  const color=new Color();
  for(let i=0;i<count;i++){
    const a=offset+i*9;
    const x=data.getInt16(a,true)*.0004,y=data.getInt16(a+2,true)*.0004,z=data.getInt16(a+4,true)*.0004;
    pos[i*3]=x;pos[i*3+1]=z;pos[i*3+2]=-y;
    if(uv){uv[i*2]=x*.88;uv[i*2+1]=1-y*.88;}
    color.setRGB(data.getUint8(a+6)/255,data.getUint8(a+7)/255,data.getUint8(a+8)/255).convertSRGBToLinear();
    colors[i*3]=Math.round(color.r*255);
    colors[i*3+1]=Math.round(color.g*255);
    colors[i*3+2]=Math.round(color.b*255);
  }
  const indices=[];
  let k=0;
  for(let i=0;i<faces;i++){
    const quad=data.getUint8(offset+9*count+(i>>3))&(1<<(i%8));
    indices.push(k,k+1,k+2);
    if(quad)indices.push(k,k+2,k+3);
    k+=quad?4:3;
  }
  if(k!==count)throw Error('Не совпадает размер участка');
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('color',new BufferAttribute(colors,3,true));
  g.setIndex(indices);
  g.computeVertexNormals();
  if(uv){
    g.setAttribute('uv',new BufferAttribute(uv,2));
    g.computeTangents();
  }
  g.computeBoundingSphere();
  return g;
}
