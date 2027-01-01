import { maxMovers, motionBase } from '../optics-state.js';
import { fromLocal } from '../coordinates.js';
import { nightLamps as streetLamps } from '../window-field.js';
import { projection } from './screen.js';

export const params=/* wgsl */`
struct Params{
  range:vec4f,view:vec4f,air:vec4f,film:vec4f,effects:vec4f,solar:vec4f,frame:vec4f,
  eye:mat4x4f,lastClip:mat4x4f,sunlight:mat4x4f,before:array<mat4x4f,${maxMovers}>,mist:vec4f,scatter:vec4f,subpixel:vec4f
};
`;
const space=/* wgsl */`
fn sight(st:vec2f)->vec3f {
  return vec3f((st*2.-1.)*vec2f(1.,-1.)*p.view.zw,-1.);
}
fn pixelAt(st:vec2f)->vec2i {
  let sz=textureDimensions(depth);
  return clamp(vec2i(st*vec2f(sz)),vec2i(0),vec2i(sz)-1);
}
fn depthAt(st:vec2f)->f32 {
  return linearDepth(textureLoad(depth,pixelAt(st),0));
}
`;

const camera=samples=>/* wgsl */`
${params}
@group(0) @binding(0) var<uniform> p:Params;
${projection(samples)}
${space}
@group(0) @binding(2) var plate:texture_2d<f32>;
@group(0) @binding(3) var smoothSampler:sampler;
`;

