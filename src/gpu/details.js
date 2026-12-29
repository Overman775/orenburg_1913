import { InterleavedBuffer, InterleavedBufferAttribute } from 'three';
import {
  Fn, attribute, cameraPosition, materialColor, materialRoughness, max, mix,
  modelWorldMatrix, modelWorldMatrixInverse, normalGeometry, normalLocal, normalView, positionGeometry,
  output, positionLocal, positionView, positionViewDirection, positionWorld, screenCoordinate, smoothstep, texture, uniform,
  vec2, vec3, vec4, wgslFn,
} from 'three/tsl';
import { luminousKind } from '../window-field.js';
import { paneGrain } from '../pane-edges.js';
import { finishNode,handleNode } from './joinery.js';
import { mineralFinish,channelSilt } from './masonry.js';
import { motionBase } from '../optics-state.js';

// Metric coordinates after instancing. The clock rotates around its actual
// mounting bar, and only its two hands advance with the animation time.
const wind=wgslFn(`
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
}`);

function warp(node,kind,time){
  const p=modelWorldMatrix.mul(vec4(positionLocal,1)).xyz;
  const offset=wind(p,time,kind,kind===2?attribute('sail','vec2'):vec2(0),kind===3?attribute('dial','vec4'):vec4(0));
  node.positionNode=positionLocal.add(modelWorldMatrixInverse.mul(vec4(offset,0)).xyz);
}

function weather(node,boards) {
  const p=positionWorld;
  const at=vec2(p.xz.dot(vec2(.78,.97)),p.y.add(p.z.mul(.29)));
  const grain=paneGrain();
  const blotch=texture(grain,at.mul(vec2(.091,.054))).r;
  const pores=texture(grain,at.mul(vec2(1.1,.51))).r;
  const near=smoothstep(5,16,cameraPosition.sub(p).length()).oneMinus();
  const amount=near.mul(smoothstep(.21,boards?.50:.95,p.y).oneMinus())
    .mul(smoothstep(boards?.36:.53,boards?.81:.79,mix(blotch,pores,boards?.33:.4)));
  if(boards){
    const polished=materialColor.rgb.mul(1.36).add(vec3(.044,.031,.018));
    node.colorNode=mix(materialColor.rgb,polished,amount.mul(.60));
    node.roughnessNode=max(.4,materialRoughness.sub(amount.mul(.105)));
  }else{
    node.colorNode=mix(materialColor.rgb,vec3(.116,.047,.019),amount.mul(.52));
    node.roughnessNode=mix(materialRoughness,.93,amount);
  }
}

// All wear masks are anchored to the geometry. Exposed centres are paler
// and smoother, the cut ends darken, and the forged heads leave a narrow halo.
function oak(node,grain){
  const slat=attribute('slat','vec4');
  const x=slat.x,y=slat.y,span=slat.z,warmth=slat.w;
  const u=vec2(x.mul(2.71).add(warmth),y.mul(.131));
  const streak=texture(grain,u).r;
  const coarse=texture(grain,vec2(x.add(warmth),y).mul(vec2(.36,.094))).r;
  const end=smoothstep(.365,.505,y.abs().div(span));
  const tread=smoothstep(.13,.41,y.abs().div(span).add(coarse.sub(.5).mul(.146))).oneMinus();
  const face=normalGeometry.y.abs();
  const head=vec2(x,y.abs().sub(span.mul(.362))).length();
  const oxide=smoothstep(.010,.037,head.add(streak.sub(.5).mul(.014))).oneMinus();
  const dust=coarse.mul(.36).add(streak.mul(.44)).add(.20).mul(tread).mul(face);
  const wood=materialColor.rgb.mul(warmth.mul(.185).add(1.09)).mul(streak.mul(.275).add(.87));
  const sunbleached=wood.mul(vec3(1.38,1.47,1.56)).add(vec3(.059,.052,.043));
  const scrubbed=mix(wood,sunbleached,dust).mul(end.mul(-.30).add(1));
  node.colorNode=mix(scrubbed,vec3(.057,.023,.008),oxide.mul(.68));
  node.roughnessNode=materialRoughness.sub(dust.mul(.156)).add(end.mul(.067)).clamp(.44,.98);
}

