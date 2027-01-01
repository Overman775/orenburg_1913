import { DoubleSide, HalfFloatType, RenderTarget } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { normalView, positionView, vec4 } from 'three/tsl';
import { ReflectionPanes } from '../reflection-panes.js';
import { target, screenPass } from './screen.js';
import { glow, reflections, spreadLight, temporal } from './art-shaders.js';

function glassMaterial(){
  const m=new NodeMaterial();
  m.name='B01 · vitrine depth';
  m.side=DoubleSide;
  m.fragmentNode=vec4(normalView.normalize(),positionView.z.negate());
  return m;
}

// Bind groups are cached per physical attachment and history index. Camera
// cuts invalidate the sample count, not the textures and pipeline layouts.
export class GPUOptics {
  constructor(device,samples,state,output,lit){
    this.device=device;
    this.state=state;
    this.output=output;
    this.lighting=lit;
    this.allocations=[];
    if(state.taa){
      this.aa=screenPass(device,'B01 · temporal',temporal(samples,state.tier==='balanced',state.inspect==='actors'));
    }
    if(state.ssr){
      this.mask=new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:true});
      this.reflect=screenPass(device,'B01 · reflections',reflections(samples));
    }
    this.glow=screenPass(device,'B01 · sun volume',glow(samples,state.tier==='ultra'?32:state.tier==='high'?24:12,state.sun));
    this.far=screenPass(device,'B01 · wide glow',spreadLight);
    this.compare=device.createSampler({compare:'greater-equal',minFilter:'linear',magFilter:'linear'});
    this.ready=Promise.all([this.lighting.ready,this.aa?.ready,this.glow.ready,this.far.ready,this.reflect?.ready]);
  }
  maskGlass(renderer,camera,world,size){
    if(!this.mask)return;
    this.panes??=new ReflectionPanes(world.model,glassMaterial());
    this.panes.render(renderer,camera,this.mask,size);
  }
  bind(world,resources,size,display){
    const texture=tex=>world.renderer.backend.get(tex).texture;
    const mask=this.mask?texture(this.mask.texture):null;
    const shadow=this.state.sun?texture(world.sun.shadow.map.depthTexture):null;
    if(this.resources===resources&&this.maskTexture===mask&&this.shadow===shadow&&
       this.width===display.x&&this.height===display.y)return;
    this.width=display.x;this.height=display.y;
    this.resources=resources;
    this.maskTexture=mask;
    this.shadow=shadow;
    this.next=0;
    for(const item of this.allocations)item.dispose();
    this.allocations.length=0;
    const make=(label,scale,extent=size)=>{
      const rt=target(this.device,label,extent.x/scale,extent.y/scale);
      this.allocations.push(rt);
      return rt.view;
    };
    const [raw,depth,,sampler,params]=resources;
    this.lighting.bind(raw,depth,...resources.slice(4));
    const hdr=this.lit=make('Daylight HDR',1);
    const shadowViews=shadow?[shadow.createView(),this.compare]:[];
    const panes=mask?.createView();
    this.light=make('Sunlit dust',4);
    this.wide=make('Veil',16);
    this.hits=panes?make('Vitrines',2):null;
    this.far.bind(this.light,sampler);
    const pair=this.aa?[make('History A',1,display),make('History B',1,display)]:[hdr];
    this.groups=pair.map((plate,index)=>({
      plate,
      aa:this.aa?.bindings(params,depth,hdr,sampler,pair[1-index]),
      glow:this.glow.bindings(params,depth,plate,sampler,...shadowViews),
      hits:this.reflect?.bindings(params,depth,plate,sampler,panes),
      output:this.output.bindings(plate,...resources.slice(1,5),this.light,this.wide,...(panes?[panes,this.hits]:[])),
    }));
  }
  dispose(){
    for(const texture of this.allocations)texture.dispose();
    this.allocations.length=0;
    this.mask?.dispose();
    this.panes?.scene.traverse(mesh=>{
      if(mesh.isMesh){mesh.geometry.dispose();mesh.material.dispose();}
    });
  }
  render(encoder,view){
    this.lighting.draw(encoder,this.lit);
    const group=this.groups[this.next];
    if(this.aa)this.aa.draw(encoder,group.plate,group.aa);
    if(this.reflect)this.reflect.draw(encoder,this.hits,group.hits);
    this.glow.draw(encoder,this.light,group.glow);
    this.far.draw(encoder,this.wide);
    this.output.draw(encoder,view,group.output);
    if(this.aa)this.next=1-this.next;
  }
}

export function writeOptics(params,state,world){
  if(!state||!state.active){params[12]=0;return;}
  const inspect=['','ssr','rays','bloom','actors'].indexOf(state.inspect);
  params.set([state.weight,Math.floor(world.animationTime*18)%83,state.turn*state.weight,+state.grade],12);
  params.set([+state.bloom,+state.sun,+state.grain,Math.max(0,inspect)],16);
  if(!state.full)return;
  world.solar.direction.toArray(params,20);
  params[23]=world.animationTime;
  params[24]=state.age;
  params[25]=state.parallax;
  params[26]=+state.moving;
  state.eye.toArray(params,28);
  state.prevClip.toArray(params,44);
  world.sun.shadow.matrix.toArray(params,60);
  state.motion();
  params.set(state.movements,76);
}
