import { projection } from './screen.js';
import { contactSpace } from './contact.js';

// A short, view-space ray toward the actual sun fills the centimetres
// lost to shadow bias. Test only a thin slab around the ray, never the
// entire silhouette of a foreground object. Screen y grows downward.
const contactShadow=/* wgsl */`
fn penumbra(pos:vec3f,n:vec3f,phase:f32)->f32 {
  let d=-pos.z;
  if(d>=32. || p.air.w<=0.){return 0.;}
  let sun=vec3f(dot(p.eye[0].xyz,p.solar.xyz),-dot(p.eye[1].xyz,p.solar.xyz),dot(p.eye[2].xyz,p.solar.xyz));
  let cosine=dot(n,sun);
  if(cosine<.035){return 0.;}
  let size=vec2f(textureDimensions(depth));
  let bias=.0017+.42*d*p.view.w/size.y;
  let start=pos+n*bias;
  var mask=0.;
  for(var i=0;i<9;i++){
    let f=(f32(i)+.35+.64*phase)/9.;
    let t=.008+f*(.068+.18*f);
    let q=start+sun*t;
    if(-q.z<=p.view.x){break;}
    let st=.5+.5*q.xy/(-q.z*p.view.zw);
    if(any(st<=vec2f(0.))||any(st>=vec2f(1.))){break;}
    let other=linearDepth(textureLoad(depth,vec2i(st*size),0));
    let gap=-q.z-other;
    let limit=.019+d*.0018+.16*t;
    let hit=smoothstep(bias,2.5*bias,gap)*(1.-smoothstep(.55*limit,limit,gap));
    mask=max(mask,hit*(1.-f*f));
  }
  return mask*smoothstep(.035,.33,cosine)*(1.-smoothstep(16.,32.,d))*p.air.w;
}`;