function groundFinish(node,material,grain){
  const p=positionWorld;
  const t=p.xz.dot(vec2(.938461,-.345385));
  const s=p.xz.dot(vec2(-.345385,-.938461));
  const uv=vec2(t,s);
  const broad=texture(grain,uv.mul(vec2(.019,.008))).r;
  const grit=texture(grain,uv.mul(vec2(.15,.057))).r;
  if(material==='B01.WheelDust'){
    // Wheel marks come from surveyed profile colours and geometry. Only
    // the compressed trough is a little smoother than the powder at its rim.
    const press=smoothstep(.43,.84,attribute('color','vec3').r).oneMinus();
    node.roughnessNode=max(.59,materialRoughness.sub(press.mul(.164)));
    return;
  }
  if(material==='B01.CurbStain'){
    const low=smoothstep(-.142,-.024,p.y).oneMinus();
    const deposit=smoothstep(.24,.74,broad.mul(.71).add(grit.mul(.29))).mul(low);
    const bed=materialColor.rgb.mul(vec3(.98,.86,.69)).mul(grit.mul(.26).add(.72));
    node.colorNode=mix(bed,bed.mul(vec3(.64,.55,.39)).add(vec3(.037,.021,.009)),deposit);
    node.roughnessNode=mix(materialRoughness,.68,deposit.mul(.84));
    return;
  }
  // Powder from the road collects in a broad, interrupted band along
  // the kerb. Preserve the original darker stains at the rainwater outlets.
  const edge=t.abs().sub(8.735).abs();
  const foot=smoothstep(.14,1.41,edge.add(broad.sub(.5).mul(.56))).oneMinus();
  const dust=grit.mul(.25).add(broad.mul(.63)).add(.12).mul(foot);
  const tile=materialColor.rgb.mul(broad.sub(.5).mul(.21).add(1.));
  const sand=tile.mul(vec3(.99,.89,.75)).add(vec3(.065,.041,.021));
  node.colorNode=mix(tile,sand,dust.mul(.70));
  node.roughnessNode=materialRoughness.add(dust.mul(.07)).min(.98);
}

// Bind the same skeleton texture as Three's vertex skinning. The gradients
// from horse-skin.js describe the extra Jacobian around each moving joint.
const coatNormal=wgslFn(`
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
}`);

// WebGPU guarantees eight vertex buffers. Pack the three gradients into one
// snorm16x4 stream, shared across the original mesh and all its index LODs.
function packGradients(world,mesh){
  const keys=['bayGradY','bayGradZ','bayGradW'];
  const geom=mesh.geometry;
  if(geom.attributes.bayGradY.isInterleavedBufferAttribute)return;
  const count=geom.attributes.position.count;
  const stream=new InterleavedBuffer(new Int16Array(12*count),12);
  const views=world.geometryLod?.views.get(geom)??[];
  for(const [j,key] of keys.entries()){
    const src=geom.attributes[key].array;
    for(let i=0;i<count;i++){
      const at=i*12+j*4;
      for(let k=0;k<3;k++)stream.array[at+k]=src[i*3+k];
    }
    const attr=new InterleavedBufferAttribute(stream,4,j*4,true);
    geom.setAttribute(key,attr);
    for(const level of views)level.geometry.setAttribute(key,attr);
  }
}

function mare(node,mesh){
  const skeleton=mesh.skeleton;
  if(!skeleton.boneTexture)skeleton.computeBoneTexture();
  const bones=texture(skeleton.boneTexture);
  const bind=uniform(mesh.bindMatrix),inverse=uniform(mesh.bindMatrixInverse);
  node.positionNode=Fn(()=>{
    normalLocal.assign(coatNormal(positionGeometry,normalGeometry,normalLocal,bones,bind,inverse,
      attribute('skinIndex','uvec4'),attribute('skinWeight','vec4'),
      ...['Y','Z','W'].map(k=>attribute('bayGrad'+k,'vec4').xyz)));
    return positionLocal;
  })();
  node.castShadowPositionNode=positionLocal;
}