export const temporal=(samples,light,actors=false)=>/* wgsl */`
${camera(samples)}
@group(0) @binding(4) var previous:texture_2d<f32>;
fn packHdr(rgb:vec3f)->vec3f{
  let y=dot(rgb,vec3f(.25,.5,.25));
  return vec3f(y,(rgb.r-rgb.b)*.5,rgb.g-y)/(1.+y);
}
fn unpackHdr(c:vec3f)->vec3f{
  return max(vec3f(0.),vec3f(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z)/max(.001,1.-c.x));
}
fn readPrevious(st:vec2f)->vec3f{
  return textureSampleLevel(previous,smoothSampler,st,0.).rgb;
}
fn historyAt(uv:vec2f,res:vec2f)->vec3f{
  ${light?'return readPrevious(uv);':`
  let point=uv*res;
  let mid=floor(point-.5)+.5;
  let t=point-mid;
  let a=t*(-.5+t*(1.-.5*t));
  let b=1.+t*t*(-2.5+1.5*t);
  let c=t*(.5+t*(2.-1.5*t));
  let d=.5*t*t*(t-1.);
  let m=b+c;
  let centre=(mid+c/m)/res;
  let lo=(mid-1.)/res;
  let hi=(mid+2.)/res;
  var rgb=readPrevious(centre)*m.x*m.y;
  rgb+=readPrevious(vec2f(lo.x,centre.y))*a.x*m.y;
  rgb+=readPrevious(vec2f(hi.x,centre.y))*d.x*m.y;
  rgb+=readPrevious(vec2f(centre.x,lo.y))*m.x*a.y;
  rgb+=readPrevious(vec2f(centre.x,hi.y))*m.x*d.y;
  return max(vec3f(0.),rgb/(m.x+m.y-m.x*m.y));`}
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f{
  // Reproject in output pixels. Read the jittered depth and the categorical
  // performer ID from one raster sample. Only colour may be interpolated.
  let res=vec2f(textureDimensions(plate));
  let outputSize=vec2f(textureDimensions(previous));
  let upscale=any(outputSize!=res);
  let uv=frag.xy/outputSize;
  let samplePoint=uv*res+select(vec2f(0.),p.subpixel.xy,upscale);
  let px=clamp(vec2i(samplePoint),vec2i(0),vec2i(res)-1);
  var here=textureLoad(plate,px,0);
  if(upscale){here=vec4f(textureSampleLevel(plate,smoothSampler,samplePoint/res,0.).rgb,here.a);}
  let z=linearDepth(textureLoad(depth,px,0));
  let actor=here.a>1.05;
  let moving=actor && p.frame.z>.5;
  let base=vec4f(here.rgb,select(z,-z,actor));
  if(${actors}){return vec4f(select(vec3f(0.),vec3f(1.,.09,.012),actor),z);}
  let age=p.frame.x;
  if(age<.5){return base;}
  var world=p.eye*vec4f(sight(uv)*z,1.);
  if(moving){
    if(here.a<${motionBase-.25}){return base;}
    let slot=clamp(i32(round(here.a))-${motionBase},0,${maxMovers-1});
    world=p.before[slot]*world;
  }
  let clip=p.lastClip*world;
  if(clip.w<=0.){return base;}
  let last=clip.xy/clip.w*vec2f(.5,-.5)+.5;
  if(any(last<vec2f(0.))||any(last>=vec2f(1.))){return base;}
  let recorded=textureLoad(previous,vec2i(last*outputSize),0).a;
  if(p.frame.z>.5 && (recorded<0.)!=actor){return base;}
  let prior=abs(recorded);
  let err=abs(prior-clip.w)/(.035+.009*z);
  let separation=p.frame.y*abs(1./max(.01,prior)-1./clip.w);
  let trust=1.-smoothstep(.75,2.6,err)*select(smoothstep(.08,1.25,separation),1.,moving);
  if(trust<.001){return base;}
  var lo=vec3f(2.);
  var hi=vec3f(-2.);
  var sum=vec3f(0.);
  var sq=vec3f(0.);
  var spatial=vec3f(0.);
  var total=0.;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
    let i=clamp(px+vec2i(x,y),vec2i(0),vec2i(res)-1);
    let q=packHdr(textureLoad(plate,i,0).rgb);
    lo=min(lo,q);hi=max(hi,q);sum+=q;sq+=q*q;
    if(upscale){
      // Sharper than a bilinear stretch. Reuse the colour-clipping window
      // to reconstruct the current sample with a bounded cubic filter.
      let dx=abs(vec2f(px+vec2i(x,y))+.5-samplePoint);
      let f=select(.5*(1.-dx)*(2.-dx)*(2.-dx),1.+dx*dx*(1.5*dx-2.5),dx<vec2f(1.));
      let w=f.x*f.y;
      spatial+=q*w;
      total+=w;
    }
  }}
  let mean=sum/9.;
  let spread=sqrt(max(vec3f(0.),sq/9.-mean*mean))*select(1.68,1.03,moving);
  let past=packHdr(historyAt(last,outputSize));
  var now=packHdr(here.rgb);
  if(upscale){now=clamp(spatial/max(.001,total),lo,hi);}
  var bounded=clamp(past,max(lo,mean-spread),min(hi,mean+spread));
  let speed=length((last-uv)*res);
  let contrast=abs(past.x-now.x);
  var mixWeight=mix(.91,.67,smoothstep(.28,10.,speed));
  let stable=(1.-smoothstep(.01,.32,speed))*(1.-smoothstep(.02,.7,separation));
  if(moving){mixWeight=.42*(1.-.8*smoothstep(.01,.12,contrast));}
  else{
    bounded=mix(bounded,past,stable*mix(.96,.21,p.frame.z));
    mixWeight=mix(mixWeight,mix(.97,.89,p.frame.z),stable)*(1.-.18*smoothstep(.04,.24,abs(bounded.x-past.x)));
  }
  if(upscale&&!moving){
    // A history pixel deserves more trust when this frame's jitter missed
    // its centre. Bias toward new data on a disocclusion or a moving arm.
    let offset=vec2f(px)+.5-samplePoint;
    let quality=exp2(-4.4*dot(offset,offset));
    mixWeight=mix(.962,mixWeight-.085,quality);
  }
  mixWeight=min(mixWeight,age/(age+1.))*trust;
  var blended=mix(now,bounded,mixWeight);
  if(!moving){blended=mix(clamp(blended+.019*(blended-mean),lo,hi),blended,stable);}
  if(upscale&&!moving){blended=clamp(blended+.07*(blended-mean),lo,hi);}
  return vec4f(unpackHdr(blended),base.a);
}
`;

