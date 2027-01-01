import {MathUtils,Vector3} from 'three';
import {projection} from './screen.js';
import {fromLocal} from '../coordinates.js';
import {sampleDust111} from '../coach-dust111.js';

const maximum=64, stride=12, offset=24;
// The depth segment inside each expanding ellipsoid is intersected with
// the actual road, spokes, legs and walls. Only the covered pixels run the
// fragment shader. Alpha in the main target belongs to the temporal filter.
const shader=samples=>/* wgsl */ `
struct Cloud {
  center:vec4f,
  size:vec4f,
  tint:vec4f,
}
struct Field {
  view:vec4f,
  shift:vec4f,
  eye:mat4x4f,
  clouds:array<Cloud,${maximum}>,
}
@group(0) @binding(0) var<uniform> p:Field;
${projection(samples)}
@group(0) @binding(2) var grain:texture_3d<f32>;
@group(0) @binding(3) var linear:sampler;
struct Out {
  @builtin(position) position:vec4f,
  @location(0) @interpolate(flat) id:u32,
}
@vertex fn bounds(@builtin(vertex_index) vert:u32,@builtin(instance_index) i:u32)->Out{
  let c=p.clouds[i];
  let q=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(-1.,1.),
        vec2f(-1.,1.),vec2f(1.,-1.),vec2f(1.,1.));
  let depthZ=max(.02,-c.center.z);
  let r=max(c.size.x,max(c.size.y,c.size.z));
  let mid=c.center.xy/depthZ;
  let extent=r*(1.+abs(mid))/max(.018,depthZ-r);
  let ndc=(mid+q[vert]*extent)/p.view.zw+p.shift.xy;
  return Out(vec4f(ndc,0.,1.),i);
}
fn density(uvw:vec3f)->f32{
  let drift=textureSampleLevel(grain,linear,uvw*.140,0.).r;
  let grains=textureSampleLevel(grain,linear,uvw*.357+drift*.036,0.).r;
  return max(.03,drift*1.92+grains*.91-.45);
}
@fragment fn scatter(o:Out)->@location(0) vec4f{
  let c=p.clouds[o.id];
  let screen=(o.position.xy*p.shift.zw*2.-1.)*vec2f(1.,-1.)-p.shift.xy;
  let ray=vec3f(screen*p.view.zw,-1.);
  let dir=(p.eye*vec4f(ray,0.)).xyz/c.size.xyz;
  let start=(p.eye*vec4f(-c.center.xyz,0.)).xyz/c.size.xyz;
  let inv=inverseSqrt(dot(dir,dir));
  let u=dir*inv;
  let plane=-dot(start,u);
  let axis=start+u*plane;
  let radius2=dot(axis,axis);
  if(radius2>=1.){discard;}
  let delta=sqrt(1.-radius2);
  let surface=linearDepth(textureLoad(depth,vec2i(o.position.xy),0));
  let lo=max(-delta,p.view.x/inv-plane);
  let hi=min(delta,surface/inv-plane);
  if(hi<=lo){discard;}
  let mid=(lo+hi)*.5;
  let span=(hi-lo)*.5;
  let falloff=span*exp(-3.25*(radius2+mid*mid))*pow(1.-radius2,1.26);
  if(c.size.w<0.){
    // Local light scatter, additive so it never dims the opal glass.
    return vec4f(c.tint.rgb*falloff*c.tint.a,0.);
  }
  let q=axis+u*mid+vec3f(c.center.w,.21*c.center.w-c.size.w*.47,.7*c.center.w);
  let a=density(q-u*span*.36);
  let b=density(q+u*span*.36);
  let amount=clamp(c.tint.a*falloff*(.5*a+.5*b),0.,.45);
  return vec4f(c.tint.rgb*amount,amount);
}
`;

