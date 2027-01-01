import { projection, screenPass, target } from './screen.js';

// Same metre-space contact light as WebGL. Reversed depth, origin at upper
// left. In this local space +y points down, so the cross product faces +z.
export const contactSpace=/* wgsl */`
fn reconstruct(pixel:vec2i)->vec3f {
  let res=textureDimensions(depth);
  let point=clamp(pixel,vec2i(0),vec2i(res)-1);
  let z=linearDepth(textureLoad(depth,point,0));
  return vec3f(((vec2f(point)+.5)*2./vec2f(res)-1.)*p.view.zw,-1.)*z;
}
fn slope(centre:vec3f,px:vec2i,axis:vec2i)->vec3f {
  let a=centre-reconstruct(px-axis);
  let b=reconstruct(px+axis)-centre;
  if(dot(a,a)<1.e-14){return b;}
  if(dot(b,b)<1.e-14){return a;}
  return select(b,a,abs(a.z)<abs(b.z));
}
`;

const contact=(samples,taps)=>/* wgsl */`
struct Params {range:vec4f,view:vec4f,air:vec4f};
@group(0) @binding(0) var<uniform> p:Params;
${projection(samples)}
${contactSpace}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec2f {
  let px=min(vec2i(frag.xy*2.),vec2i(textureDimensions(depth))-1);
  let origin=reconstruct(px);
  let d=-origin.z;
  if(d>85.){return vec2f(0.,d);}
  let n=cross(slope(origin,px,vec2i(1,0)),slope(origin,px,vec2i(0,1)));
  let normal=n*inverseSqrt(max(1.e-18,dot(n,n)));
  let hash=fract(52.982*fract(dot(frag.xy,vec2f(.06711056,.00583715))));
  let angle=6.2831853*hash;
  var dir=vec2f(cos(angle),sin(angle));
  let turn=mat2x2f(-.737369,.675490,-.675490,-.737369);
  let radius=.76;
  let pixelRadius=clamp(radius*f32(textureDimensions(depth).y)*.5/(d*p.view.w),3.,112.);
  let bias=.002+.75*d*d/(16777216.*p.view.x);
  var sum=0.;
  for(var i=0;i<${taps};i++){
    let t=(f32(i)+.55+.38*hash)/${taps}.;
    let offset=reconstruct(px+vec2i(round(dir*max(1.55,(.15*t+.85*t*t)*pixelRadius))))-origin;
    let r2=dot(offset,offset);
    let angleWeight=(dot(offset,normal)-bias)*inverseSqrt(max(r2,1.e-7));
    let weight=max(0.,1.-r2/(radius*radius));
    sum+=max(0.,angleWeight-.055)*weight*weight;
    dir=turn*dir;
  }
  return vec2f(sum*(3.55/${taps}.)*(1.-smoothstep(42.,85.,d)),d);
}`;

const denoise=colour=>{
  const signal=colour?'rgb':'x',distance=colour?'w':'y',type=colour?'vec4f':'vec2f';
  return /* wgsl */`
@group(0) @binding(0) var raw:texture_2d<f32>;
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) ${type} {
  let px=vec2i(frag.xy);
  let centre=textureLoad(raw,px,0).${colour?'xyzw':'xy'};
  if(centre.${distance}>85.){return centre;}
  let last=vec2i(textureDimensions(raw))-1;
  let invRange=1./(.035+centre.${distance}*.019);
  var sum=${colour?'vec3f(0.)':'0.'};
  var weights=0.;
  for(var y=-2;y<=2;y++){for(var x=-2;x<=2;x++){
    let entry=textureLoad(raw,clamp(px+vec2i(x,y),vec2i(0),last),0).${colour?'xyzw':'xy'};
    let r=(centre.${distance}-entry.${distance})*invRange;
    let w=exp2(-f32(x*x+y*y)*.38-r*r*3.);
    sum+=entry.${signal}*w;
    weights+=w;
  }}
  return ${type}(sum/max(weights,1.e-6),centre.${distance});
}`;
};

export const finishLight=/* wgsl */`
@group(0) @binding(5) var contactTexture:texture_2d<f32>;
fn shadeContact(color:vec3f,frag:vec2f,d:f32)->vec3f{
  if(d>=85.){return color;}
  let coord=frag*.5-.75;
  let px=vec2i(floor(coord));
  let f=fract(coord);
  let last=vec2i(textureDimensions(contactTexture))-1;
  let width=.032+.012*d;
  var sum=0.;
  var total=0.;
  for(var y=0;y<=1;y++){for(var x=0;x<=1;x++){
    let coverage=select(1.-f.x,f.x,x==1)*select(1.-f.y,f.y,y==1);
    let entry=textureLoad(contactTexture,clamp(px+vec2i(x,y),vec2i(0),last),0).xy;
    let delta=(entry.y-d)/width;
    let w=(coverage+.0125)/(1.+delta*delta);
    sum+=entry.x*w;
    total+=w;
  }}
  let ao=sum/(total+.0125);
  if(p.air.z>0.){return vec3f(1.-ao);}
  let ambient=mix(1.,.57,smoothstep(.35,1.67,dot(color,vec3f(.21,.72,.07))));
  return color*exp(-min(1.24,p.air.y*ao*ambient)*vec3f(.96,1.,1.03));
}
`;

export class GPUContact {
  constructor(device,samples,taps=20,indirect=null){
    this.device=device;
    this.indirect=indirect;
    this.format=indirect?'rgba16float':'rg16float';
    this.finish=indirect?.finish??finishLight;
    const label=indirect?'B01 · horizon light':'B01 · contact';
    this.contact=screenPass(device,label,indirect?.shader??contact(samples,taps),this.format);
    this.denoise=screenPass(device,'B01 · bilateral',denoise(!!indirect),this.format);
    this.ready=Promise.all([this.contact.ready,this.denoise.ready]);
  }
  bind(size,params,z,hdr){
    this.raw?.dispose();
    this.smooth?.dispose();
    this.raw=target(this.device,'B01 contact',size.x/2,size.y/2,this.format);
    this.smooth=target(this.device,'B01 filtered',size.x/2,size.y/2,this.format);
    this.contact.bind(params,z,...(this.indirect?.bounce?[hdr]:[]));
    this.denoise.bind(this.raw.view);
    return this.smooth.view;
  }
  render(encoder){
    this.contact.draw(encoder,this.raw.view);
    this.denoise.draw(encoder,this.smooth.view);
  }
}
