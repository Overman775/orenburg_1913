import { NodeMaterial } from 'three/webgpu';
import { Vector4 } from 'three';
import { attribute, cameraPosition, normalWorld, positionWorld, sampler, texture, uniform, vec4, wgslFn } from 'three/tsl';
import { paneGrain } from '../pane-edges.js';

// Translate the local parallax correction and two air/glass interfaces of
// glass-probes.js to a fragment node. Distances and edge masks are in metres.
const windowLight=wgslFn(`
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
}`);

export function gpuGlass(source,lights){
  const u=source.uniforms;
  const m=new NodeMaterial();
  const first=texture(u.probeMap.value),second=texture(u.alternateMap.value);
  const noise=texture(u.grain?.value??paneGrain());
  const param=name=>uniform(u[name].value);
  const tuple=name=>uniform(new Vector4(...u[name].value));
  m.name=source.name;
  m.transparent=true;
  m.side=source.side;
  m.depthWrite=false;
  m.forceSinglePass=true;
  m.fragmentNode=windowLight(positionWorld,normalWorld,cameraPosition,param('streetAlong'),param('streetAcross'),
    first,second,sampler(first),noise,sampler(noise),param('probePosition'),param('alternatePosition'),
    tuple('probePlane'),tuple('alternatePlane'),uniform(new Vector4(u.gain.value,u.haze.value,u.reflectanceGain.value,u.absorption.value)),
    tuple('alternateOptical'),uniform(u.hasAlternate.value?u.splitS.value:-1e5),
    u.grain?attribute('edgeMetres','vec4'):vec4(1),uniform(u.surfaceWear?.value??0),lights.hour,lights.lantern,lights.shop);
  return m;
}
