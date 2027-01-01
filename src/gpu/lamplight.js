import {DataTexture,LinearFilter,Light,Vector4} from 'three';
import {AnalyticLightNode} from 'three/webgpu';
import {If,cameraViewMatrix,positionWorld,sampler,texture,uniform,vec3,vec4,wgslFn} from 'three/tsl';
import {fromLocal} from '../coordinates.js';
import {field,streetLamps,entryLamps,windowField} from '../window-field.js';

// At most one of the seven lamps reaches a fragment. Their centres are
// over 30 metres apart and the light falls to zero before each boundary.
const f=x=>x.toFixed(6);
const pole=streetLamps.map(([s,t,y,power],i)=>{
  const pos=fromLocal(s,t,y).toArray().map(f).join(',');
  const limit=i===0?'':',s>'+f((s+streetLamps[i-1][0])*.5);
  return i?'lamp=select(lamp,vec4f('+pos+','+f(power)+')'+limit+');':'var lamp=vec4f('+pos+','+f(power)+');';
}).join('\n');
// At both corners a street pole and a low wall lantern are close in s.
const doors=entryLamps.map(([s,t,h,p],i)=>{
  const point=fromLocal(s,t,h).toArray().map(f).join(',');
  return 'let l'+i+'=vec3f('+point+'); lamp=select(lamp,vec4f(l'+i+','+f(p)+'),dot(l'+i+'-pt,l'+i+'-pt)<dot(lamp.xyz-pt,lamp.xyz-pt));';
}).join('\n');
// Same projected irradiance bands as WebGL. Modulate diffuse sky only.
const skyVisibility=wgslFn(`
fn skyVisibility(pt:vec3f,atlas:texture_2d<f32>,tap:sampler)->vec3f {
  let s=dot(pt.xz,vec2f(-.345388,-.938460));
  let t=dot(pt.xz,vec2f(.938460,-.345388));
  let side=abs(t);
  let ground=1.-smoothstep(.25,1.35,pt.y);
  let row=mix(select(68.,48.,t<0.)+clamp(pt.y-.19,.28,19.72),clamp(t+24.,.28,47.72),ground);
  let fit=smoothstep(-24.,-18.,s)*(1.-smoothstep(271.,280.,s))*(1.-smoothstep(18.,23.,side))*(1.-smoothstep(15.,20.,pt.y));
  let amount=mix(.46*smoothstep(8.,11.,side),.57,ground);
  let value=textureSampleLevel(atlas,tap,vec2f((s+24.)/304.,row/88.),0.).rgb;
  return mix(vec3f(1.),value,fit*amount);
}`);

const nearest=wgslFn(`
fn closestLantern(pt:vec3f)->vec4f{
  let s=dot(pt.xz,vec2f(-.345388,-.938460));
  ${pole}
  ${doors}
  return vec4f(lamp.xyz-pt,lamp.w);
}`);

const room=wgslFn(`
fn windowVector(pt:vec3f,atlas:texture_2d<f32>,tap:sampler)->vec4f{
  let axis=vec2f(-.345388,-.93846);
  let transverse=vec2f(.93846,-.345388);
  let st=vec2f(dot(axis,pt.xz),dot(transverse,pt.xz));
  let uv=(st-vec2f(${f(field.s)},${f(field.t)}))/vec2f(${f(field.length)},${f(field.width*2)});
  let layer=step(4.46,pt.y);
  let p=textureSampleLevel(atlas,tap,uv+vec2f(0.,.5*layer),0.);
  let delta=(p.xy*255.-128.)/15.;
  let d=axis*delta.x+transverse*delta.y;
  let fade=smoothstep(.0,.58,abs(pt.y-4.46))*(1.-smoothstep(8.2,9.9,pt.y));
  return vec4f(d.x,p.b*12.75-pt.y,d.y,p.a*fade);
}`);

const glow=wgslFn(`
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
}`);

// One light node for the whole street. Passing pedestrians and the coach
// take the same two physically shaded contributions as the fixed street.
class StreetLight extends Light {
  constructor(nodes){
    super(0xffffff,1);
    this.name='Свет фонарей и витрин';
    this.nodes=nodes;
  }
}
class StreetLightNode extends AnalyticLightNode {
  static get type(){return 'StreetLightNode'}
  setup(builder){
    const {lantern,shop,level,sky}=this.light.nodes;
    if(sky)builder.context.irradiance.mulAssign(sky);
    const source=(v,color,power)=>{
      const direction=cameraViewMatrix.mul(vec4(v.xyz,0)).xyz;
      const lightDirection=direction.div(direction.dot(direction).max(.0001).sqrt());
      builder.lightsNode.setupDirectLight(builder,this,{
        lightDirection,lightColor:color.mul(power).mul(level),
      });
    };
    If(level.greaterThan(.001),()=>{
      const d=lantern.xyz.dot(lantern.xyz);
      const reach=lantern.w.lessThan(.4).select(67,220);
      const fade=d.div(reach).pow2().oneMinus().saturate().pow2();
      source(lantern,vec3(1,.641,.327),fade.mul(lantern.w).mul(52).div(d.add(.89)));
      const q=shop.xyz.dot(shop.xyz);
      source(shop,vec3(1,.533,.21),shop.w.mul(6.6).div(q.add(1.64)));
    });
  }
}
StreetLight.registerNode(StreetLightNode);

export function setStreetLights(world){
  const {meshes,windows}=world.openings??{meshes:0,windows:[]};
  const map=windowField(windows);
  const image=new DataTexture(map.data,map.width,map.height);
  image.name='Окна вдоль Николаевской';
  image.minFilter=image.magFilter=LinearFilter;
  image.needsUpdate=true;
  const atlas=texture(image);
  const level=uniform(0),hour=uniform(new Vector4(1,1,1,0));
  const lantern=nearest(positionWorld);
  const shop=room(positionWorld,atlas,sampler(atlas));
  const field=world.skyField && texture(world.skyField);
  const sky=field && skyVisibility(positionWorld,field,sampler(field));
  if(world.openings)world.scene.add(new StreetLight({lantern,shop,level,sky}));
  const stats={fixtures:streetLamps.length+(world.front109?entryLamps.length:0),glass:meshes,
    lower:windows.filter(f=>!f.level).length,upper:windows.filter(f=>f.level).length,bytes:map.data.length};
  return {stats,hour,lantern,shop,
    set(profile){
      level.value=profile.sky[3];
      hour.value.set(...profile.glass,level.value);
    },
    emission:kind=>glow(kind,positionWorld,lantern,shop,level),
  };
}