const worldLamps=streetLamps.map(([s,t,y,strength])=>'vec4f('+
  [...fromLocal(s,t,y).toArray(),strength].map(x=>x.toFixed(6)).join(',')+')').join(',\n');
export const glow=(samples,taps,volume)=>/* wgsl */`
${camera(samples)}
${volume?`
@group(0) @binding(4) var sunDepth:texture_depth_2d;
@group(0) @binding(5) var compareLight:sampler_comparison;
fn illuminated(ray:vec3f,distanceZ:f32,frag:vec2f)->f32{
  if(p.scatter.x<.001){return 0.;}
  let d=min(38.,max(0.,distanceZ*length(ray)-.065));
  let dir=normalize((p.eye*vec4f(ray,0.)).xyz);
  let mu=dot(dir,p.solar.xyz);
  // Forward scatter rises near the sun. Off-axis façades retain their
  // contrast. Close cover and leaves break up the actual light integral.
  let forward=saturate(mu);
  let phase=.125+.62*smoothstep(.04,.965,mu)+.47*pow(forward,9.)+2.62*pow(forward,23.);
  let start=(p.sunlight*p.eye[3]).xyz;
  let travel=(p.sunlight*vec4f(dir*d,0.)).xyz;
  let r=fract(52.982*fract(dot(frag,vec2f(.06711056,.00583715))));
  var integral=0.;
  for(var i=0;i<${taps};i++){
    let u=(f32(i)+.18+.64*r)/${taps}.;
    let q=start+travel*u;
    var lit=textureSampleCompareLevel(sunDepth,compareLight,vec2f(q.x,1.-q.y),q.z);
    if(any(q<vec3f(0.))||any(q>vec3f(1.))){lit=1.;}
    let point=p.eye[3].xyz+dir*(d*u);
    let dust=sin(dot(point,vec3f(.74,.40,.29))-.32*p.solar.w)*sin(dot(point,vec3f(.29,.83,-.37))+.14*p.solar.w);
    integral+=lit*(1.+.16*dust);
  }
  return phase*(1.-exp(-d*.069))*integral/${taps}.;
}
`:''}
// Thin airborne haze around the opal globes. Project the centre
// and test its depth. A lamp behind a wall must not light up the lens.
fn lampAir(uv:vec2f)->vec3f{
  if(p.scatter.w<.01){return vec3f(0.);}
  let lamps=array<vec4f,${streetLamps.length}>(${worldLamps});
  let v=sight(uv);
  let d=normalize((p.eye*vec4f(v,0.)).xyz);
  let distanceToSurface=depthAt(uv)*length(v);
  var intensity=0.;
  for(var i=0;i<${streetLamps.length};i++){
    let at=lamps[i].xyz-p.eye[3].xyz;
    let z=-dot(p.eye[2].xyz,at);
    if(z<.12||z>110.){continue;}
    let radius=length(cross(at,d));
    if(radius>3.1||dot(at,d)<=.0){continue;}
    let screen=.5+vec2f(dot(at,p.eye[0].xyz),-dot(at,p.eye[1].xyz))/(p.view.zw*z*2.);
    let view=smoothstep(-.024,.031,min(min(screen.x,screen.y),min(1.-screen.x,1.-screen.y)));
    let visible=smoothstep(z-.55,z-.22,depthAt(screen));
    let free=smoothstep(length(at)-1.25,length(at)-.32,distanceToSurface);
    let a=radius/max(.44,sqrt(lamps[i].w));
    let halo=3.2*exp(-3.75*a)+.31*exp(-1.33*a);
    intensity+=visible*view*free*halo*(1.-smoothstep(66.,110.,z));
  }
  return vec3f(1.,.554,.24)*(intensity*p.scatter.w);
}
fn bright(st:vec2f)->vec3f{
  let c=textureSampleLevel(plate,smoothSampler,st,0.).rgb;
  let l=dot(c,vec3f(.245,.685,.07));
  let peak=max(c.r,max(c.g,c.b));
  let sky=smoothstep(140.,310.,depthAt(st));
  let k=smoothstep(.78,2.24,mix(l,peak,.34)*(1.+p.mist.w*.76))*mix(1.,.22,sky);
  return c*(k/(1.+l*.15));
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f{
  let uv=frag.xy/ceil(vec2f(textureDimensions(depth))*.25);
  let texel=1./vec2f(textureDimensions(plate));
  let rgb=.25*(bright(uv+texel)+bright(uv-texel)+bright(uv+vec2f(texel.x,-texel.y))+bright(uv+vec2f(-texel.x,texel.y)));
  return vec4f(rgb+lampAir(uv),${volume?'illuminated(sight(uv),depthAt(uv),frag.xy)':'0.'});
}
`;

