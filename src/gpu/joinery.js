// Shader inputs are in metres in a board's own frame; world coordinates
// are only used for the effects of weather, so the timber never swims.
import {attribute, float, materialColor,mix, normalView, positionView, positionWorld, smoothstep, texture, uv,
  vec2, vec3, vec4, wgslFn} from 'three/tsl';
import reliefProfiles from '../relief105.json' with {type:'json'};
import recipes from '../surfaces104.json' with {type:'json'};

// A full-height stile is one timber, but a wide panel is assembled out of
// narrower boards. The joins remain inside the moulded framing. Filter their
// screen footprint instead of turning distant doorways into striped grids.
const stockChart=wgslFn(`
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
`);

// Surface gradient in the camera tangent plane. The height is a material
// quantity, not a screen-space contrast filter. Suppress extreme gradients
// along silhouettes, at clipped bevels and on subpixel wood grain.
export const materialNormal=wgslFn(`
fn b01FaceRelief(p:vec3f,n:vec3f,h:f32) -> vec3f {
  let a=dpdx(p);
  let b=dpdy(p);
  let ax=cross(b,n);
  let ay=cross(n,a);
  let area=dot(ax,a);
  let g=(ax*dpdx(h)+ay*dpdy(h))*sign(area)/max(abs(area),1.e-10);
  return normalize(n-g/(1.+1.85*length(g)));
}
`);

// One mipmapped texture for tangent slopes and roughness. Full-resolution
// luma holds the gradient across a board, the chroma pair holds the finer
// longitudinal derivative and the coating.
const coating=wgslFn(`
fn b01Coating(src:vec3f,q:vec2f,scale:vec2f) -> vec3f {
  let c=dot(src,vec3f(.299,.587,.114));
  let normalXY=vec2f(c-128./255.,(src.x-c)/1.402);
  let flip=vec2f(1.)-2.*step(vec2f(.5),fract(q*.5));
  let gloss=(src.z-c)/(1.772*.93);
  return vec3f(normalXY*scale*flip,gloss);
}
`);

// Use the uninterrupted chart for partial derivatives. Its sign and its
// metric are valid on a jamb, a handrail, or a mirrored upper-storey face.
// Never differentiate the jump between two independently cut boards.
const reliefNormal=wgslFn(`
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
`);

const woodFilm=wgslFn(`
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
`);

function thumb(){
  const g=attribute('grip104','vec2').abs().mul(8);
  return vec2(g.x.sub(.069),g.y.sub(.064).max(0));
}

export function handleNode(node,grain){
  const p=thumb();
  const spot=texture(grain,uv().mul(1.65)).r;
  const burnish=smoothstep(.008,.043,p.length().add(spot.sub(.5).mul(.008))).oneMinus();
  const brass=materialColor.rgb.mul(vec3(.81,.77,.83));
  node.colorNode=mix(brass.mul(vec3(.67,.69,.77)),brass.mul(1.25),burnish);
  node.roughnessNode=mix(.54,.241,burnish).add(spot.sub(.5).mul(.127));
  node.metalnessNode=float(.846);
}
export function finishNode(node,mat,grain,fields){
  const [map,rgb,rough,,,mean,depth]=recipes[mat];
  const coord=uv(),world=positionWorld;
  const flat=map==='lime',pole=mat==='Post'||mat==='Pitch';
  const stock=flat||pole?null:attribute('stock','vec4').mul(16);
  const chart=stock?stockChart(stock,coord):vec4(coord,1,1);
  // Keep the filter gradients of the uninterrupted grain coordinate,
  // even when the offset changes at an actual board joint.
  const texel=texture(node.map,chart.xy).grad(coord.dFdx(),coord.dFdy()).rgb;
  const ratio=texel.g.div(mean).clamp(.08,2.45);
  const profile=reliefProfiles[map];
  const ratioHeight=depth/recipes[profile.key][6];
  const data=texture(fields[map],chart.xy).grad(coord.dFdx(),coord.dFdy()).rgb;
  const gain=ratioHeight*(flat?1.88:map==='paint'?1.34:map==='oak'?1.22:1.24);
  const physical=coating(data,chart.xy,vec2(gain*profile.width/profile.kx,gain*profile.height/profile.ky)).toVar();
  // Coarse patches and open pores gather fine dust. The mask is tied to
  // the finish, so it follows the piece rather than the moving camera.
  const open=smoothstep(.034,.147,physical.b);
  const albedo=texel.mul(vec3(...rgb)).mul(open.mul(flat?-.093:map==='oak'?-.129:-.078).add(1));
  const plan=vec2(world.x.add(world.z.mul(.743)),world.y);
  const wide=texture(grain,plan.mul(vec2(.012,.0044))).r;
  const fine=texture(grain,plan.mul(vec2(.086,.042))).r;
  let relief,slopes=physical.xy;
  if(flat){
    // Hand-floated lime, lighter on mouldings with a little splash-back
    // on the lower wall. No artificial joints on stucco.
    const ankle=smoothstep(.21,wide.mul(.32).add(.94),world.y).oneMinus();
    const grime=wide.mul(.075).add(fine.mul(.055)).add(.933);
    const coat=mix(albedo,albedo.mul(vec3(.85,.802,.731)),ankle.mul(fine.mul(.9).add(.23)));
    node.colorNode=coat.mul(grime);
    relief=fine.sub(.5).mul(.00036);
    node.roughnessNode=physical.b.add(rough).add(ankle.mul(.055)).clamp(.59,.979);
  }else{
    const delta=stock?stock.xy.fwidth().length():world.fwidth().length();
    const touch=stock?smoothstep(.019,.101,thumb().length().add(fine.sub(.5).mul(.06))).oneMinus():float(0);
    const grit=texture(grain,coord.mul(vec2(.413,.872))).r;
    const surface=woodFilm(albedo,ratio,vec2(mix(fine,grit,.44),wide),chart.zw,world.y,vec4(map==='paint'?1:0,delta,depth,touch));
    node.colorNode=surface.rgb;
    slopes=physical.xy.mul(touch.mul(-.57).add(1));
    relief=surface.w;
    node.roughnessNode=physical.b.add(rough)
      .add(wide.sub(.5).mul(.138)).add(smoothstep(.22,.83,world.y).oneMinus().mul(.124)).sub(touch.mul(.139)).clamp(.286,.92);
  }
  node.normalNode=reliefNormal(positionView,normalView,coord,relief,slopes);
}
