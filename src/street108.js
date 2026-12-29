import {BufferAttribute,BufferGeometry,MeshStandardMaterial,TextureLoader,RepeatWrapping,SRGBColorSpace,DoubleSide} from 'three';
import {fromLocal} from './coordinates.js';
import trees from './planting108.json' with {type:'json'};

export async function streetMaps108(manager,low=false,team=true){
  const loader=new TextureLoader(manager);
  const maps={};
  const names=['roots','rough_linen','fine_grained_wood'];
  if(team)names.push('brown_leather','fabric_leather_02');
  await Promise.all(names.flatMap(name=>(low?['c']:['c','n','r']).map(async key=>{
    const id=name+'-'+key;
    const t=await loader.loadAsync('./street108/'+id+'.webp');
    t.flipY=false;
    if(key==='c')t.colorSpace=SRGBColorSpace;
    t.wrapS=t.wrapT=RepeatWrapping;
    t.anisotropy=low?1:4;
    t.name='Street108 '+id;
    maps[id]=t;
  })));
  return maps;
}
export async function parts108(loader,id){
  const res=await fetch('./street108/'+id+'.bin'+(id==='awnings'?'?v=109':''));
  if(!res.ok)throw new Error('Нет модели 108 · '+id);
  const bytes=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return (await loader.parseAsync(bytes,'')).scene;
}

// Refinish only the actual furniture inside the display. Preserve the worn
// frames, products, brass edge, painted green panels and glass reflections.
export function displays108(root,maps){
  const wood=new Map(),pieces=new Map();
  let displays=0;
  root.traverse(box=>{
    const id=box.userData.stableId;
    if(!id||!/_Display\d+$/.test(id))return;
    const ob=box.children.find(c=>c.isMesh);
    if(!ob||!/^B01\.(Oak|Walnut)$/.test(ob.material?.name))return;
    const key=ob.material.name;
    if(!wood.has(key)){
      const oak=key==='B01.Oak';
      const m=stock(maps,'fine_grained_wood',oak?'108 · Дуб':'108 · Орех',
        oak?[2.86,2.69,2.16]:[1.52,1.055,.805],.56,oak?.692:.512);
      m.vertexColors=false;
      wood.set(key,m);
    }
    const original=ob.geometry;
    if(!pieces.has(original)){
      const g=original.clone(),p=g.attributes.position,n=g.attributes.normal;
      const uv=new BufferAttribute(new Float32Array(p.count*2),2);
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),z=p.getY(i),y=-p.getZ(i);
        const front=Math.abs(n.getZ(i))>.70, end=Math.abs(n.getX(i))>.70;
        uv.setXY(i,.21+(front?z:y)/.692,.33+(end?z:x)/1.42);
      }
      g.setAttribute('uv',uv);
      g.deleteAttribute('tangent');
      g.userData.streetShape=true;
      pieces.set(original,g);
    }
    ob.geometry=pieces.get(original);
    ob.material=wood.get(key);
    displays++;
  });
  return displays;
}
export function applyCloth108(root,linen,maps){
  const canvas=stock(maps,'rough_linen','B01.Canvas',[2.32,1.42,.818],.47,.96);
  canvas.userData.sail108=true;
  root.updateMatrixWorld(true);
  let count=0,faces=0;
  for(const piece of linen.children){
    const id=piece.userData.source108;
    const anchor=root.getObjectByName(id);
    let target;
    anchor?.traverse(o=>{
      if(o.isMesh&&o.material?.name==='B01.Canvas')target=o;
    });
    if(!target)throw Error('Не найдено полотно '+id);
    const g=piece.geometry;
    g.applyMatrix4(target.matrixWorld.clone().invert());
    g.userData.streetShape=true;
    g.computeBoundingBox();g.computeBoundingSphere();
    target.geometry=g;target.material=canvas;
    faces+=g.index.count/3;
    count+=piece.userData.panels108;
  }
  return {awnings:count,triangles:faces};
}