function grainMap(device){
  const n=32,bytes=new Uint8Array(n*n*n);
  let state=1913;
  for(let i=0;i<bytes.length;i++){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    bytes[i]=state>>>24;
  }
  const size=[n,n,n];
  const volume=device.createTexture({label:'111 · dust grain',size,dimension:'3d',format:'r8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture:volume},bytes,{bytesPerRow:n,rowsPerImage:n},size);
  return volume.createView();
}
const tones={morning:[.88,.544,.26],day:[.82,.614,.399],evening:[.427,.242,.116],night:[.047,.04,.043]};
const {smoothstep}=MathUtils;
const along=fromLocal(1,0,0),across=fromLocal(0,1,0);
export function air111(world,lights){
  const device=world.renderer.backend.device;
  const label='111 · Road dust and lantern air';
  const mix={operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'};
  const variants=new Map();
  function getPipeline(samples){
    if(!variants.has(samples)){
      const module=device.createShaderModule({label,code:shader(samples)});
      variants.set(samples,device.createRenderPipeline({label,layout:'auto',vertex:{module,entryPoint:'bounds'},
        fragment:{module,entryPoint:'scatter',targets:[{format:'rgba16float',writeMask:7,blend:{color:mix,alpha:mix}}]}}));
    }
    return variants.get(samples);
  }
  const data=new Float32Array(offset+maximum*stride);
  const buffer=device.createBuffer({label,size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const sampler=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',
    magFilter:'linear',minFilter:'linear'});
  const grain=grainMap(device);
  const pos=new Vector3(),eye=new Vector3(),contacts=[];
  const stats={dust:0,lights:0,hooves:0,wheels:0};
  let count=0,group,previous;
  function put(camera,rx,ry,rz,age,seed,r,g,b,alpha){
    if(count>=maximum||alpha<.0001)return false;
    eye.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    const k=camera.projectionMatrix.elements,radius=Math.max(rx,ry,rz);
    if(eye.z>-camera.near||Math.abs(eye.x)*k[0]>-eye.z+radius*(1+k[0])
      ||Math.abs(eye.y)*k[5]>-eye.z+radius*(1+k[5]))return false;
    const i=offset+stride*count++;
    data[i]=eye.x;data[i+1]=eye.y;data[i+2]=eye.z;data[i+3]=seed;
    data[i+4]=rx;data[i+5]=ry;data[i+6]=rz;data[i+7]=age;
    data[i+8]=r;data[i+9]=g;data[i+10]=b;data[i+11]=alpha;
    return true;
  }
  function update(on,camera,time,hour){
    count=stats.dust=stats.lights=stats.hooves=stats.wheels=0;
    if(!on)return;
    const tone=tones[hour];
    if(world.streetLife?.active){
      sampleDust111(time,contacts);
      for(const c of contacts){
        const age=c.age,hoof=c.kind==='hoof',seed=c.seed;
        const variation=.93+.16*Math.sin(seed*2.734);
        pos.copy(along).multiplyScalar(c.s-.256*age).addScaledVector(across,c.t+.157*age);
        pos.y=c.h+.024+age*(hoof ? .165:.1)*variation;
        const dist=camera.position.distanceToSquared(pos);
        if(dist>1296)continue;
        const side=(hoof ? .113:.079)+age*(hoof ? .313:.214);
        const lift=(hoof ? .065:.05)+age*(hoof ? .181:.132);
        const opacity=(hoof ? .325:.214)*c.weight*smoothstep(age,0,.055)*(1-smoothstep(age,.095,1.62))
          /(1+.86*age)*(1-smoothstep(dist,324,1296))*smoothstep(dist,.04,.55);
        if(put(camera,side*variation,lift,side*1.19,age,seed%137,...tone,opacity)){
          stats.dust++;
          if(hoof)stats.hooves++;else stats.wheels++;
        }
      }
    }
    const night=hour==='night';
    if(!night&&hour!=='evening')return;
    for(let i=0;i<lights.length;i++){
      pos.copy(lights[i]);
      const dist=camera.position.distanceToSquared(pos);
      if(dist>2304)continue;
      const street=i<7&&i!==5,r=street?1.32:.87;
      const level=(night ? .066:.037)*(1-smoothstep(dist,625,2304))*smoothstep(dist,.36,2.25);
      if(put(camera,r,r*1.09,r,-1,0,1,.562,.221,level))stats.lights++;
    }
  }
  function render(encoder,color,depth,camera,size,jitter){
    if(!count)return;
    const pipeline=getPipeline(world.tonePass.settings.samples);
    if(depth!==previous){
      group=device.createBindGroup({label,layout:pipeline.getBindGroupLayout(0),
        entries:[{buffer},depth,grain,sampler].map((resource,binding)=>({binding,resource}))});
      previous=depth;
    }
    const m=camera.projectionMatrix.elements;
    data[0]=camera.near;data[1]=camera.far;data[2]=1/m[0];data[3]=1/m[5];
    data[4]=jitter?2*jitter.x/size.x:0;data[5]=jitter?2*jitter.y/size.y:0;
    data[6]=1/size.x;data[7]=1/size.y;
    camera.matrixWorld.toArray(data,8);
    device.queue.writeBuffer(buffer,0,data,0,offset+count*stride);
    const pass=encoder.beginRenderPass({label,colorAttachments:[{view:color,loadOp:'load',storeOp:'store'}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(6,count);pass.end();
  }
  return {render,update,stats};
}