export const spreadLight=/* wgsl */`
@group(0) @binding(0) var light:texture_2d<f32>;
@group(0) @binding(1) var smoothSampler:sampler;
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let uv=frag.xy/ceil(vec2f(textureDimensions(light))*.25);
  let t=1.55/vec2f(textureDimensions(light));
  var sum=vec4f(0.);
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
    sum+=textureSampleLevel(light,smoothSampler,uv+t*vec2f(f32(x),f32(y)),0.)*f32((2-abs(x))*(2-abs(y)));
  }}
  return sum/16.;
}
`;

export const reflections=samples=>/* wgsl */`
${camera(samples)}
@group(0) @binding(4) var glass:texture_2d<f32>;
fn projectRay(point:vec3f)->vec2f{
  return .5+point.xy*vec2f(1.,-1.)/(-2.*point.z*p.view.zw);
}
fn difference(point:vec3f)->f32 {
  return -point.z-depthAt(projectRay(point));
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let st=frag.xy/ceil(vec2f(textureDimensions(depth))*.5);
  let pane=textureLoad(glass,pixelAt(st),0);
  if(pane.a<.10||pane.a>36.||depthAt(st)<pane.a-.012){return vec4f(0.);}
  let v=sight(st);
  let point=v*pane.a;
  let n=normalize(pane.xyz);
  let dir=reflect(normalize(v),n);
  var a=.06;
  for(var j=0;j<26;j++){
    let k=f32(j);
    var b=.17+.108*k+.047*k*k;
    let test=point+dir*b;
    if(test.z>-.08){return vec4f(0.);}
    var uv=projectRay(test);
    if(any(uv<vec2f(0.))||any(uv>vec2f(1.))){return vec4f(0.);}
    if(difference(test)>=0.){
      for(var i=0;i<5;i++){
        let h=.5*(a+b);
        if(difference(point+dir*h)<0.){a=h;}else{b=h;}
      }
      let hit=point+dir*b;
      uv=projectRay(hit);
      let dz=abs(difference(hit));
      let edge=min(uv,1.-uv);
      var confidence=smoothstep(.004,.115,min(edge.x,edge.y))*(1.-smoothstep(.04,.16-.013*hit.z,dz));
      confidence*=smoothstep(.19,.54,b)*(1.-smoothstep(22.,32.,b))*(1.-smoothstep(19.,36.,pane.a));
      let grazing=1.-saturate(abs(dot(normalize(v),n)));
      let fresnel=.115+.28*grazing*grazing;
      return vec4f(textureSampleLevel(plate,smoothSampler,uv,0.).rgb,confidence*fresnel);
    }
    a=b;
  }
  return vec4f(0.);
}
`;

