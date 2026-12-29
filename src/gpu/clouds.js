// Reuse the density field and the cloud target across all four periods.
// Retrace only on a change of sky. Wind moves the angular lookup between frames.
import {OrthographicCamera, Mesh, PlaneGeometry, RenderTarget, RepeatWrapping, Scene, Vector4} from 'three';
import {NodeMaterial} from 'three/webgpu';
import {wgslFn,uniform,texture3D,texture,positionGeometry,vec4,screenUV,sampler,
  cameraWorldMatrix,cameraProjectionMatrixInverse} from 'three/tsl';
import {makeNoise} from '../summer-sky.js';

const trace=wgslFn(`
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
}`);
const skyLight=wgslFn(`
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
}`);
export function gpuSky(renderer,direction,coverage) {
  const deck=new RenderTarget(3072,768,{depthBuffer:false,stencilBuffer:false});
  deck.texture.wrapS=RepeatWrapping;
  const light=uniform(direction.clone()),seconds=uniform(0),hour=uniform(new Vector4(0,0,0,0));
  const amount=uniform(coverage),capture=new OrthographicCamera(-1,1,1,-1,.01,2);
  const noise=makeNoise(),volume=texture3D(noise);
  const scene=new Scene(), material=new NodeMaterial();
  const plane=new PlaneGeometry(2,2);
  material.vertexNode=vec4(positionGeometry.xy,0,1);
  material.fragmentNode=trace(screenUV,light,amount,volume,sampler(volume));
  material.depthTest=material.depthWrite=material.toneMapped=false;
  const quad=new Mesh(plane,material);
  quad.frustumCulled=false;scene.add(quad);
  function relight(d,look,cover){
    hour.value.fromArray(look);
    amount.value=cover;
    light.value.copy(d);
    const previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(deck);
      renderer.render(scene,capture);
    }finally{
      renderer.setRenderTarget(previous);
    }
  }
  relight(direction,[0,0,0,0],coverage);
  const m=new NodeMaterial(),layer=texture(deck.texture);
  m.vertexNode=vec4(positionGeometry.xy,0,1);
  m.fragmentNode=skyLight(screenUV,cameraProjectionMatrixInverse,cameraWorldMatrix,light,seconds,hour,layer,sampler(layer));
  m.depthWrite=m.toneMapped=false;
  const mesh=new Mesh(plane,m);
  mesh.name='Летнее небо';
  mesh.frustumCulled=false;mesh.renderOrder=5000;mesh.raycast=()=>{};
  return {mesh,relight,update(t,d){seconds.value=t;light.value.copy(d)},
    dispose(){material.dispose();noise.dispose();deck.dispose();plane.dispose();m.dispose();}};
}
