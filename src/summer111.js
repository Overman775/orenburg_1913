import {BufferAttribute,BufferGeometry,DoubleSide,DynamicDrawUsage,Mesh,Vector3} from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {output,vec4} from 'three/tsl';
import {wingRevision} from './flight-rev111.js';
import {swift111,swiftCount,moth111,pose111,lanterns111} from './flight111.js';
import {air111} from './gpu/air111.js';

export async function loadWings111(loader){
  const response=await fetch('./air111/wings.bin?v='+wingRevision);
  if(!response.ok)throw new Error('Не загрузились летние модели');
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const {scene}=await loader.parseAsync(bytes,'');
  const forms={};
  scene.traverse(o=>{if(o.isMesh)forms[o.userData.air111]=o.geometry;});
  if(!forms.moth||!forms.swift)throw new Error('Неполный набор летних моделей');
  return forms;
}

function batch(scene,name,source,max){
  const {position,color,normal}=source.attributes;
  const [lift,fold]=source.morphAttributes.position;
  const count=position.count,all=count*max;
  const geometry=new BufferGeometry();
  const index=new Uint16Array(source.index.count*max),span=source.index.count;
  for(let i=0;i<max;i++)for(let j=0;j<span;j++)index[i*span+j]=source.index.getX(j)+i*count;
  geometry.setIndex(new BufferAttribute(index,1));
  const xyz=new BufferAttribute(new Float32Array(3*all),3).setUsage(DynamicDrawUsage);
  const rgb=new BufferAttribute(new Float32Array(3*all),3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position',xyz);geometry.setAttribute('color',rgb);
  const mat=new MeshBasicNodeMaterial({vertexColors:true,side:DoubleSide});
  // Dynamic tag without a pedestrian slot. Never accumulate the stationary
  // background into a wing travelling many pixels per frame.
  mat.outputNode=vec4(output.rgb,2);
  const mesh=new Mesh(geometry,mat);
  mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  const data=new Float32Array(count*15);
  for(let i=0;i<count;i++){
    let j=i*15;
    for(const attr of [position,lift,fold,color,normal]){
      data[j++]=attr.getX(i);data[j++]=attr.getY(i);data[j++]=attr.getZ(i);
    }
  }
  let n=0;
  function push(p,light,r,g,b){
    const m=p.matrix.elements,a=xyz.array,c=rgb.array;
    let k=3*count*n++;
    const lx=light.x*m[0]+light.y*m[1]+light.z*m[2];
    const ly=light.x*m[4]+light.y*m[5]+light.z*m[6];
    const lz=light.x*m[8]+light.y*m[9]+light.z*m[10];
    for(let i=0;i<data.length;i+=15){
      const x=data[i]+p.up*data[i+3]+p.down*data[i+6];
      const y=data[i+1]+p.up*data[i+4]+p.down*data[i+7];
      const z=data[i+2]+p.up*data[i+5]+p.down*data[i+8];
      a[k]=m[0]*x+m[4]*y+m[8]*z+m[12];
      a[k+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
      a[k+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
      const e=.55+1.28*Math.max(0,lx*data[i+12]+ly*data[i+13]+lz*data[i+14]);
      c[k]=r*e*data[i+9];c[k+1]=g*e*data[i+10];c[k+2]=b*e*data[i+11];
      k+=3;
    }
  }
  function finish(){
    const amount=n;n=0;
    mesh.visible=amount>0;
    if(amount){
      geometry.setDrawRange(0,span*amount);
      for(const attr of [xyz,rgb]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,3*count*amount);attr.needsUpdate=true;
      }
    }
    return amount;
  }
  return {push,finish};
}

export function makeSummer111(world,forms,options,storage){
  const birds=batch(world.scene,'111 · Стрижи',forms.swift,swiftCount);
  const bugs=batch(world.scene,'111 · Мотыльки',forms.moth,17);
  const p=pose111(),eye=new Vector3(),light=new Vector3();
  const scatter=air111(world,lanterns111);
  let user=options.get('summer');
  if(user==null)try{user=storage?.getItem('b01:summer');}catch{/* private window */}
  const enabled=user==null?!matchMedia('(prefers-reduced-motion: reduce)').matches:user!=='0';
  const stats={enabled,swifts:0,moths:0,air:scatter.stats};
  function set(value){
    stats.enabled=!!value;
    world.optics?.reset('summer');
    return stats.enabled;
  }
  function seen(center,camera,radius,far){
    eye.copy(center).applyMatrix4(camera.matrixWorldInverse);
    const proj=camera.projectionMatrix.elements;
    return eye.z<radius&&eye.z>-far&&Math.abs(eye.x)*proj[0]<-eye.z+radius*proj[0]*2
      &&Math.abs(eye.y)*proj[5]<-eye.z+radius*proj[5]*2;
  }
  function update(camera,time,hour,sun,living){
    const on=stats.enabled&&living,lit=hour==='evening'||hour==='night';
    camera.updateMatrixWorld();
    if(on&&hour!=='night'){
      const warm=hour==='day'?0:hour==='morning'? .4:1;
      for(let i=0;i<swiftCount;i++){
        swift111(i,time,p);
        if(seen(p.center,camera,.27,109))birds.push(p,sun,1.22-.26*warm,1.24-.49*warm,1.30-.7*warm);
      }
    }
    if(on&&lit){
      for(let i=0;i<lanterns111.length;i++){
        const lamp=lanterns111[i];
        if(!seen(lamp,camera,1.95,25))continue;
        const number=i<5||i===6?2:1;
        for(let j=0;j<number;j++){
          moth111(i,j,time,p);
          if(!seen(p.center,camera,.05,23))continue;
          const distance=light.subVectors(lamp,p.center).length();
          const w=(hour==='night'?1.28:1.78)/(.61+distance*distance);
          bugs.push(p,light.normalize(),w,w*.745,w*.413);
        }
      }
    }
    stats.swifts=birds.finish();stats.moths=bugs.finish();
    scatter.update(on,camera,time,hour);
  }
  return {stats,set,update,scatter:scatter.render};
}