export const filmFinish=(contact,ssr)=>/* wgsl */`
${space}
@group(0) @binding(${contact?6:5}) var fineLight:texture_2d<f32>;
@group(0) @binding(${contact?7:6}) var wideLight:texture_2d<f32>;
${ssr?`
@group(0) @binding(${contact?8:7}) var glass:texture_2d<f32>;
@group(0) @binding(${contact?9:8}) var reflected:texture_2d<f32>;
`:''}
fn tent(tex:texture_2d<f32>,st:vec2f)->vec4f{
  let s=.82/vec2f(textureDimensions(tex));
  let m=vec2f(s.x,-s.y);
  return .36*textureSampleLevel(tex,smoothSampler,st,0.)+
    .16*(textureSampleLevel(tex,smoothSampler,st+s,0.)+textureSampleLevel(tex,smoothSampler,st-s,0.)+
      textureSampleLevel(tex,smoothSampler,st+m,0.)+textureSampleLevel(tex,smoothSampler,st-m,0.));
}
fn opticalLight(inputColor:vec3f,st:vec2f,z:f32)->vec3f{
  var rgb=inputColor;
  if(p.film.z>.001){
    let old=p.lastClip*p.eye*vec4f(sight(st)*z,1.);
    let screen=vec2f(textureDimensions(hdr));
    let drift=(old.xy/old.w*vec2f(.5,-.5)+.5-st)*screen;
    let radius=drift*(min(.125,5.5/max(.001,length(drift)))*p.film.z)/screen;
    var total=rgb*3.;
    var weight=3.;
    for(var i=0;i<4;i++){
      let side=f32(i)-1.5;
      let sampleUv=st+radius*(side/1.5);
      let delta=abs(z-depthAt(sampleUv));
      let w=1.-smoothstep(.02+.008*z,.07+.04*z,delta);
      total+=textureSampleLevel(hdr,smoothSampler,sampleUv,0.).rgb*w;
      weight+=w;
    }
    rgb=total/weight;
  }
  ${ssr?`
  let pane=textureLoad(glass,pixelAt(st),0);
  let coverage=step(.10,pane.w)*step(pane.w-.012,z);
  let image=textureSampleLevel(reflected,smoothSampler,st,0.);
  let confidence=image.a*coverage;
  if(p.effects.w==1.){return vec3f(confidence*5.,0.,0.);}
  rgb=mix(rgb,image.rgb,p.film.x*confidence);
  `:''}
  let fine=tent(fineLight,st);
  let wide=tent(wideLight,st);
  let shaft=mix(fine.a,wide.a,.068)+.45*max(.0,fine.a-wide.a);
  let bloom=.045*fine.rgb+.031*wide.rgb;
  if(p.effects.w==2.){return vec3f(shaft*1.5);}
  if(p.effects.w==3.){return bloom*8.;}
  return rgb+p.film.x*(p.effects.x*bloom*(1.+p.mist.w*.44)+p.effects.y*p.scatter.rgb*shaft);
}
`;

export const print=/* wgsl */`
fn printColour(rgb:vec3f,st:vec2f,px:vec2f)->vec3f{
  if(p.film.x<=0.||p.effects.w>0.){return rgb;}
  let y=dot(rgb,vec3f(.213,.715,.072));
  let low=1.-smoothstep(.035,.45,y);
  let sun=smoothstep(.27,.85,y)*(1.-smoothstep(.87,1.,y));
  let mids=4.*y*(1.-y);
  let neutral=1.-smoothstep(.12,.48,max(rgb.r,max(rgb.g,rgb.b))-min(rgb.r,min(rgb.g,rgb.b)));
  var c=mix(vec3f(y),rgb,.918+.048*(1.-neutral));
  c+=vec3f(.015,.019,.026)*low+vec3f(.031,.014,-.013)*sun*(.46+.54*neutral);
  c+=vec3f(.012,.004,-.004)*mids;
  c=mix(rgb,c,p.film.w);
  let radial=(st-.5)*vec2f(1.08,.92);
  c*=1.-p.film.w*.089*smoothstep(.07,.57,dot(radial,radial));
  let a=fract(52.982*fract(dot(px,vec2f(.06711056,.00583715))+.0717*p.film.y));
  let b=fract(37.719*fract(dot(px.yx,vec2f(.0973,.1414))+.113*p.film.y));
  c+=vec3f(p.effects.z*(a+b-1.)*(.0032+.0039*mids));
  return saturate(mix(rgb,c,p.film.x));
}
`;
