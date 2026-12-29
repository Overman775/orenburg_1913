// Cut flagstones and the eight open gutter returns. The packed geometry comes
// from the same street coordinates as the editable meshes in Blender.
import { refitOutfalls } from './drainage.js';
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
const flags=key=>/^(Flags_|Apron_E)/.test(key);

export async function loadFrontage(){
  const response=await fetch('./ground/flags104.bin',{credentials:'same-origin'});
  if(!response.ok)throw Error('Не загрузились плиты тротуара');
  const raw=response.body.pipeThrough(new DecompressionStream('gzip'));
  return readFrontage(await new Response(raw).arrayBuffer());
}

export function readFrontage(buffer){
  const file=new DataView(buffer);
  const head=8+file.getUint32(4,true);
  if(file.getUint32(0,false)!==0x42313034||head>=buffer.byteLength)throw Error('Повреждён план тротуаров');
  const plan=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,head-8)));
  const data=new DataView(buffer,head);
  let cursor=0;
  if(plan.schema!==3||plan.counts.corners!==8)throw Error('Неверный профиль водостоков');
  for(const [key,,x,y,offset,vertices,faces] of plan.parts){
    if(!Number.isFinite(x)||!Number.isFinite(y)||cursor!==offset||vertices>=65536||faces<=0)throw Error('Повреждена сетка тротуара');
    cursor+=(flags(key)?15:13)*vertices+6*faces;
  }
  if(cursor!==data.byteLength)throw Error('Не все плиты загрузились');
  return {data,plan};
}

function geometry(data,[key,,x,y,cursor,vertices,faces]){
  const xyz=new Float32Array(vertices*3),color=new Uint8Array(vertices*3);
  const uv=new Float32Array(vertices*2),tri=new Uint16Array(faces*3);
  const rim=flags(key)?new Uint8Array(vertices*2):null;
  for(let i=0;i<vertices;i++,cursor+=rim?15:13){
    const j=3*i;
    xyz[j]=x+data.getInt16(cursor,true)*.0005;
    xyz[j+1]=data.getInt16(cursor+4,true)*.00001;
    xyz[j+2]=-y-data.getInt16(cursor+2,true)*.0005;
    uv[2*i]=data.getInt16(cursor+6,true)/4096;
    uv[2*i+1]=1-data.getInt16(cursor+8,true)/4096;
    for(let k=0;k<3;k++)color[j+k]=data.getUint8(cursor+10+k);
    if(rim){rim[2*i]=data.getUint8(cursor+13);rim[2*i+1]=data.getUint8(cursor+14);}
  }
  for(let i=0;i<tri.length;i++,cursor+=2)tri[i]=data.getUint16(cursor,true);
  const g=new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(xyz,3));
  g.setAttribute('uv',new BufferAttribute(uv,2));
  g.setAttribute('color',new BufferAttribute(color,3,true));
  if(rim)g.setAttribute('rim104',new BufferAttribute(rim,2,true));
  g.setIndex(new BufferAttribute(tri,1));
  g.computeVertexNormals();
  g.computeTangents();
  g.computeBoundingSphere();
  g.userData.streetShape=true;
  return g;
}

export function installFrontage(scene,{data,plan},objects){
  const survey=refitOutfalls(objects,plan.step);
  const stones=new Map(),retire=[];
  let beds=0,aprons=0;
  for(const [id,object] of objects){
    if(/^Curb_blocks_[EW][012]$/.test(id)){
      object.traverse(n=>{
        if(!n.isMesh||!/^B01\.Footstone[BC]?$/.test(n.material.name))return;
        stones.set(n.material.name.slice(4),n.material);
        retire.push(n);
      });
      continue;
    }
    const apron=/^Cross_[01]_-?1_cobbles$/.test(id);
    if(id!=='B01_Surface'&&!apron)continue;
    object.traverse(n=>{
      if(!n.isMesh)return;
      const dirt=n.material.name==='B01.Dust';
      if(apron&&!dirt)stones.set('StreetSettsFar',n.material);
      if(!dirt&&(!apron||n.material.name!=='B01.StreetSettsFar'))return;
      const g=n.geometry.clone(),{position:p,uv}=g.attributes;
      let modified=false;
      for(let i=0;i<p.count;i++){
        const x=p.getX(i);
        if(apron){
          if(Math.abs(Math.abs(x)-(dirt?8.838:8.84))>.001)continue;
          // Extend the cross-street texture at the original scale.
          const end=7.665*Math.sign(x);
          p.setX(i,end);
          uv.setX(i,uv.getX(i)+(end-x)/(dirt?3.5:1.51));
          aprons++;
        }else{
          if(Math.abs(p.getY(i)+.002)>.00002)continue;
          // Retain the foundation, lower only the old four sandy tongues.
          p.setY(i,-.188);
          beds++;
        }
        modified=true;
      }
      if(modified){
        g.computeBoundingBox();g.computeBoundingSphere();
        g.userData.streetShape=true;
        n.geometry=g;
      }
    });
  }
  if(beds!==48||aprons!==144||stones.size!==4||retire.length!==18)
    throw Error('Не найден исходный профиль тротуара '+[beds,aprons,stones.size,retire.length].join('/'));
  for(const n of retire)n.removeFromParent();
  for(const part of plan.parts){
    const [key,mat]=part;
    const mesh=new Mesh(geometry(data,part),stones.get(mat));
    mesh.name='B01_104_'+key+'_'+mat;
    mesh.userData={stableId:mesh.name,layer:'Street',grade:'D',
      label:/^(Turn_|Drain_|Branch_)/.test(key)?'Скруглённый лоток, реконструкция':'Плиты тротуара, реконструкция'};
    mesh.rotation.y=Math.atan2(82.72,224.76);
    mesh.receiveShadow=true;
    scene.add(mesh);
  }
  return {...plan.counts,...survey,sections:plan.parts.length};
}
