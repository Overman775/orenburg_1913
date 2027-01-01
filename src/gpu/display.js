import { DepthTexture, FloatType, HalfFloatType, RenderTarget, Vector2 } from 'three';
import { lutExposure } from '../agx-lut.js';

import { projection, screenPass } from './screen.js';
import { GPUContact } from './contact.js';
import { indirectLight } from './indirect.js';

import { GPUOptics, writeOptics } from './art.js';
import { params as schema, filmFinish, print } from './art-shaders.js';
import { maxMovers } from '../optics-state.js';

const lightStep=contact=>`
  if(z>0.){
    ${contact?'scene=shadeContact(scene,frag.xy,linearDepth(z));':''}
    let dist=length(vec3f((uv*2.-1.)*p.view.zw,1.))*linearDepth(z);
    let fog=1.-exp(-p.air.x*(.00072*max(0.,dist-16.)+.18*smoothstep(210.,410.,dist)));
    scene=mix(scene,p.mist.rgb,fog);
  }
`;

const daylight=(samples,contact)=>`
${schema}
@group(0) @binding(0) var hdr:texture_2d<f32>;
${projection(samples)}
@group(0) @binding(2) var<uniform> p:Params;
${contact?contact.replace('@binding(5)','@binding(3)'):''}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let px=vec2i(frag.xy);
  let uv=frag.xy/vec2f(textureDimensions(hdr));
  let z=textureLoad(depth,px,0);
  let raw=textureLoad(hdr,px,0);
  var scene=raw.rgb;
  ${lightStep(contact)}
  return vec4f(scene,raw.a);
}`;

const baseShader=(samples,contact,art)=>`
${schema}
@group(0) @binding(0) var hdr:texture_2d<f32>;
${projection(samples)}
@group(0) @binding(2) var cube:texture_3d<f32>;
@group(0) @binding(3) var smoothSampler:sampler;
@group(0) @binding(4) var<uniform> p:Params;
${contact||''}
${art?.full?filmFinish(contact,art.ssr):''}
${art?print:''}
fn display(c:vec3f)->vec3f {
  return select(c*12.92,1.055*pow(max(vec3f(0.),c),vec3f(1./2.4))-.055,c>vec3f(.0031308));
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let px=vec2i(frag.xy);
  let uv=frag.xy/vec2f(textureDimensions(hdr));
  let z=textureLoad(depth,${art?.full?'pixelAt(uv)':'px'},0);
  var scene=textureLoad(hdr,px,0).rgb;
  ${art?.full?'scene=opticalLight(scene,uv,linearDepth(z));':lightStep(contact)}
  // Give the darkest moonlit surfaces a longer toe while leaving the
  // actual bright lamps, illuminated curtains and the daytime plate alone.
  let y=dot(scene,vec3f(.2126,.7152,.0722));
  scene*=1.+p.mist.w*1.64/(1.+125.*y);
  let logColor=(log2(max(scene*p.range.w,vec3f(p.range.z)))-p.range.x)*p.range.y;
  let grid=vec3f(textureDimensions(cube));
  let at=(saturate(logColor)*(grid-1.)+.5)/grid;
  let srgb=display(textureSampleLevel(cube,smoothSampler,at,0.).rgb);
  return vec4f(${art?'printColour(srgb,uv,frag.xy)':'srgb'},1.);
}`;