export function streetMaterials(world,stats){
  const registry=world.renderer.library;
  const owners=new Map(),coverage=new Map();
  const time=uniform(0);
  const foliageFill=uniform(0);
  const wearGrain=paneGrain();
  for(const {clock,meshes} of world.streetLife?.actors.values()??[]){
    if(!coverage.has(clock))coverage.set(clock,uniform(1));
    for(const mesh of meshes){
      owners.set(mesh.material,clock);
      const proxy=world.geometryLod?.shadowMeshes.get(mesh);
      if(proxy)proxy.material=mesh.material;
    }
  }
  stats.clocks=coverage.size;
  stats.motion=0;
  stats.weather=0;
  stats.hide=0;
  function prepare(mesh){
    const m=mesh.material;
    const clock=owners.get(m);
    const motion=!world.finish?0:m.userData.shopClock?3:m.name==='B01.Canvas'?2:(m.name==='B01.Foliage'||m.userData.gardenLeaf||m.userData.gardenBough)?1:0;
    const stone=world.ground && /^B01\.(WheelDust|Footstone[BC]?|CurbStain)$/.test(m.name);
    const surface=world.finish && (stone||/^B01\.(BridgeOak|Plank|Iron|Flashing)$/.test(m.name));
    const flat=mesh.geometry.hasAttribute('b01Surface');
    const hide=mesh.isSkinnedMesh && mesh.geometry.hasAttribute('bayGradW');
    const stock=m.userData.finish104;
    const bank=m.name==='B01.Land_Silt'&&world.masonry;
    const lit=luminousKind(m.name);
    if(!lit&&!clock&&!motion&&!surface&&!flat&&!hide&&!stock&&!m.userData.handle104&&!m.userData.stone104&&!bank)return m;

    const node=registry.fromMaterial(m);
    if(m.userData.gardenLeaf){
      // Light returning through thin foliage in the shaded half of a
      // spray. Driven by the sky fill, so it follows the time selector.
      node.emissiveNode=materialColor.rgb.mul(foliageFill).mul(vec3(1.08,1.,.67));
      // Counter loss of small leaves as coverage is averaged into mip levels.
      node.alphaTestNode=mix(.365,.238,smoothstep(19.,64.,positionView.z.negate()));
    }
    if(m.userData.handle104)handleNode(node,wearGrain);
    if(stock){
      finishNode(node,stock,wearGrain,world.masonry.tiles.relief);
      (stats.joinery??={})[stock]=[node.map.name,node.customProgramCacheKey()];
    }
    if(clock){
      if(!clock.continuous){
        const threshold=screenCoordinate.xy.floor().dot(vec2(.06711056,.00583715)).fract().mul(52.982).fract();
        node.maskNode=threshold.lessThan(coverage.get(clock));
        node.maskShadowNode=node.maskNode;
      }
      if(!m.transparent)node.outputNode=vec4(output.rgb,uniform(motionBase+clock.motionIndex));
      if(m.transparent && /^ACT\.(Cornea|Spectacle)$/.test(m.name)){
        const edge=m.name==='ACT.Cornea'?.18:.30;
        const grazing=normalView.dot(positionViewDirection).abs().saturate().oneMinus().pow(5);
        node.opacityNode=mix(m.opacity,edge,grazing);
      }
    }
    if(hide){packGradients(world,mesh);mare(node,mesh);stats.hide++;}
    if(motion){warp(node,motion,time);stats.motion++;}
    else if(bank)channelSilt(node,world);
    else if(m.userData.stone104){
      mineralFinish(node,m,world,wearGrain);
      stats.weather++;
    }
    else if(surface){
      if(m.userData.deck102)oak(node,wearGrain);
      else if(stone)groundFinish(node,m.name,wearGrain);
      else weather(node,/BridgeOak|Plank/.test(m.name));
      stats.weather++;
    }
    if(flat){
      const props=attribute('b01Surface','vec3');
      node.roughnessNode=props.x;
      node.metalnessNode=props.y;
      node.emissiveNode=world.lanterns.emission(props.z);
    }else if(lit)node.emissiveNode=world.lanterns.emission(uniform(lit));
    return node;
  }
  return {prepare,advance(seconds){
    time.value=seconds;
    foliageFill.value=(world.fillLight?.intensity??0)*.033;
    for(const [clock,mask] of coverage)mask.value=clock.coverage.value;
  }};
}
