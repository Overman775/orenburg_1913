import{A as s,B,C as di,D as ea,E as i,Et as a,F as o,G as e,Gn as c,H as l,I as u,Jt as d,Kt as f,L as p,Ln as m,Lt as D,M,N,O,P,Q,R as x,Rn as C,S,T,Tt as w,U as E,V,W,_,_t as A,a as j,an as X,ar as H,b,bt as F,c as I,cn as L,ct as R,d as z,dt,f as te,g,gt as ne,h,i as re,j as ie,jt as ae,k,l as U,lr,m as v,n as se,o as ce,or,ot,p as de,r as et,s as nt,sr as G,tt,u as rt,v as it,w as at,x as ue,y,z as st,zn as ct}from"./three-gpu-C01KXStG.js";import{n as lt}from"./agx-lut-DTFzbdh1.js";import{n as q,r as J,t as Y}from"./screen-cSZ1sXEr.js";import{c as t,d as Z,f as ut,h as ee,i as en,l as tn,n as nn,r as rn,s as an,t as on,u as sn}from"./index-FhI4I2jI.js";import{n as cn}from"./pane-edges-CG4cIJAu.js";var ln=`
@group(0) @binding(0) var raw:texture_2d<f32>;
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec2f {
  let px=vec2i(frag.xy);
  let centre=textureLoad(raw,px,0).xy;
  if(centre.y>85.){return centre;}
  let last=vec2i(textureDimensions(raw))-1;
  let invRange=1./(.035+centre.y*.019);
  var sum=0.;
  var weights=0.;
  for(var y=-2;y<=2;y++){for(var x=-2;x<=2;x++){
    let entry=textureLoad(raw,clamp(px+vec2i(x,y),vec2i(0),last),0).xy;
    let r=(centre.y-entry.y)*invRange;
    let w=exp2(-f32(x*x+y*y)*.38-r*r*3.);
    sum+=entry.x*w;
    weights+=w;
  }}
  return vec2f(sum/max(weights,1.e-6),centre.y);
}`,un=`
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
`,dn=class{constructor(e,t,n=20){this.device=e,this.contact=q(e,`B01 · contact`,`
struct Params {range:vec4f,view:vec4f,air:vec4f};
@group(0) @binding(0) var<uniform> p:Params;
${Y(t)}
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
  for(var i=0;i<${n};i++){
    let t=(f32(i)+.55+.38*hash)/${n}.;
    let offset=reconstruct(px+vec2i(round(dir*max(1.55,(.15*t+.85*t*t)*pixelRadius))))-origin;
    let r2=dot(offset,offset);
    let angleWeight=(dot(offset,normal)-bias)*inverseSqrt(max(r2,1.e-7));
    let weight=max(0.,1.-r2/(radius*radius));
    sum+=max(0.,angleWeight-.055)*weight*weight;
    dir=turn*dir;
  }
  return vec2f(sum*(3.55/${n}.)*(1.-smoothstep(42.,85.,d)),d);
}`,`rg16float`),this.denoise=q(e,`B01 · bilateral`,ln,`rg16float`),this.ready=Promise.all([this.contact.ready,this.denoise.ready])}bind(e,t,n){return this.raw?.dispose(),this.smooth?.dispose(),this.raw=J(this.device,`B01 contact`,e.x/2,e.y/2,`rg16float`),this.smooth=J(this.device,`B01 filtered`,e.x/2,e.y/2,`rg16float`),this.contact.bind(t,n),this.denoise.bind(this.raw.view),this.smooth.view}render(e){this.contact.draw(e,this.raw.view),this.denoise.draw(e,this.smooth.view)}},er=class{constructor(e,t){this.scene=new c,this.clear=new tt;let n=[],r=[],i=[],a=new or,o=new or,s=new f;if(this.count=0,e.updateWorldMatrix(!0,!0),e.traverse(e=>{if(!e.isMesh||!e.material?.name?.startsWith(`B01.Glass probe `))return;let{index:t,attributes:{position:c,normal:l}}=e.geometry;if(!l||!c)return;let u=n.length/3;s.getNormalMatrix(e.matrixWorld);for(let t=0;t<c.count;t++)a.fromBufferAttribute(c,t).applyMatrix4(e.matrixWorld),o.fromBufferAttribute(l,t).applyNormalMatrix(s),n.push(a.x,a.y,a.z),r.push(o.x,o.y,o.z);let d=t?.count??c.count;for(let e=0;e<d;e++)i.push(u+(t?t.getX(e):e));this.count++}),!i.length)return;let l=new Q;l.setAttribute(`position`,new ne(n,3)),l.setAttribute(`normal`,new ne(r,3)),l.setIndex(i);let u=new d(l,t);u.frustumCulled=!1,this.scene.add(u)}render(e,t,n,r){n.setSize(r.x,r.y),e.getClearColor(this.clear);let i=e.getClearAlpha();try{e.setClearColor(0,0),e.setRenderTarget(n),e.render(this.scene,t)}finally{e.setClearColor(this.clear,i)}}},tr=`
struct Params{
  range:vec4f,view:vec4f,air:vec4f,film:vec4f,effects:vec4f,solar:vec4f,frame:vec4f,
  eye:mat4x4f,lastClip:mat4x4f,sunlight:mat4x4f,before:array<mat4x4f,24>,mist:vec4f,scatter:vec4f
};
`,nr=`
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
`,rr=e=>`
${tr}
@group(0) @binding(0) var<uniform> p:Params;
${Y(e)}
${nr}
@group(0) @binding(2) var plate:texture_2d<f32>;
@group(0) @binding(3) var smoothSampler:sampler;
`,ir=(e,t,n=!1)=>`
${rr(e)}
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
  ${t?`return readPrevious(uv);`:`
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
  let px=vec2i(frag.xy);
  let res=vec2f(textureDimensions(plate));
  let uv=frag.xy/res;
  let here=textureLoad(plate,px,0);
  let z=linearDepth(textureLoad(depth,px,0));
  let actor=here.a>1.05;
  let moving=actor && p.frame.z>.5;
  let base=vec4f(here.rgb,select(z,-z,actor));
  if(${n}){return vec4f(select(vec3f(0.),vec3f(1.,.09,.012),actor),z);}
  let age=p.frame.x;
  if(age<.5){return base;}
  var world=p.eye*vec4f(sight(uv)*z,1.);
  if(moving){
    if(here.a<31.75){return base;}
    let slot=clamp(i32(round(here.a))-32,0,23);
    world=p.before[slot]*world;
  }
  let clip=p.lastClip*world;
  if(clip.w<=0.){return base;}
  let last=clip.xy/clip.w*vec2f(.5,-.5)+.5;
  if(any(last<vec2f(0.))||any(last>=vec2f(1.))){return base;}
  let recorded=textureLoad(previous,vec2i(last*res),0).a;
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
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
    let i=clamp(px+vec2i(x,y),vec2i(0),vec2i(res)-1);
    let q=packHdr(textureLoad(plate,i,0).rgb);
    lo=min(lo,q);hi=max(hi,q);sum+=q;sq+=q*q;
  }}
  let mean=sum/9.;
  let spread=sqrt(max(vec3f(0.),sq/9.-mean*mean))*select(1.68,1.03,moving);
  let past=packHdr(historyAt(last,res));
  let now=packHdr(here.rgb);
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
  mixWeight=min(mixWeight,age/(age+1.))*trust;
  var blended=mix(now,bounded,mixWeight);
  if(!moving){blended=mix(clamp(blended+.019*(blended-mean),lo,hi),blended,stable);}
  return vec4f(unpackHdr(blended),base.a);
}
`,ar=sn.map(([e,t,n,r])=>`vec4f(`+[...ee(e,t,n).toArray(),r].map(e=>e.toFixed(6)).join(`,`)+`)`).join(`,
`),le=`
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
`,sr=`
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
`,cr=class{constructor(e,t,n,r,i){this.device=e,this.state=n,this.output=r,this.lighting=i,this.allocations=[],n.taa&&(this.aa=q(e,`B01 · temporal`,ir(t,n.tier===`balanced`,n.inspect===`actors`))),n.ssr&&(this.mask=new C(1,1,{type:F,depthBuffer:!0}),this.reflect=q(e,`B01 · reflections`,(e=>`
${rr(e)}
@group(0) @binding(4) var glass:texture_2d<f32>;
fn projectRay(point:vec3f)->vec2f{
  return .5+point.xy*vec2f(1.,-1.)/(-2.*point.z*p.view.zw);
}
fn difference(point:vec3f)->f32 {
  return -point.z-depthAt(projectRay(point));
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let st=frag.xy/ceil(vec2f(textureDimensions(plate))*.5);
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
`)(t))),this.glow=q(e,`B01 · sun volume`,((e,t,n)=>`
${rr(e)}
${n?`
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
  for(var i=0;i<${t};i++){
    let u=(f32(i)+.18+.64*r)/${t}.;
    let q=start+travel*u;
    var lit=textureSampleCompareLevel(sunDepth,compareLight,vec2f(q.x,1.-q.y),q.z);
    if(any(q<vec3f(0.))||any(q>vec3f(1.))){lit=1.;}
    let point=p.eye[3].xyz+dir*(d*u);
    let dust=sin(dot(point,vec3f(.74,.40,.29))-.32*p.solar.w)*sin(dot(point,vec3f(.29,.83,-.37))+.14*p.solar.w);
    integral+=lit*(1.+.16*dust);
  }
  return phase*(1.-exp(-d*.069))*integral/${t}.;
}
`:``}
// Thin airborne haze around the opal globes. Project the centre
// and test its depth. A lamp behind a wall must not light up the lens.
fn lampAir(uv:vec2f)->vec3f{
  if(p.scatter.w<.01){return vec3f(0.);}
  let lamps=array<vec4f,${sn.length}>(${ar});
  let v=sight(uv);
  let d=normalize((p.eye*vec4f(v,0.)).xyz);
  let distanceToSurface=depthAt(uv)*length(v);
  var intensity=0.;
  for(var i=0;i<${sn.length};i++){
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
  let uv=frag.xy/ceil(vec2f(textureDimensions(plate))*.25);
  let texel=1./vec2f(textureDimensions(plate));
  let rgb=.25*(bright(uv+texel)+bright(uv-texel)+bright(uv+vec2f(texel.x,-texel.y))+bright(uv+vec2f(-texel.x,texel.y)));
  return vec4f(rgb+lampAir(uv),${n?`illuminated(sight(uv),depthAt(uv),frag.xy)`:`0.`});
}
`)(t,n.tier===`high`?24:12,n.sun)),this.far=q(e,`B01 · wide glow`,le),this.compare=e.createSampler({compare:`greater-equal`,minFilter:`linear`,magFilter:`linear`}),this.ready=Promise.all([this.lighting.ready,this.aa?.ready,this.glow.ready,this.far.ready,this.reflect?.ready])}maskGlass(e,t,n,r){this.mask&&(this.panes??=new er(n.model,function(){let e=new I;return e.name=`B01 · vitrine depth`,e.side=2,e.fragmentNode=W(T.normalize(),s.z.negate()),e}()),this.panes.render(e,t,this.mask,r))}bind(e,t,n){let r=t=>e.renderer.backend.get(t).texture,i=this.mask?r(this.mask.texture):null,a=this.state.sun?r(e.sun.shadow.map.depthTexture):null;if(this.resources===t&&this.maskTexture===i&&this.shadow===a)return;this.resources=t,this.maskTexture=i,this.shadow=a,this.next=0;for(let e of this.allocations)e.dispose();this.allocations.length=0;let o=(e,t)=>{let r=J(this.device,e,n.x/t,n.y/t);return this.allocations.push(r),r.view},[s,c,,l,u]=t;this.lighting.bind(s,c,...t.slice(4));let d=this.lit=o(`Daylight HDR`,1),f=a?[a.createView(),this.compare]:[],p=i?.createView();this.light=o(`Sunlit dust`,4),this.wide=o(`Veil`,16),this.hits=p?o(`Vitrines`,2):null,this.far.bind(this.light,l);let m=this.aa?[o(`History A`,1),o(`History B`,1)]:[d];this.groups=m.map((e,n)=>({plate:e,aa:this.aa?.bindings(u,c,d,l,m[1-n]),glow:this.glow.bindings(u,c,e,l,...f),hits:this.reflect?.bindings(u,c,e,l,p),output:this.output.bindings(e,...t.slice(1,5),this.light,this.wide,...p?[p,this.hits]:[])}))}render(e,t){this.lighting.draw(e,this.lit);let n=this.groups[this.next];this.aa&&this.aa.draw(e,n.plate,n.aa),this.reflect&&this.reflect.draw(e,this.hits,n.hits),this.glow.draw(e,this.light,n.glow),this.far.draw(e,this.wide),this.output.draw(e,t,n.output),this.aa&&(this.next=1-this.next)}},oe=e=>`
  if(z>0.){
    ${e?`scene=shadeContact(scene,frag.xy,linearDepth(z));`:``}
    let dist=length(vec3f((uv*2.-1.)*p.view.zw,1.))*linearDepth(z);
    let fog=1.-exp(-p.air.x*(.00072*max(0.,dist-16.)+.18*smoothstep(210.,410.,dist)));
    scene=mix(scene,p.mist.rgb,fog);
  }
`,ur=(e,t,n)=>`
${tr}
@group(0) @binding(0) var hdr:texture_2d<f32>;
${Y(e)}
@group(0) @binding(2) var cube:texture_3d<f32>;
@group(0) @binding(3) var smoothSampler:sampler;
@group(0) @binding(4) var<uniform> p:Params;
${t?un:``}
${n?.full?((e,t)=>`
${nr}
@group(0) @binding(${e?6:5}) var fineLight:texture_2d<f32>;
@group(0) @binding(${e?7:6}) var wideLight:texture_2d<f32>;
${t?`
@group(0) @binding(${e?8:7}) var glass:texture_2d<f32>;
@group(0) @binding(${e?9:8}) var reflected:texture_2d<f32>;
`:``}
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
  ${t?`
  let pane=textureLoad(glass,pixelAt(st),0);
  let coverage=step(.10,pane.w)*step(pane.w-.012,z);
  let image=textureSampleLevel(reflected,smoothSampler,st,0.);
  let confidence=image.a*coverage;
  if(p.effects.w==1.){return vec3f(confidence*5.,0.,0.);}
  rgb=mix(rgb,image.rgb,p.film.x*confidence);
  `:``}
  let fine=tent(fineLight,st);
  let wide=tent(wideLight,st);
  let shaft=mix(fine.a,wide.a,.068)+.45*max(.0,fine.a-wide.a);
  let bloom=.045*fine.rgb+.031*wide.rgb;
  if(p.effects.w==2.){return vec3f(shaft*1.5);}
  if(p.effects.w==3.){return bloom*8.;}
  return rgb+p.film.x*(p.effects.x*bloom*(1.+p.mist.w*.44)+p.effects.y*p.scatter.rgb*shaft);
}
`)(t,n.ssr):``}
${n?sr:``}
fn display(c:vec3f)->vec3f {
  return select(c*12.92,1.055*pow(max(vec3f(0.),c),vec3f(1./2.4))-.055,c>vec3f(.0031308));
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let px=vec2i(frag.xy);
  let uv=frag.xy/vec2f(textureDimensions(hdr));
  let z=textureLoad(depth,px,0);
  var scene=textureLoad(hdr,px,0).rgb;
  ${n?.full?`scene=opticalLight(scene,uv,linearDepth(z));`:oe(t)}
  // Give the darkest moonlit surfaces a longer toe while leaving the
  // actual bright lamps, illuminated curtains and the daytime plate alone.
  let y=dot(scene,vec3f(.2126,.7152,.0722));
  scene*=1.+p.mist.w*1.64/(1.+125.*y);
  let logColor=(log2(max(scene*p.range.w,vec3f(p.range.z)))-p.range.x)*p.range.y;
  let grid=vec3f(textureDimensions(cube));
  let at=(saturate(logColor)*(grid-1.)+.5)/grid;
  let srgb=display(textureSampleLevel(cube,smoothSampler,at,0.).rgb);
  return vec4f(${n?`printColour(srgb,uv,frag.xy)`:`srgb`},1.);
}`,dr=class{constructor(e,t,n,r){this.renderer=e;let i=this.device=e.backend.device;this.size=new H;let a=(r.samples??4)>=4?4:0;this.target=new C(1,1,{samples:a,type:F,depthTexture:new dt(1,1,A),depthBuffer:!0,stencilBuffer:!1});let o=lt(t,n);this.settings={size:t.size,samples:a,exposureEV:n??t.exposureEV,gain:o,occlusion:r.occlusion??0,haze:r.haze??0},this.state=r.optics,this.params=new Float32Array(468),this.params.set([t.log2Min,1/(t.log2Max-t.log2Min),t.floor,o]),this.params.set([this.settings.haze,this.settings.occlusion,Number(!!r.inspect)],8),this.values=i.createBuffer({size:this.params.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.sampler=i.createSampler({magFilter:`linear`,minFilter:`linear`});let s=[t.size,t.size,t.size];this.cube=i.createTexture({label:`AgX 48`,dimension:`3d`,size:s,format:`rgba16float`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}),i.queue.writeTexture({texture:this.cube},t.data,{bytesPerRow:t.size*8,rowsPerImage:t.size},s),this.context=e.getContext();let c=this.context.getConfiguration?.()?.format??navigator.gpu.getPreferredCanvasFormat();if(this.settings.occlusion>0&&(this.contact=new dn(i,a,r.taps)),this.output=q(i,`AgX and aerial perspective`,ur(a,!!this.contact),c),this.state&&(this.art=q(i,`B01 · summer print`,ur(a,!!this.contact&&!this.state.full,this.state),c),this.state.full)){let e=q(i,`B01 · daylight`,((e,t)=>`
${tr}
@group(0) @binding(0) var hdr:texture_2d<f32>;
${Y(e)}
@group(0) @binding(2) var<uniform> p:Params;
${t?un.replace(`@binding(5)`,`@binding(3)`):``}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let px=vec2i(frag.xy);
  let uv=frag.xy/vec2f(textureDimensions(hdr));
  let z=textureLoad(depth,px,0);
  let raw=textureLoad(hdr,px,0);
  var scene=raw.rgb;
  ${oe(t)}
  return vec4f(scene,raw.a);
}`)(a,!!this.contact));this.optics=new cr(i,a,this.state,this.art,e)}this.ready=Promise.all([this.output.ready,this.contact?.ready,this.art?.ready,this.optics?.ready])}metrics(){return this.state?{...this.state.metrics(),panes:this.optics?.panes?.count??0}:null}render(e,t,n){let{renderer:r,device:i,target:a,params:o}=this;r.getDrawingBufferSize(this.size),a.setSize(this.size.x,this.size.y);let s=r.info.autoReset;r.info.autoReset=!1;let c=this.state?.begin(n,t,this.size);try{r.info.reset(),r.setRenderTarget(a),r.render(e,t),c&&this.optics.maskGlass(r,t,n,this.size)}finally{c&&this.state.restore(t),r.setRenderTarget(null),r.info.autoReset=s}let l=r.backend.get(a.texture).texture,u=r.backend.get(a.depthTexture).texture;if(this.color!==l||this.z!==u){this.color=l,this.z=u,this.settings.depth=[u.format,u.sampleCount],this.settings.reversed=t.reversedDepth;let e=[l.createView(),u.createView(),this.cube.createView(),this.sampler,{buffer:this.values}];this.contact&&e.push(this.contact.bind(this.size,e[4],e[1])),this.resources=e,this.output.bind(...e),this.art&&!this.optics&&this.art.bind(...e)}o.set([t.near,t.far,1/t.projectionMatrix.elements[0],1/t.projectionMatrix.elements[5]],4),c&&this.optics.bind(n,this.resources,this.size),function(e,t,n){if(!t||!t.active){e[12]=0;return}let r=[``,`ssr`,`rays`,`bloom`,`actors`].indexOf(t.inspect);e.set([t.weight,Math.floor(n.animationTime*18)%83,t.turn*t.weight,+t.grade],12),e.set([+t.bloom,+t.sun,+t.grain,Math.max(0,r)],16),t.full&&(n.solar.direction.toArray(e,20),e[23]=n.animationTime,e[24]=t.age,e[25]=t.parallax,e[26]=+t.moving,t.eye.toArray(e,28),t.prevClip.toArray(e,44),n.sun.shadow.matrix.toArray(e,60),t.motion(),e.set(t.movements,76))}(o,this.state,n);let d=n.lightProfile;o[8]=this.settings.haze*d.air,o.set(d.fog,o.length-8),o[o.length-5]=d.sky[2],o.set(d.beam,o.length-4),o[o.length-1]=d.sky[3],i.queue.writeBuffer(this.values,0,o);let f=i.createCommandEncoder({label:`Orenburg output`});n.summer?.scatter(f,this.resources[0],this.resources[1],t,this.size,c&&this.state.taa?this.state.jitter:null),this.contact?.render(f);let p=this.context.getCurrentTexture().createView();c?this.optics.render(f,p):(this.state?.active?this.art:this.output).draw(f,p),i.queue.submit([f.finish()]),c&&this.state.end()}},ei=e(`
fn cloudCover(uv:vec2f,sun:vec3f,coverage:f32,volume:texture_3d<f32>,filterN:sampler)->vec4f{
  let az=(uv.x-.5)*6.28318531;
  let alt=uv.y*1.57079633;
  let d=vec3f(cos(az)*cos(alt),sin(alt),sin(az)*cos(alt));
  let base=d/(d.y+.070)*vec3f(2.25,3.8,2.25);
  let threshold=.735-.225*coverage;
  let scale=2.65/(.22+d.y);
  let jitter=fract(52.982*fract(dot(uv*vec2f(3072.,768.),vec2f(.06711,.005837))));
  var tr=1.;
  var light=0.;
  for(var i=0;i<22;i++){
    let h=(f32(i)+jitter)/22.;
    let v=base*(1.+.24*h)+vec3f(29.62,5.32,7.28);
    let shape=.53*textureSampleLevel(volume,filterN,v/64.,0.).r
      +.30*textureSampleLevel(volume,filterN,(v*2.07+5.5)/64.,0.).r
      +.17*textureSampleLevel(volume,filterN,(v*4.2+21.)/64.,0.).r;
    let gap=shape-threshold+.04-.14*h*h;
    if(gap < -.16){continue;}
    let detail=.162*textureSampleLevel(volume,filterN,v*(8.3/64.),0.).r
      +.092*textureSampleLevel(volume,filterN,v*(17.1/64.),0.).r
      +.051*textureSampleLevel(volume,filterN,v*(35./64.),0.).r;
    let density=max(0.,gap+detail-.165)*smoothstep(0.,.12,h)*(1.-smoothstep(.65,1.,h));
    let opacity=1.-exp(-density*scale);
    let q=v+sun*.29;
    let other=.53*textureSampleLevel(volume,filterN,q/64.,0.).r
      +.30*textureSampleLevel(volume,filterN,(q*2.07+5.5)/64.,0.).r
      +.17*textureSampleLevel(volume,filterN,(q*4.2+21.)/64.,0.).r;
    light+=opacity*tr*saturate(.15+.65*h+(shape-other)*2.9);
    tr*=1.-opacity;
    if(tr<.012){break;}
  }
  return vec4f(light/max(.001,1.-tr),1.-tr,0.,1.);
}`),ti=e(`
fn skyLight(pixel:vec2f,inv:mat4x4f,world:mat4x4f,sun:vec3f,t:f32,hour:vec4f,deck:texture_2d<f32>,filterD:sampler)->vec4f{
  let clip=vec4f(pixel*vec2f(2.,-2.)+vec2f(-1.,1.),1.,1.);
  let view=(inv*clip).xyz;
  let ray=normalize((world*vec4f(view,0.)).xyz);
  let up=max(0.,ray.y);
  let toward=max(0.,dot(ray,sun));
  let blue=mix(vec3f(.13,.51,1.22),vec3f(.038,.16,.56),pow(up,.58));
  var sky=mix(blue,vec3f(1.90,2.14,2.35),exp(-up*6.2));
  sky+=vec3f(1.,.86,.68)*(.52*pow(toward,5.)+.65*pow(toward,24.));
  let morning=hour.x;
  let dusk=hour.y;
  let night=hour.z;
  let rim=pow(toward,3.);
  let wash=pow(toward,13.);
  let farAir=exp(-up*6.4);
  // Thin golden light in the east, a cooler zenith opposite it.
  let dawn=mix(vec3f(.05,.204,.521),vec3f(.67,1.035,1.42),exp(-up*2.9))
    +vec3f(.74,.53,.32)*farAir+vec3f(1.,.66,.31)*(.32*rim+.99*wash)*(.38+.62*farAir);
  let evening=mix(vec3f(.033,.087,.277),vec3f(.50,.442,.654),exp(-up*3.34))
    +vec3f(.42,.22,.086)*farAir+vec3f(1.,.35,.092)*(.84*rim+1.4*wash)*exp(-up*2.);
  sky=mix(mix(sky,dawn,morning),evening,dusk);
  var moonlit=mix(vec3f(.0035,.007,.021),vec3f(.046,.066,.114),exp(-up*4.));
  moonlit+=vec3f(.022,.015,.011)*farAir+vec3f(.048,.075,.115)*wash;
  // Stellar directions live on the sky, independent of cloud drift and camera.
  let starGrid=ray.xz/(1.+up)*183.;
  let starPixel=clamp(length(fwidth(starGrid))*.46,.039,.34);
  if(night>.5 && up>.036){
    let cell=floor(starGrid);
    var q=fract(cell.xyx*vec3f(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    let hash=fract((q.xxy+q.yzz)*q.zyx);
    let radial=length(fract(starGrid)-(.19+.62*hash.yz));
    let size=.011+.049*pow(hash.y,5.);
    let a=1.-smoothstep(max(.0,size-starPixel*.2),size+starPixel,radial);
    let star=step(.957,hash.x)*a*size/starPixel;
    moonlit+=vec3f(.56,.71,.98)*star*smoothstep(.046,.32,up)*(1.-wash);
  }
  sky=mix(sky,moonlit,night);
  let drift=normalize(ray+vec3f(.00068,0.,-.00036)*t*up);
  let uv=vec2f(atan2(drift.z,drift.x)/6.28318531+.5,asin(saturate(drift.y))*.63661977);
  let cloud=textureSampleLevel(deck,filterD,uv,0.).rg;
  let opacity=cloud.g*smoothstep(.014,.16,up);
  let light=mix(vec3f(.64,.84,1.16),vec3f(4.32,4.22,4.06),cloud.r)+vec3f(2.65,2.4,2.)*pow(toward,12.)*(1.-cloud.g);
  let fringe=(1.-cloud.g)*wash;
  let daybreak=mix(vec3f(.46,.616,.84),vec3f(3.45,2.95,2.33),cloud.r)+vec3f(2.2,1.38,.84)*fringe;
  let afterglow=mix(vec3f(.215,.217,.384),vec3f(1.38,.843,.625)+vec3f(.64,.34,.10)*rim,cloud.r)
    +vec3f(.38,.106,.028)*rim+vec3f(2.,.78,.275)*fringe;
  let dark=mix(vec3f(.013,.021,.046),vec3f(.061,.079,.121),cloud.r)
    +vec3f(.034,.062,.10)*rim*(.52+cloud.r);
  let lit=mix(mix(mix(light,daybreak,morning),afterglow,dusk),dark,night);
  sky=mix(sky,lit,opacity);
  let r=length(ray-sun);
  let aa=max(.55*fwidth(r),.0001);
  let radius=mix(.00464,.0056,night);
  let disc=1.-smoothstep(max(.0,radius-aa),radius+aa,r);
  let daylight=mix(vec3f(1.,.83,.58),vec3f(1.,.52,.194),dusk+.4*morning);
  let sunEnergy=daylight*(32.*disc+2.7*exp(-r*17.)+.65*exp(-r*4.));
  let moon=vec3f(.82,.91,1.)*(3.24*disc+.131*exp(-r*36.)+.061*exp(-r*7.));
  sky+=mix(sunEnergy,moon,night)*(1.-opacity);
  let under=mix(vec3f(.39,.34,.28)*(1.-dusk*.4),vec3f(.011,.014,.026),night);
  return vec4f(mix(sky,under,smoothstep(.003,.09,-ray.y)),1.);
}`);function ni(e,t,n){let r=new C(3072,768,{depthBuffer:!1,stencilBuffer:!1});r.texture.wrapS=ct;let i=B(t.clone()),a=B(0),s=B(new G(0,0,0,0)),l=B(n),u=new X(-1,1,1,-1,.01,2),f=function(){let e=new Uint8Array(64**3),t=19130812;for(let n=0;n<e.length;n++)t^=t<<13,t^=t>>>17,t^=t<<5,e[n]=t>>>24;let n=new ot(e,64,64,64);return n.format=m,n.minFilter=n.magFilter=D,n.wrapR=n.wrapS=n.wrapT=ct,n.needsUpdate=!0,n}(),p=st(f),M=new c,P=new I,Q=new L(2,2);P.vertexNode=W(O.xy,0,1),P.fragmentNode=ei(o,i,l,p,N(p)),P.depthTest=P.depthWrite=P.toneMapped=!1;let S=new d(Q,P);function T(t,n,a){s.value.fromArray(n),l.value=a,i.value.copy(t);let o=e.getRenderTarget();try{e.setRenderTarget(r),e.render(M,u)}finally{e.setRenderTarget(o)}}S.frustumCulled=!1,M.add(S),T(t,[0,0,0,0],n);let w=new I,E=x(r.texture);w.vertexNode=W(O.xy,0,1),w.fragmentNode=ti(o,z,de,i,a,s,E,N(E)),w.depthWrite=w.toneMapped=!1;let V=new d(Q,w);return V.name=`Летнее небо`,V.frustumCulled=!1,V.renderOrder=5e3,V.raycast=()=>{},{mesh:V,relight:T,update(e,t){a.value=e,i.value.copy(t)},dispose(){P.dispose(),f.dispose(),r.dispose(),Q.dispose(),w.dispose()}}}var ri={walnut:{key:`Walnut`,width:.554,height:1.58,rough:.446,heightRange:.0012,kx:1.80278,ky:6.19715},paint:{key:`Pine`,width:.568,height:1.445,rough:.507,heightRange:.0017,kx:1.23875,ky:4.19272},oak:{key:`Oak`,width:.679,height:1.67,rough:.674,heightRange:.0024,kx:.76081,ky:3.20071},lime:{key:`Lime`,width:2.48,height:2.48,rough:.812,heightRange:.0036,kx:3.55812,ky:1.97711}},ii=e(`
fn b01StockChart(q:vec4f,seed:vec2f) -> vec4f {
  if(q.z<=0.0){ return vec4f(seed,1.0,1.0); }
  let count=select(1.0,max(2.0,round(q.z/.207)),q.z>.30 && q.w>.43);
  let span=q.z/count;
  let i=min(count-1.,floor(q.x/span));
  let x=q.x-i*span;
  let crossCut=min(x,span-x);
  let outer=min(min(q.x,q.z-q.x),min(q.y,q.w-q.y));
  let joint=select(1.0,crossCut, count>1.0 && crossCut<outer+.00001 && min(q.x,q.z-q.x)>.004);
  return vec4f(seed+vec2f(.763,.398)*i,max(outer,0.0),max(joint,0.0));
}
`),K=e(`
fn b01FaceRelief(p:vec3f,n:vec3f,h:f32) -> vec3f {
  let a=dpdx(p);
  let b=dpdy(p);
  let ax=cross(b,n);
  let ay=cross(n,a);
  let area=dot(ax,a);
  let g=(ax*dpdx(h)+ay*dpdy(h))*sign(area)/max(abs(area),1.e-10);
  return normalize(n-g/(1.+1.85*length(g)));
}
`),ai=e(`
fn b01Coating(src:vec3f,q:vec2f,scale:vec2f) -> vec3f {
  let c=dot(src,vec3f(.299,.587,.114));
  let normalXY=vec2f(c-128./255.,(src.x-c)/1.402);
  let flip=vec2f(1.)-2.*step(vec2f(.5),fract(q*.5));
  let gloss=(src.z-c)/(1.772*.93);
  return vec3f(normalXY*scale*flip,gloss);
}
`),oi=e(`
fn b01JoineryNormal(p:vec3f,n:vec3f,uv:vec2f,h:f32,slopes:vec2f) -> vec3f {
  let a=dpdx(p);
  let b=dpdy(p);
  let ax=cross(b,n);
  let ay=cross(n,a);
  let area=dot(ax,a);
  let factor=sign(area)/max(abs(area),1.e-10);
  let slope=(ax*dot(slopes,dpdx(uv))+ay*dot(slopes,dpdy(uv)))*factor;
  let relief=(ax*dpdx(h)+ay*dpdy(h))*factor;
  return normalize(n+slope/(1.+.70*length(slope))-relief/(1.+1.85*length(relief)));
}
`),si=e(`
fn b01WoodFilm(c:vec3f, ratio:f32, stipple:vec2f, cut:vec2f, altitude:f32, params:vec4f) -> vec4f {
  let scuff=stipple.x;
  let streak=stipple.y;
  let painted=params.x;
  let stepSize=clamp(params.y,.00035,.022);
  let e=cut.x;
  let j=cut.y;
  let hand=params.w;
  let patina=.89*scuff+.42*streak+.23*clamp(ratio,.5,1.3);
  let rub=1.-smoothstep(.0004,.006+hand*.011,e+.003*(streak-.5));
  let wear=rub*smoothstep(.826-hand*.22,1.12,patina)+hand*.38*smoothstep(.93,1.18,patina);
  let edge=(1.-smoothstep(.0008,.0046,e))*(1.-smoothstep(.006,.016,stepSize));
  let joint=(1.-smoothstep(.0003,.0014+stepSize*.47,j))*min(1.,.0024/stepSize);
  let glue=1.-smoothstep(.0007,.0037,j);
  let base=1.-smoothstep(.16,.62+streak*.18,altitude);
  let fade=clamp((streak-.20)*.31+base*.29,0.,.56);
  let dust=vec3f(.245,.159,.085);
  let undercoat=mix(c*1.32+vec3f(.022,.012,.006),dust,painted);
  let worn=mix(c,undercoat,min(1.,wear*(.53+.36*painted)));
  let paler=worn*(1.+.225*(streak-.5)) + vec3f(.030,.021,.014)*fade;
  let tone=paler*(1.-.53*joint-.163*base-.048*edge-.10*hand)*(1.+.104*(scuff-.5));
  let relief=-.00135*edge-.00072*glue-.00018*wear;
  return vec4f(tone,relief);
}
`);function ci(){let e=U(`grip104`,`vec2`).abs().mul(8);return l(e.x.sub(.069),e.y.sub(.064).max(0))}var li=e(`
fn streetWind(p:vec3f,time:f32,kind:f32,sail:vec2f,dial:vec4f)->vec3f {
  let x=dot(p.xz,vec2f(.112,.073));
  let gust=.35+.65*smoothstep(-.72,.92,sin(x-time*1.17));
  let air=vec3f(.84,0.,.54);
  if(kind<1.5) {
    let phase=dot(p.xz,vec2f(.71,.47))+.52*p.y;
    let sway=(.021+.037*gust)*sin(time*1.28-x+.23*p.y);
    let branch=.014*sin(time*2.24+.79*phase);
    let ripple=(.005+.008*gust)*sin(time*4.72+phase*6.44);
    return smoothstep(.65,5.7,p.y)*(air*(sway+branch)+vec3f(ripple,.62*ripple,-.48*branch));
  }
  if(kind<2.5) {
    let wave=dot(p.xz,vec2f(2.06,-1.83))+.46*p.y-time*3.24;
    let pressure=(.44+.56*gust)*(.62+.38*sin(wave));
    let ripple=.004*sin(wave*2.6-time*1.84);
    return vec3f(0.,.022*pressure*sail.x,0.)+sail.y*(air*(.038*pressure+ripple)+vec3f(0.,.005*pressure,0.));
  }
  if(dial.w<=.5){return vec3f(0.);}
  var face=dial.zy;
  if(dial.w>1.5) {
    let hand=sign(dial.x)*6.2831853*time/select(43200.,3600.,dial.w>2.5);
    face=mat2x2f(cos(hand),-sin(hand),sin(hand),cos(hand))*face;
  }
  let swing=(.0045+.007*gust)*sin(time*3.28+.34*sin(time*1.09));
  let xy=mat2x2f(cos(swing),sin(swing),-sin(swing),cos(swing))*vec2f(dial.x,face.y-.85);
  return vec3f(.345388,0.,.93846)*(xy.x-dial.x)+vec3f(0.,xy.y+.85-dial.y,0.)
    +vec3f(.93846,0.,-.345388)*(face.x-dial.z);
}`),ui=e(`
fn mareNormal(rest:vec3f,base:vec3f,skinned:vec3f,bones:texture_2d<f32>,bind:mat4x4f,ib:mat4x4f,
    idx:vec4u,w:vec4f,gy:vec3f,gz:vec3f,gw:vec3f)->vec3f {
  let change=abs(gy)+abs(gz)+abs(gw);
  if(dot(change,change)<1.e-8){return skinned;}
  let stride=textureDimensions(bones).x;
  var b:array<mat4x4f,4>;
  for(var i=0u;i<4u;i++){
    let texel=idx[i]*4u;
    let x=vec2i(i32(texel%stride),i32(texel/stride));
    b[i]=mat4x4f(textureLoad(bones,x,0),textureLoad(bones,x+vec2i(1,0),0),
      textureLoad(bones,x+vec2i(2,0),0),textureLoad(bones,x+vec2i(3,0),0));
  }
  let skin=ib*(b[0]*w.x+b[1]*w.y+b[2]*w.z+b[3]*w.w)*bind;
  let p=bind*vec4f(rest,1.);
  let basePos=b[0]*p;
  let a=(ib*(b[1]*p-basePos)).xyz;
  let c=(ib*(b[2]*p-basePos)).xyz;
  let d=(ib*(b[3]*p-basePos)).xyz;
  let dx=skin[0].xyz+12.*(a*gy.x+c*gz.x+d*gw.x);
  let dy=skin[1].xyz+12.*(a*gy.y+c*gz.y+d*gw.y);
  let dz=skin[2].xyz+12.*(a*gy.z+c*gz.z+d*gw.z);
  let corrected=mat3x3f(cross(dy,dz),cross(dz,dx),cross(dx,dy))*base;
  if(dot(corrected,skinned)>.01){return normalize(mix(normalize(skinned),normalize(corrected),.82));}
  return skinned;
}`),$=e=>e.toFixed(6),n=Z.map(([e,t,n,r],i)=>{let a=ee(e,t,n).toArray().map($).join(`,`),o=i===0?``:`,s>`+$((e+Z[i-1][0])*.5);return i?`lamp=select(lamp,vec4f(`+a+`,`+$(r)+`)`+o+`);`:`var lamp=vec4f(`+a+`,`+$(r)+`);`}).join(`
`),r=an.map(([e,t,n,r],i)=>{let a=ee(e,t,n).toArray().map($).join(`,`);return`let l`+i+`=vec3f(`+a+`); lamp=select(lamp,vec4f(l`+i+`,`+$(r)+`),dot(l`+i+`-pt,l`+i+`-pt)<dot(lamp.xyz-pt,lamp.xyz-pt));`}).join(`
`),ta=e(`
fn closestLantern(pt:vec3f)->vec4f{
  let s=dot(pt.xz,vec2f(-.345388,-.938460));
  ${n}
  ${r}
  return vec4f(lamp.xyz-pt,lamp.w);
}`),na=e(`
fn windowVector(pt:vec3f,atlas:texture_2d<f32>,tap:sampler)->vec4f{
  let axis=vec2f(-.345388,-.93846);
  let transverse=vec2f(.93846,-.345388);
  let st=vec2f(dot(axis,pt.xz),dot(transverse,pt.xz));
  let uv=(st-vec2f(${$(t.s)},${$(t.t)}))/vec2f(${$(t.length)},${$(t.width*2)});
  let layer=step(4.46,pt.y);
  let p=textureSampleLevel(atlas,tap,uv+vec2f(0.,.5*layer),0.);
  let delta=(p.xy*255.-128.)/15.;
  let d=axis*delta.x+transverse*delta.y;
  let fade=smoothstep(.0,.58,abs(pt.y-4.46))*(1.-smoothstep(8.2,9.9,pt.y));
  return vec4f(d.x,p.b*12.75-pt.y,d.y,p.a*fade);
}`),ra=e(`
fn localEmission(kind:f32,pt:vec3f,lamp:vec4f,shop:vec4f,strength:f32)->vec3f{
  if(strength<.001 || kind<.5){return vec3f(0.);}
  if(kind<1.5){
    // The same opal material also occurs on small wares. Only the actual
    // lantern globes within 32 cm of a light source are luminous.
    let radius=length(lamp.xyz);
    return strength*vec3f(8.9,5.31,2.01)*(1.-smoothstep(.26,.32,radius));
  }
  let q=length(shop.xyz*vec3f(1.,.92,1.));
  let spread=mix(.32,1.,1.-smoothstep(.1,2.75,q));
  let variation=1.+.09*sin(pt.y*5.14+pt.x*2.8)+.04*sin(pt.x*11.-pt.z*17.);
  let power=select(.56,1.34,kind<2.5);
  return strength*power*spread*shop.w*variation*vec3f(1.,.472,.153);
}`),ia=class extends ae{constructor(e){super(0xffffff,1),this.name=`Свет фонарей и витрин`,this.nodes=e}},aa=class extends j{static get type(){return`StreetLightNode`}setup(e){let{lantern:t,shop:n,level:r}=this.light.nodes,i=(t,n,i)=>{let a=te.mul(W(t.xyz,0)).xyz,o=a.div(a.dot(a).max(1e-4).sqrt());e.lightsNode.setupDirectLight(e,this,{lightDirection:o,lightColor:n.mul(i).mul(r)})};nt(r.greaterThan(.001),()=>{let e=t.xyz.dot(t.xyz),r=t.w.lessThan(.4).select(67,220),a=e.div(r).pow2().oneMinus().saturate().pow2();i(t,E(1,.641,.327),a.mul(t.w).mul(52).div(e.add(.89)));let o=n.xyz.dot(n.xyz);i(n,E(1,.533,.21),n.w.mul(6.6).div(o.add(1.64)))})}};ia.registerNode(aa);var oa=e(`
fn windowLight(point:vec3f,n:vec3f,eyeOrigin:vec3f,along:vec3f,across:vec3f,
  first:texture_2d<f32>,second:texture_2d<f32>,lookup:sampler,grain:texture_2d<f32>,grainSampler:sampler,
  origin0:vec3f,origin1:vec3f,plane0:vec4f,plane1:vec4f,optic0:vec4f,optic1:vec4f,
  split:f32,edges:vec4f,wear:f32,timeLight:vec4f,lamp:vec4f,room:vec4f)->vec4f {
  let alt=dot(point,along)<split;
  let origin=select(origin0,origin1,alt);
  let plane=select(plane0,plane1,alt);
  let optical=select(optic0,optic1,alt);
  let eye=normalize(eyeOrigin-point);
  let axis=select(along,across,plane.w==1.);
  let facade=select(across,along,plane.w==1.);
  let wall=vec2f(dot(point,axis),point.y);
  let detail=(1.-smoothstep(6.,20.,length(eyeOrigin-point)))*wear;
  let wave=vec2f(textureSample(grain,grainSampler,wall*vec2f(3.7,1.2)/128.).r,
    textureSample(grain,grainSampler,wall*vec2f(1.1,3.8)/128.+.5).r)-.5;
  let face=select(-n,n,dot(n,eye)>0.);
  let normal=normalize(face+(axis*wave.x+vec3f(0.,wave.y,0.))*.009*detail);
  let fibre=textureSample(grain,grainSampler,wall*vec2f(1.51,.13)).r;
  let fleck=textureSample(grain,grainSampler,wall*vec2f(.127,.081)).r;
  let side=exp(-min(edges.x,edges.y)*12.);
  let edge=exp(-min(min(edges.x,edges.y),min(edges.z,edges.w))*36.);
  let dust=detail*((exp(-edges.z*20.)*.066+edge*.117)*(.13+fleck*.68+fibre*.42)
    +.019*smoothstep(.4,.94,fleck)*(.32+fibre)+side*(.115*exp(-edges.z*6.)+.031)*(.2+fleck*.8+fibre*.44));

  let ray=reflect(-eye,normal);
  let cosine=dot(ray,facade);
  let wallAt=(plane.x-dot(point,facade))/select(.0001,cosine,abs(cosine)>.0001);
  let y=point.y+wallAt*ray.y;
  let groundAt=(plane.z-point.y)/min(-.0001,ray.y);
  let wallHit=plane.w<2. && abs(cosine)>.0001 && wallAt>.01 && y>=plane.z && y<=plane.y;
  let groundHit=ray.y < -.0001 && groundAt>.01;
  let d=min(select(150.,wallAt,wallHit),select(150.,groundAt,groundHit));
  let reflected=select(ray,normalize(point+ray*d-origin),d<150.);
  let uv=vec2f(.5+atan2(dot(reflected,across),dot(reflected,along))/6.28318531,
               .5+asin(clamp(reflected.y,-1.,1.))/3.14159265);
  let color=select(textureSample(first,lookup,uv).rgb,textureSample(second,lookup,uv).rgb,alt)
           *optical.x*(1.-dust*.74);
  let c=saturate(dot(normal,eye));
  let t=sqrt(max(0.,1.-(1.-c*c)/(1.52*1.52)));
  let rs=(c-1.52*t)/(c+1.52*t);
  let rp=(1.52*c-t)/(1.52*c+t);
  let f=.5*(rs*rs+rp*rp);
  let reflectedFraction=min(.98,optical.z*2.*f/(1.+f));
  let scatter=(optical.y+dust)*(1.-reflectedFraction);
  let alpha=min(.99,reflectedFraction+scatter+optical.w*(1.-reflectedFraction));
  let veil=mix(vec3f(.12,.15,.15),vec3f(.27,.236,.175),smoothstep(0.,.064,dust));
  var diffuse=(color*reflectedFraction+veil*scatter)*timeLight.rgb;
  if(timeLight.w>.001){
    // Reflect a small globe only when its direction actually intersects
    // the pane. Other angles retain the relit panoramic reflection.
    let far=max(.01,length(lamp.xyz));
    let separation=length(cross(ray,lamp.xyz));
    let visible=smoothstep(.2,.77,dot(ray,lamp.xyz)/far)*(1.-smoothstep(11.,19.,far));
    let spot=visible*(2.45*(1.-smoothstep(.084,.238,separation))+.19*exp(-separation*2.1));
    let inside=room.w*(.043+.08*exp(-dot(room.xyz,room.xyz)*.61))*(1.-reflectedFraction);
    diffuse+=timeLight.w*vec3f(1.,.528,.209)*(spot*reflectedFraction+inside);
  }
  return vec4f(diffuse/max(.001,alpha),alpha);
}`);async function sa(e,t){let n=await navigator.gpu?.requestAdapter();if(!on(n))throw Error(`Аппаратный WebGPU недоступен`);let r=n.info??{},o=n.limits.maxTextureDimension2D,c=await n.requestDevice({requiredLimits:{maxTextureDimension2D:o},requiredFeatures:[`float32-filterable`,`rg11b10ufloat-renderable`,`shader-f16`,`timestamp-query`].filter(e=>n.features.has(e))}),d={vendor:r.vendor,architecture:r.architecture,maximumTexture:o,fallback:!1,errors:[]};c.addEventListener(`uncapturederror`,e=>{e.preventDefault(),d.errors.length<6&&d.errors.push(e.error.message),t(`render`,e.error)}),c.lost.then(e=>{e.reason!==`destroyed`&&t(`lost`,e)});let f={canvas:e,device:c,reversedDepthBuffer:!0,alpha:!1,antialias:!1,powerPreference:`high-performance`},m=new se(new re(f),f);if(m.library=new et,m.isWebGPURenderer=!0,await m.init(),!m.getContext())throw Error(`WebGPU не может открыть холст`);if(m.frameAutoUpdate=!1,!m.backend.isWebGPUBackend||m.backend.device!==c)throw Error(`Запрошен аппаратный WebGPU`);return m.toneMapping=0,{renderer:m,maximumTexture:o,stats:d,name:[`WebGPU`,[r.vendor,r.architecture].filter(Boolean).join(` `)].filter(Boolean).join(` · `),prepare:function(e){e.camera.coordinateSystem=lr,e.camera._reversedDepth=m.reversedDepthBuffer,e.camera.updateProjectionMatrix(),e.dynamicSun&&(e.sun.shadow.shadowNode=it(u(e.sun),u(e.dynamicSun)),e.dynamicSun.shadow.shadowNode=v(1)),e.lanterns=function(e){let{meshes:t,windows:n}=e.openings??{meshes:0,windows:[]},r=ut(n),i=new R(r.data,r.width,r.height);i.name=`Окна вдоль Николаевской`,i.minFilter=i.magFilter=D,i.needsUpdate=!0;let a=x(i),o=B(0),s=B(new G(1,1,1,0)),c=ta(M),l=na(M,a,N(a));return e.openings&&e.scene.add(new ia({lantern:c,shop:l,level:o})),{stats:{fixtures:Z.length+(e.front109?an.length:0),glass:t,lower:n.filter(e=>!e.level).length,upper:n.filter(e=>e.level).length,bytes:r.data.length},hour:s,lantern:c,shop:l,set(e){o.value=e.sky[3],s.value.set(...e.glass,o.value)},emission:e=>ra(e,M,c,l,o)}}(e);let t=new Map,n=function(e,t){let n=e.renderer.library,r=new Map,o=new Map,c=B(0),u=B(0),d=cn();for(let{clock:t,meshes:n}of e.streetLife?.actors.values()??[]){o.has(t)||o.set(t,B(1));for(let i of n){r.set(i.material,t);let n=e.geometryLod?.shadowMeshes.get(i);n&&(n.material=i.material)}}return t.clocks=o.size,t.motion=0,t.weather=0,t.hide=0,{prepare:function(f){let m=f.material,D=r.get(m),N=e.finish?m.userData.shopClock?3:m.name===`B01.Canvas`?2:m.name===`B01.Foliage`||m.userData.gardenLeaf||m.userData.gardenBough?1:0:0,Q=e.ground&&/^B01\.(WheelDust|Footstone[BC]?|CurbStain)$/.test(m.name),C=e.finish&&(Q||/^B01\.(BridgeOak|Plank|Iron|Flashing)$/.test(m.name)),A=f.geometry.hasAttribute(`b01Surface`),j=f.isSkinnedMesh&&f.geometry.hasAttribute(`bayGradW`),X=m.userData.finish104,H=m.name===`B01.Land_Silt`&&e.masonry,F=tn(m.name);if(!F&&!D&&!N&&!C&&!A&&!j&&!X&&!m.userData.handle104&&!m.userData.stone104&&!H)return m;let I=n.fromMaterial(m);if(m.userData.gardenLeaf&&(I.emissiveNode=h.rgb.mul(u).mul(E(1.08,1,.67)),I.alphaTestNode=y(.365,.238,p(19,64,s.z.negate()))),m.userData.handle104&&function(e,t){let n=ci(),r=x(t,V().mul(1.65)).r,i=p(.008,.043,n.length().add(r.sub(.5).mul(.008))).oneMinus(),a=h.rgb.mul(E(.81,.77,.83));e.colorNode=y(a.mul(E(.67,.69,.77)),a.mul(1.25),i),e.roughnessNode=y(.54,.241,i).add(r.sub(.5).mul(.127)),e.metalnessNode=v(.846)}(I,d),X&&(function(e,t,n,r){let[i,a,o,,,c,u]=en[t],d=V(),f=M,m=i===`lime`,D=m||t===`Post`||t===`Pitch`?null:U(`stock`,`vec4`).mul(16),N=D?ii(D,d):W(d,1,1),O=x(e.map,N.xy).grad(d.dFdx(),d.dFdy()).rgb,P=O.g.div(c).clamp(.08,2.45),Q=ri[i],C=u/en[Q.key][6],S=x(r[i],N.xy).grad(d.dFdx(),d.dFdy()).rgb,w=C*(m?1.88:i===`paint`?1.34:i===`oak`?1.22:1.24),_=ai(S,N.xy,l(w*Q.width/Q.kx,w*Q.height/Q.ky)).toVar(),A=p(.034,.147,_.b),j=O.mul(E(...a)).mul(A.mul(m?-.093:i===`oak`?-.129:-.078).add(1)),X=l(f.x.add(f.z.mul(.743)),f.y),H=x(n,X.mul(l(.012,.0044))).r,b=x(n,X.mul(l(.086,.042))).r,F,I=_.xy;if(m){let t=p(.21,H.mul(.32).add(.94),f.y).oneMinus(),n=H.mul(.075).add(b.mul(.055)).add(.933);e.colorNode=y(j,j.mul(E(.85,.802,.731)),t.mul(b.mul(.9).add(.23))).mul(n),F=b.sub(.5).mul(36e-5),e.roughnessNode=_.b.add(o).add(t.mul(.055)).clamp(.59,.979)}else{let t=D?D.xy.fwidth().length():f.fwidth().length(),r=D?p(.019,.101,ci().length().add(b.sub(.5).mul(.06))).oneMinus():v(0),a=x(n,d.mul(l(.413,.872))).r,s=si(j,P,l(y(b,a,.44),H),N.zw,f.y,W(+(i===`paint`),t,u,r));e.colorNode=s.rgb,I=_.xy.mul(r.mul(-.57).add(1)),F=s.w,e.roughnessNode=_.b.add(o).add(H.sub(.5).mul(.138)).add(p(.22,.83,f.y).oneMinus().mul(.124)).sub(r.mul(.139)).clamp(.286,.92)}e.normalNode=oi(s,T,d,F,I)}(I,X,d,e.masonry.tiles.relief),(t.joinery??={})[X]=[I.map.name,I.customProgramCacheKey()]),D&&(D.continuous||(I.maskNode=P.xy.floor().dot(l(.06711056,.00583715)).fract().mul(52.982).fract().lessThan(o.get(D)),I.maskShadowNode=I.maskNode),m.transparent||(I.outputNode=W(ea.rgb,B(32+D.motionIndex))),m.transparent&&/^ACT\.(Cornea|Spectacle)$/.test(m.name))){let e=m.name===`ACT.Cornea`?.18:.3,t=T.dot(ie).abs().saturate().oneMinus().pow(5);I.opacityNode=y(m.opacity,e,t)}if(j&&(function(e,t){let n=[`bayGradY`,`bayGradZ`,`bayGradW`],r=t.geometry;if(r.attributes.bayGradY.isInterleavedBufferAttribute)return;let i=r.attributes.position.count,o=new w(new Int16Array(12*i),12),s=e.geometryLod?.views.get(r)??[];for(let[e,t]of n.entries()){let n=r.attributes[t].array;for(let t=0;t<i;t++){let r=t*12+e*4;for(let e=0;e<3;e++)o.array[r+e]=n[t*3+e]}let c=new a(o,4,e*4,!0);r.setAttribute(t,c);for(let e of s)e.geometry.setAttribute(t,c)}}(e,f),function(e,t){let n=t.skeleton;n.boneTexture||n.computeBoneTexture();let r=x(n.boneTexture),i=B(t.bindMatrix),a=B(t.bindMatrixInverse);e.positionNode=ce(()=>(di.assign(ui(O,S,di,r,i,a,U(`skinIndex`,`uvec4`),U(`skinWeight`,`vec4`),...[`Y`,`Z`,`W`].map(e=>U(`bayGrad`+e,`vec4`).xyz))),k))(),e.castShadowPositionNode=k}(I,f),t.hide++),N?(function(e,t,n){let r=li(b.mul(W(k,1)).xyz,n,t,t===2?U(`sail`,`vec2`):l(0),t===3?U(`dial`,`vec4`):W(0));e.positionNode=k.add(ue.mul(W(r,0)).xyz)}(I,N,c),t.motion++):H?function(e,t){let n=M,r=l(n.xz.dot(l(.749,-.663)),n.xz.dot(l(-.663,-.749))),a=x(t.masonry.tiles.dressed,r.mul(2.15)).g.div(.2825).clamp(.24,2.13).sub(1),o=p(.48,.81,i.y.abs()).mul(p(-.09,-.044,n.y).oneMinus()),c=a.mul(.78).sub(.2).mul(o);e.colorNode=h.rgb.mul(c.add(1)),e.roughnessNode=a.mul(-.086).mul(o).add(.847),t.masonry.flat||(e.normalNode=K(s,T,a.mul(o).mul(41e-5)))}(I,e):m.userData.stone104?(function(e,t,n,r){let a=t.userData.stone104,o=M,c=o.xz.dot(l(.938461,-.345385)),u=o.xz.dot(l(-.345385,-.938461)),d=a===`road`,f=a===`plinth`,m=a===`lining`,D=a===`edging`||a===`dressed`,N=l(c.add(o.y.mul(.371)),u.add(o.y.mul(.768))),O=x(r,N.mul(l(.004,.003))).r,P=x(r,N.mul(l(.063,.039))).r,Q=n.masonry.flat;if(d){let i=l(c.mul(.837).add(u.mul(.326)),u.mul(.837).sub(c.mul(.326))),a=x(n.masonry.tiles.dressed,i.mul(.941)).rgb.g.div(.2825).clamp(.27,1.73).sub(1),o=x(r,N.mul(.023)).r,d=h.rgb,f=y(E(.828,.856,.905),E(1.126,1.086,1.038),o);if(e.colorNode=d.mul(f).mul(a.mul(.304).add(1)).mul(O.mul(.177).add(.911)),e.roughnessNode=g.add(o.sub(.56).mul(.16)).sub(a.mul(.086)).clamp(.51,.96),Q)e.normalNode=T;else{let n=at(x(t.normalMap).rgb,l(t.normalScale.x,t.normalScale.y));e.normalNode=K(s,n,a.mul(51e-5))}return}let[,C,S,w,W,_]=rn[a],A=t.name.split(` `)[0].slice(4),j=V().mul(nn[A]/w),X=x(t.map,j).rgb,H=X.g.div(W).clamp(.1,2.1),b=x(n.masonry.patina,j.mul(.647).add(N.mul(.116))).g.div(.262).clamp(.27,1.92),F=O.sub(.5).mul(.219).add(P.sub(.5).mul(.13)).add(1),I=X.mul(E(...C)).mul(F).mul(b.sub(1).mul(m?.51:D?.254:.323).add(1)),L=v(1),R=null,z=H.sub(1).mul(-.166).add(S).add(P.sub(.5).mul(.117)).add(b.sub(1).mul(.073));if(m||D){let t=p(-.115,.136,o.y.add(P.sub(.5).mul(.097)).add(b.sub(1).mul(.087))).oneMinus(),n=p(.131,.167,o.y).mul(p(.38,.93,i.y)),r=y(E(1),E(.592,.575,.484),t);e.colorNode=I.mul(r),L=m?v(.823):n.mul(-.37).add(1.2),z=z.sub(t.mul(.081)).sub(n.mul(.118))}else if(f){let t=p(.17,.79,o.y.add(P.mul(.147))).oneMinus();e.colorNode=I.mul(y(E(1),E(.772,.7,.602),t))}else{let t=c.abs().sub(8.755).abs(),n=p(.12,1.09,t.add(O.sub(.5).mul(.48))).oneMinus(),r=p(.75,1.66,t).mul(p(2.82,3.94,t).oneMinus());L=r.mul(-.246).add(1.09);let i=I.mul(E(1.04,.942,.809)).add(E(.051,.038,.029)),o=y(I,i,n.mul(P.mul(.366).add(.223)));if(a!==`apron`){let e=U(`rim104`,`vec2`).mul(.6375),t=e.x.min(e.y),n=p(5e-4,P.mul(.041).add(.014),t).oneMinus(),r=p(.001,b.mul(.009).add(.005),t).oneMinus(),i=n.mul(O.mul(.21).add(.23)).mul(P.mul(.75).add(.65));o=y(o,o.mul(E(.59,.477,.342)),i),R=r.mul(b.sub(1.48)).mul(.00162),z=z.add(i.mul(.09))}e.colorNode=o,z=z.sub(r.mul(.095))}if(e.roughnessNode=z.clamp(.474,.955),Q)e.normalNode=T;else if(n.textureQuality<=2)e.normalNode=K(s,T,H.sub(1).mul(_*.61).mul(L));else{let n=function(e,t,n,r,i,a){let o=t.fwidth().mul(.48).max(1/e.image.width),s=l(o.x,0),c=l(0,o.y),u=t.dFdx(),d=t.dFdy(),f=t=>x(e,t).grad(u,d).g.div(n).clamp(.22,1.76),p=l(f(t.sub(s)).sub(f(t.add(s))),f(t.sub(c)).sub(f(t.add(c)))).mul(i/(2*r)).mul(a).div(o).clamp(-.37,.37);return at(E(p,1).mul(.5).add(.5))}(t.map,j,W,w,_,L);e.normalNode=R?K(s,n,R):n}}(I,m,e,d),t.weather++):C&&(m.userData.deck102?function(e,t){let n=U(`slat`,`vec4`),r=n.x,i=n.y,a=n.z,o=n.w,s=l(r.mul(2.71).add(o),i.mul(.131)),c=x(t,s).r,u=x(t,l(r.add(o),i).mul(l(.36,.094))).r,d=p(.365,.505,i.abs().div(a)),f=p(.13,.41,i.abs().div(a).add(u.sub(.5).mul(.146))).oneMinus(),m=S.y.abs(),D=l(r,i.abs().sub(a.mul(.362))).length(),M=p(.01,.037,D.add(c.sub(.5).mul(.014))).oneMinus(),N=u.mul(.36).add(c.mul(.44)).add(.2).mul(f).mul(m),O=h.rgb.mul(o.mul(.185).add(1.09)).mul(c.mul(.275).add(.87)),P=O.mul(E(1.38,1.47,1.56)).add(E(.059,.052,.043)),Q=y(O,P,N).mul(d.mul(-.3).add(1));e.colorNode=y(Q,E(.057,.023,.008),M.mul(.68)),e.roughnessNode=g.sub(N.mul(.156)).add(d.mul(.067)).clamp(.44,.98)}(I,d):Q?function(e,t,n){let r=M,i=r.xz.dot(l(.938461,-.345385)),a=r.xz.dot(l(-.345385,-.938461)),o=l(i,a),s=x(n,o.mul(l(.019,.008))).r,c=x(n,o.mul(l(.15,.057))).r;if(t===`B01.WheelDust`){let t=p(.43,.84,U(`color`,`vec3`).r).oneMinus();e.roughnessNode=_(.59,g.sub(t.mul(.164)));return}if(t===`B01.CurbStain`){let t=p(-.142,-.024,r.y).oneMinus(),n=p(.24,.74,s.mul(.71).add(c.mul(.29))).mul(t),i=h.rgb.mul(E(.98,.86,.69)).mul(c.mul(.26).add(.72));e.colorNode=y(i,i.mul(E(.64,.55,.39)).add(E(.037,.021,.009)),n),e.roughnessNode=y(g,.68,n.mul(.84));return}let u=i.abs().sub(8.735).abs(),d=p(.14,1.41,u.add(s.sub(.5).mul(.56))).oneMinus(),f=c.mul(.25).add(s.mul(.63)).add(.12).mul(d),m=h.rgb.mul(s.sub(.5).mul(.21).add(1)),D=m.mul(E(.99,.89,.75)).add(E(.065,.041,.021));e.colorNode=y(m,D,f.mul(.7)),e.roughnessNode=g.add(f.mul(.07)).min(.98)}(I,m.name,d):function(e,t){let n=M,r=l(n.xz.dot(l(.78,.97)),n.y.add(n.z.mul(.29))),i=cn(),a=x(i,r.mul(l(.091,.054))).r,o=x(i,r.mul(l(1.1,.51))).r,s=p(5,16,rt.sub(n).length()).oneMinus().mul(p(.21,t?.5:.95,n.y).oneMinus()).mul(p(t?.36:.53,t?.81:.79,y(a,o,t?.33:.4)));if(t){let t=h.rgb.mul(1.36).add(E(.044,.031,.018));e.colorNode=y(h.rgb,t,s.mul(.6)),e.roughnessNode=_(.4,g.sub(s.mul(.105)))}else e.colorNode=y(h.rgb,E(.116,.047,.019),s.mul(.52)),e.roughnessNode=y(g,.93,s)}(I,/BridgeOak|Plank/.test(m.name)),t.weather++),A){let t=U(`b01Surface`,`vec3`);I.roughnessNode=t.x,I.metalnessNode=t.y,I.emissiveNode=e.lanterns.emission(t.z)}else F&&(I.emissiveNode=e.lanterns.emission(B(F)));return I},advance(t){c.value=t,u.value=(e.fillLight?.intensity??0)*.033;for(let[e,t]of o)t.value=e.coverage.value}}}(e,d);e.gpu.advance=n.advance,e.model.traverse(r=>{if(!r.isMesh)return;let a=r.material;if(!t.has(a)){let o;a.isShaderMaterial&&a.uniforms.probeMap?(o=function(e,t){let n=e.uniforms,r=new I,a=x(n.probeMap.value),o=x(n.alternateMap.value),s=x(n.grain?.value??cn()),c=e=>B(n[e].value),l=e=>B(new G(...n[e].value));return r.name=e.name,r.transparent=!0,r.side=e.side,r.depthWrite=!1,r.forceSinglePass=!0,r.fragmentNode=oa(M,i,rt,c(`streetAlong`),c(`streetAcross`),a,o,N(a),s,N(s),c(`probePosition`),c(`alternatePosition`),l(`probePlane`),l(`alternatePlane`),B(new G(n.gain.value,n.haze.value,n.reflectanceGain.value,n.absorption.value)),l(`alternateOptical`),B(n.hasAlternate.value?n.splitS.value:-1e5),n.grain?U(`edgeMetres`,`vec4`):W(1),B(n.surfaceWear?.value??0),t.hour,t.lantern,t.shop),r}(a,e.lanterns),d.glass=(d.glass??0)+1):o=n.prepare(r),t.set(a,o)}r.material=t.get(a)}),d.materials=t.size},warm:async function(e){await e.tonePass?.ready},report:t,Display:dr,sky:ni}}export{sa as createGpu};