function stock(maps,key,name,tint,strength,rough){
  const m=new MeshStandardMaterial({name,map:maps[key+'-c'],normalMap:maps[key+'-n']??null,
    roughnessMap:maps[key+'-r']??null,roughness:rough,vertexColors:true,side:DoubleSide});
  m.normalScale.setScalar(strength);
  m.color.setRGB(...tint);
  return m;
}
function raised108(parts,[start,span,dx,dy,dz]){
  // Forks rise above the two sheet-metal canopies. Only the position and
  // normal streams differ. Three distances still share all their vertices.
  return parts.map(({type,lod})=>{
    const attrs=lod[0].attributes;
    const p=attrs.position.clone(),n=attrs.normal.clone();
    for(let i=0;i<p.count;i++){
      const f=Math.max(0,Math.min(1,(p.getY(i)-start)/span));
      p.setXYZ(i,p.getX(i)+dx*f,p.getY(i)+dz*f,p.getZ(i)-dy*f);
      if(f>0&&f<1){
        const x=n.getX(i),z=n.getZ(i),y=(span*n.getY(i)-dx*x+dy*z)/(span+dz);
        const d=1/(Math.hypot(x,y,z)||1);
        n.setXYZ(i,x*d,y*d,z*d);
      }
    }
    return {type,lod:lod.map(src=>{
      const g=new BufferGeometry();
      g.setIndex(src.index);
      for(const [key,at] of Object.entries({...attrs,position:p,normal:n}))g.setAttribute(key,at);
      g.computeBoundingBox();g.computeBoundingSphere();
      return g;
    })};
  });
}

export function streetTrees108(root,planting,maps,stone){
  // Reuse the existing seven decoded shapes and texture set. Preserve the
  // placements of the previous pavement apertures and their collision bodies.
  const plan=trees;
  const previous=plan.map(e=>{
    const ob=root.getObjectByName(e.id);
    if(!ob||ob.userData.stableId!==e.id||ob.position.distanceTo(fromLocal(...e.st,ob.position.y))>.001)
      throw new Error('Изменилась привязка дерева '+e.id);
    return ob;
  });
  const bedMaterial=stock(maps,'roots','108 · Сухая земля',[1.04,1.04,1.06],.78,.97);
  const curb=new MeshStandardMaterial({name:'108 · Кромка лунки',map:stone,roughness:.91,
    vertexColors:true,side:DoubleSide});
  curb.color.setRGB(3.06,3.37,4.02);
  const beds=new Set(plan.map(p=>p.bed));
  for(const key of beds){
    const soil=root.getObjectByName('B01_102_'+key+'_Soil');
    const oldRoot=root.getObjectByName('B01_102_'+key+'_Root');
    if(!soil||!oldRoot)throw new Error('Отсутствует посадочное место '+key);
    const {uv,color}=soil.geometry.attributes;
    for(let i=0;i<uv.count;i++){
      // Existing local UV origin is the trunk, with metre-based texture size.
      uv.setXY(i,.41+uv.getX(i)/(.88*1.67),.68+(uv.getY(i)-1)/(.88*1.67));
      const shade=Math.min(1,.48+1.47*color.getX(i));
      color.setXYZ(i,shade,shade*.974,shade*.948);
    }
    color.needsUpdate=uv.needsUpdate=true;
    soil.material=bedMaterial;
    const rim=root.getObjectByName('B01_102_'+key+'_Rim');
    const pos=rim.geometry.attributes.position;
    const edgeUV=new BufferAttribute(new Float32Array(pos.count*2),2);
    for(let i=0;i<pos.count;i++)edgeUV.setXY(i,.232+pos.getX(i)/.68,.39+pos.getZ(i)/.68-pos.getY(i)*1.18);
    rim.geometry.setAttribute('uv',edgeUV);
    rim.material=curb;
    oldRoot.removeFromParent();
  }
  for(const ob of previous)ob.removeFromParent();
  planting.meta.entry=planting.meta.entry.concat(plan.map(e=>{
    const form=e.lift?e.form+'108':e.form;
    if(e.lift)planting.forms.set(form,raised108(planting.forms.get(e.form),e.lift));
    return {...e,form,street108:true};
  }));
  return {beds:beds.size,plants:previous.length};
}