// Horizon integration in three view-aligned slices. For a positive
// half-slice the projected cosine integral is
//   integral(0..h) cos(t-normalAngle) sin(t) dt.
// Store a transmission multiplier in RGB and receiver depth in alpha.
// A newly exposed horizon segment may return a little diffuse light
// from the *unfiltered* HDR scene. No feedback from previous frames.
const gather=(samples,bounce,shadows)=>/* wgsl */`
struct Params {
  range:vec4f,view:vec4f,air:vec4f,film:vec4f,effects:vec4f,solar:vec4f,frame:vec4f,eye:mat4x4f
};
@group(0) @binding(0) var<uniform> p:Params;
${projection(samples)}
${bounce?'@group(0) @binding(2) var radiance:texture_2d<f32>;':''}
${contactSpace}
${shadows?contactShadow:''}
fn arc(h:f32,nx:f32,nz:f32)->f32 {
  let s=sin(h);
  return .5*(nz*s*s+nx*(h-s*cos(h)));
}
@fragment fn resolve(@builtin(position) frag:vec4f)->@location(0) vec4f {
  let last=vec2i(textureDimensions(depth))-1;
  let px=min(vec2i(frag.xy*2.),last);
  let pos=reconstruct(px);
  let d=-pos.z;
  if(d>=85.){return vec4f(1.,1.,1.,d);}
  let normal=cross(slope(pos,px,vec2i(1,0)),slope(pos,px,vec2i(0,1)));
  let n=normal*inverseSqrt(max(1.e-18,dot(normal,normal)));
  let view=normalize(-pos);
  let nz=clamp(dot(n,view),.0001,1.);
  let phase=fract(52.982*fract(dot(frag.xy,vec2f(.06711056,.00583715))));
  let angle=1.04719755*phase;
  var dir=vec2f(cos(angle),sin(angle));
  let turn=mat2x2f(.5,.8660254,-.8660254,.5);
  let radius=.82;
  let extent=clamp(radius*.5*f32(textureDimensions(depth).y)/(d*p.view.w),4.,136.);
  let epsilon=.0018+.47*d*d/(16777216.*p.view.x);
  var darkness=0.;
  var indirect=vec3f(0.);
  for(var slice=0;slice<3;slice++){
    let tangent=normalize(vec3f(dir,0.)-view*dot(dir,view.xy));
    let nx=dot(n,tangent);
    let len=max(.0001,sqrt(nx*nx+nz*nz));
    let azimuth=atan2(nx,nz);
    for(var side=-1;side<=1;side+=2){
      let signSide=f32(side);
      let end=1.57079633+signSide*azimuth;
      let start=-signSide*nx/len;
      var horizon=start;
      var incoming=vec3f(0.);
      let jitter=fract(phase+.381966*f32(slice)+.245*signSide);
      for(var stepIndex=0;stepIndex<5;stepIndex++){
        let f=(f32(stepIndex)+.2+.72*jitter)/5.;
        let stepPx=max(1.55,(.07*f+.93*f*f)*extent);
        let point=px+vec2i(round(dir*(stepPx*signSide)));
        if(any(point<vec2i(0))||any(point>last)){break;}
        let delta=reconstruct(point)-pos;
        let r2=dot(delta,delta);
        if(r2>radius*radius || dot(delta,n)<epsilon){continue;}
        let cosine=(dot(delta,view)-epsilon)*inverseSqrt(max(1.e-8,r2));
        let candidate=mix(start,cosine,1.-smoothstep(.01*radius*radius,radius*radius,r2));
        if(candidate>horizon){
          ${bounce?`let rgb=max(textureLoad(radiance,point,0).rgb,vec3f(0.));
          incoming+=(candidate-horizon)*rgb/(1.+dot(rgb,vec3f(.22,.62,.16)));` : ''}
          horizon=candidate;
        }
      }
      if(horizon>start+.001){
        let h=clamp(acos(clamp(horizon,-1.,1.)),0.,end);
        let covered=max(0.,arc(end,nx*signSide,nz)-arc(h,nx*signSide,nz));
        darkness+=covered;
        ${bounce?'indirect+=covered*min(vec3f(1.25),incoming/(horizon-start));':''}
      }
    }
    dir=turn*dir;
  }
  let fade=(1.-smoothstep(42.,85.,d))/3.;
  let shadow=${shadows?'penumbra(pos,n,phase)':'0.'};
  let ao=min(.78,darkness*fade);
  let transmission=exp(-p.air.y*ao*vec3f(.83,.86,.91)-shadow*vec3f(.25,.274,.294));
  return vec4f(transmission+indirect*(.39*fade),d);
}`;

const finish=/* wgsl */`
@group(0) @binding(5) var contactTexture:texture_2d<f32>;
fn shadeContact(color:vec3f,frag:vec2f,d:f32)->vec3f{
  if(d>=85.){return color;}
  let coord=frag*.5-.75;
  let px=vec2i(floor(coord));
  let f=fract(coord);
  let last=vec2i(textureDimensions(contactTexture))-1;
  var sum=vec3f(.0125);
  var total=.0125;
  for(var y=0;y<=1;y++){for(var x=0;x<=1;x++){
    let coverage=select(1.-f.x,f.x,x==1)*select(1.-f.y,f.y,y==1);
    let sampleLight=textureLoad(contactTexture,clamp(px+vec2i(x,y),vec2i(0),last),0);
    let delta=(sampleLight.w-d)/(.028+.011*d);
    let w=(coverage+.0125)/(1.+delta*delta);
    sum+=sampleLight.rgb*w;
    total+=w;
  }}
  let ambient=sum/total;
  if(p.air.z>0.){return ambient;}
  let weight=1.-.36*smoothstep(.38,1.95,dot(color,vec3f(.21,.72,.07)));
  return color*mix(vec3f(1.),ambient,weight);
}
`;

export function indirectLight(samples,omit=[]){
  const bounce=!omit.includes('bounce'),shadows=!omit.includes('contact');
  return {shader:gather(samples,bounce,shadows),finish,bounce,shadows};
}
