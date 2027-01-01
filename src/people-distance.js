import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, Uint16BufferAttribute, Vector3 } from 'three';
import { isSmallAccent } from './geometry-lod.js';

const extent=48;
const wrap=x=>Math.floor((x-Math.floor(x))*extent);

// Collapse distant material slots, never the rig. One draw per person with
// the existing low-detail faces, their own joints and the baked fabric tint.
// Small local thumbnails avoid a readback from the 3D renderer or a second
// cast download. Keep the original LODs if 2D image reads are unavailable.
function palette(){
  const cache=new Map();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=extent;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  const convert=new Color();
  return texture=>{
    if(!texture)return null;
    if(!cache.has(texture.source)){
      context.clearRect(0,0,extent,extent);
      context.drawImage(texture.image,0,0,extent,extent);
      const {data}=context.getImageData(0,0,extent,extent);
      const rgb=new Float32Array(3*extent*extent);
      for(let i=0;i<extent*extent;i++){
        const k=i*4;
        convert.setRGB(data[k]/255,data[k+1]/255,data[k+2]/255).convertSRGBToLinear().toArray(rgb,i*3);
      }
      cache.set(texture.source,rgb);
    }
    return cache.get(texture.source);
  };
}

function combine(rows,sample){
  const first=rows[0].mesh;
  if(!first.isSkinnedMesh || rows.some(({mesh})=>
    mesh.parent!==first.parent || mesh.skeleton!==first.skeleton || mesh.children.length ||
    !mesh.matrix.equals(first.matrix)||!mesh.bindMatrix.equals(first.bindMatrix)))return;
  const values={position:[],normal:[],color:[],skinIndex:[],skinWeight:[]};
  const indices=[],v=new Vector3();
  for(const {mesh,levels} of rows){
    const material=mesh.material;
    if(material.transparent||isSmallAccent(material))continue;
    const g=levels.at(-1)?.geometry;
    if(!g?.index)return;
    const {position,normal,color,uv,skinIndex,skinWeight}=g.attributes;
    if(!position||!normal||!skinIndex||!skinWeight)return;
    const tint=material.color.toArray(), pixels=sample(material.map);
    const remap=new Map();
    for(const i of g.index.array){
      let j=remap.get(i);
      if(j===undefined){
        j=values.position.length/3;
        remap.set(i,j);
        v.fromBufferAttribute(position,i).toArray(values.position,j*3);
        v.fromBufferAttribute(normal,i).normalize().toArray(values.normal,j*3);
        const k=pixels&&uv ? (wrap(uv.getY(i))*extent+wrap(uv.getX(i)))*3 : -1;
        for(let c=0;c<4;c++){
          values.skinIndex.push(skinIndex.getComponent(i,c));
          values.skinWeight.push(skinWeight.getComponent(i,c));
          if(c<3)values.color.push(tint[c]*(k<0?1:pixels[k+c])*(color?.getComponent(i,c)??1));
        }
      }
      indices.push(j);
    }
  }
  if(!indices.length)return;
  const merged=new BufferGeometry();
  for(const [key,array] of Object.entries(values))merged.setAttribute(key,key==='skinIndex'?new Uint16BufferAttribute(array,4):
    new Float32BufferAttribute(array,key.startsWith('skin')?4:3));
  merged.setIndex(indices);
  const proxy=first.clone(false);
  proxy.name=rows[0].actor+' · силуэт';
  proxy.geometry=merged;
  proxy.material=new MeshStandardMaterial({name:'ACT.Distance',vertexColors:true,roughness:.77});
  proxy.visible=false;
  proxy.castShadow=proxy.receiveShadow=true;
  proxy.raycast=()=>{};
  return proxy;
}

export function assembleDistantPeople(lod,meshes){
  const groups=new Map();
  for(const entry of lod.entries)if(entry.person){
    if(!groups.has(entry.actor))groups.set(entry.actor,[]);
    groups.get(entry.actor).push(entry);
  }
  const sets=[];
  try{
    let read;
    const sample=texture=>texture?(read??=palette())(texture):null;
    for(const [id,rows] of groups){
      const proxy=combine(rows,sample);
      if(proxy)sets.push({id,rows,proxy,far:false});
    }
  }catch(error){
    console.warn('Сохраняем раздельные материалы прохожих',error.message);
    return null;
  }
  for(const {proxy,rows} of sets){
    rows[0].mesh.parent.add(proxy);
    meshes.push(proxy);
  }
  lod.stats.combined=sets.length;
  return (height,camera,life,tier)=>{
    const limit=tier==='minimal'?78:tier==='low'?62:45;
    const min=1.78*height/(2*Math.tan(camera.getEffectiveFOV()*Math.PI/360)*limit);
    let swapped=false;
    lod.stats.distant=0;
    for(const entry of sets){
      const {id,rows,proxy}=entry;
      const visible=life?.actors.get(id)?.visible??true;
      const far=visible&&lod.distances.get(id)>Math.max(17,min)*(entry.far?.85:1);
      if(far!==entry.far){entry.far=far;swapped=true;}
      for(const row of rows)row.mesh.visible=visible&&!far;
      proxy.visible=far;
      if(far)lod.stats.distant++;
    }
    return swapped;
  };
}