export class GPUDisplay {
  constructor(renderer,lut,exposure,post) {
    this.renderer=renderer;
    const device=this.device=renderer.backend.device;
    this.size=new Vector2();
    this.display=new Vector2();
    const samples=(post.samples??4)>=4?4:0;
    this.target=new RenderTarget(1,1,{samples,type:HalfFloatType,depthTexture:new DepthTexture(1,1,FloatType),depthBuffer:true,stencilBuffer:false});
    const gain=lutExposure(lut,exposure);
    this.settings={size:lut.size,samples,exposureEV:exposure??lut.exposureEV,gain,occlusion:post.occlusion??0,haze:post.haze??0};
    this.state=post.optics;
    this.params=new Float32Array(76+16*maxMovers+12);
    this.params.set([lut.log2Min,1/(lut.log2Max-lut.log2Min),lut.floor,gain]);
    this.params.set([this.settings.haze,this.settings.occlusion,Number(!!post.inspect)],8);
    this.values=device.createBuffer({size:this.params.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
    const size=[lut.size,lut.size,lut.size];
    this.cube=device.createTexture({label:'AgX 48',dimension:'3d',size,format:'rgba16float',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    device.queue.writeTexture({texture:this.cube},lut.data,{bytesPerRow:lut.size*8,rowsPerImage:lut.size},size);
    this.context=renderer.getContext();
    const format=this.context.getConfiguration?.()?.format??navigator.gpu.getPreferredCanvasFormat();
    if(this.settings.occlusion>0){
      const advanced=this.state?.tier==='ultra'&&!this.state.omit.includes('indirect');
      const pass=advanced?indirectLight(samples,this.state.omit):null;
      this.contact=new GPUContact(device,samples,post.taps,pass);
      this.settings.ambient=pass?'horizon':'spiral';
      this.settings.contact=!!pass?.shadows;
      this.settings.bounce=!!pass?.bounce;
    }
    const finish=this.contact?.finish;
    this.output=screenPass(device,'AgX and aerial perspective',baseShader(samples,finish),format);
    if(this.state){
      this.art=screenPass(device,'B01 · summer print',baseShader(samples,!this.state.full&&finish,this.state),format);
      if(this.state.full){
        const lit=screenPass(device,'B01 · daylight',daylight(samples,finish));
        this.optics=new GPUOptics(device,samples,this.state,this.art,lit);
      }
    }
    this.ready=Promise.all([this.output.ready,this.contact?.ready,this.art?.ready,this.optics?.ready]);
  }
  dispose(){
    this.target.dispose();
    this.optics?.dispose();
    this.contact?.raw?.dispose();
    this.contact?.smooth?.dispose();
    this.values.destroy();
    this.cube.destroy();
  }
  metrics(){
    return this.state?{...this.state.metrics(),panes:this.optics?.panes?.count??0,
      taau:this.settings.renderScale<1,raster:this.settings.raster,
      ambient:this.settings.ambient??'off',contact:!!this.settings.contact,bounce:!!this.settings.bounce}:null;
  }
  render(scene,camera,world){
    const {renderer,device,target,params}=this;
    const scale=this.state?.active && this.state.upscale ? world.renderScale??1:1;
    renderer.getDrawingBufferSize(this.display);
    this.size.copy(this.display).multiplyScalar(scale).round().max({x:1,y:1});
    this.settings.renderScale=scale;
    this.settings.raster=[this.size.x,this.size.y];
    target.setSize(this.size.x,this.size.y);
    const auto=renderer.info.autoReset;
    renderer.info.autoReset=false;
    const shifted=this.state?.begin(world,camera,this.size);
    try{
      renderer.info.reset();
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      if(shifted)this.optics.maskGlass(renderer,camera,world,this.size);
    }finally{
      if(shifted)this.state.restore(camera);
      renderer.setRenderTarget(null);
      renderer.info.autoReset=auto;
    }
    const color=renderer.backend.get(target.texture).texture;
    const z=renderer.backend.get(target.depthTexture).texture;
    if(this.color!==color || this.z!==z){
      this.color=color;this.z=z;
      this.settings.depth=[z.format,z.sampleCount];
      this.settings.reversed=camera.reversedDepth;
      const resources=[color.createView(),z.createView(),this.cube.createView(),this.sampler,{buffer:this.values}];
      if(this.contact)resources.push(this.contact.bind(this.size,resources[4],resources[1],resources[0]));
      this.resources=resources;
      this.output.bind(...resources);
      if(this.art&&!this.optics)this.art.bind(...resources);
    }
    params.set([camera.near,camera.far,1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]],4);
    if(shifted)this.optics.bind(world,this.resources,this.size,this.display);
    writeOptics(params,this.state,world);
    const period=world.lightProfile;
    if(this.contact?.indirect){
      if(!shifted){
        world.solar.direction.toArray(params,20);
        camera.matrixWorld.toArray(params,28);
      }
      params[11]=Math.min(1,world.sun.intensity*.3)*(1-period.sky[2]);
    }
    params[8]=this.settings.haze*period.air;
    params.set(period.fog,params.length-12);
    params[params.length-9]=period.sky[2];
    params.set(period.beam,params.length-8);
    params[params.length-5]=period.sky[3];
    if(shifted&&this.state.taa){
      params[params.length-4]=this.state.jitter.x;
      params[params.length-3]=-this.state.jitter.y;
    }
    device.queue.writeBuffer(this.values,0,params);
    const encoder=device.createCommandEncoder({label:'Orenburg output'});
    world.summer?.scatter(encoder,this.resources[0],this.resources[1],camera,this.size,shifted&&this.state.taa?this.state.jitter:null);
    this.contact?.render(encoder);
    const view=this.context.getCurrentTexture().createView();
    if(shifted)this.optics.render(encoder,view);
    else (this.state?.active?this.art:this.output).draw(encoder,view);
    device.queue.submit([encoder.finish()]);
    if(shifted)this.state.end();
  }
}
