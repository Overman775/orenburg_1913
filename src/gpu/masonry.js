import {attribute,float,materialColor,materialRoughness,mix,normalMap,normalView,normalWorld,positionView,
  positionWorld,smoothstep,texture,uv,vec2,vec3} from 'three/tsl';
import {elevations} from '../masonry.js';
import courses from '../stone104.json' with {type:'json'};
import {materialNormal} from './joinery.js';

// Compute a tangent-space normal from the local height field. The filter
// footprint follows the physical texel size and viewing distance, including
// oblique views. No screen-space embossing or baked direction of light.
function normalOfStone(tile,coord,mean,metres,depth,rate){
  const gradient=coord.fwidth().mul(.48).max(1/tile.image.width);
  const u=vec2(gradient.x,0),v=vec2(0,gradient.y);
  const dx=coord.dFdx(),dy=coord.dFdy();
  const height=sample=>texture(tile,sample).grad(dx,dy).g.div(mean).clamp(.22,1.76);
  const slopes=vec2(height(coord.sub(u)).sub(height(coord.add(u))),
    height(coord.sub(v)).sub(height(coord.add(v))))
    .mul(depth/(2*metres)).mul(rate).div(gradient).clamp(-.37,.37);
  return normalMap(vec3(slopes,1).mul(.5).add(.5));
}

// These few deposits share the stone grain, without another network load.
export function channelSilt(node,world){
  const p=positionWorld;
  const axes=vec2(p.xz.dot(vec2(.749,-.663)),p.xz.dot(vec2(-.663,-.749)));
  const fine=texture(world.masonry.tiles.dressed,axes.mul(2.15)).g.div(.2825).clamp(.24,2.13).sub(1);
  const soil=smoothstep(.48,.81,normalWorld.y.abs()).mul(smoothstep(-.09,-.044,p.y).oneMinus());
  const shift=fine.mul(.78).sub(.2).mul(soil);
  node.colorNode=materialColor.rgb.mul(shift.add(1));
  node.roughnessNode=fine.mul(-.086).mul(soil).add(.847);
  if(!world.masonry.flat)node.normalNode=materialNormal(positionView,normalView,fine.mul(soil).mul(.00041));
}

export function mineralFinish(node,src,world,grain){
  const kind=src.userData.stone104;
  const p=positionWorld;
  const t=p.xz.dot(vec2(.938461,-.345385)),s=p.xz.dot(vec2(-.345385,-.938461));
  const road=kind==='road',plinth=kind==='plinth',lining=kind==='lining';
  const rim=kind==='edging'||kind==='dressed';
  const row=vec2(t.add(p.y.mul(.371)),s.add(p.y.mul(.768)));
  const old=texture(grain,row.mul(vec2(.004,.003))).r;
  const grit=texture(grain,row.mul(vec2(.063,.039))).r;
  const bare=world.masonry.flat;
  if(road){
    // Keep the setts' registered colour, joint relief and mesh heights.
    // A second grain runs independently in street space across all GLB
    // sections, including cross-streets and quadrant infills.
    const basis=vec2(t.mul(.837).add(s.mul(.326)),s.mul(.837).sub(t.mul(.326)));
    const grains=texture(world.masonry.tiles.dressed,basis.mul(.941)).rgb;
    const chip=grains.g.div(.2825).clamp(.27,1.73).sub(1);
    const wear=texture(grain,row.mul(.023)).r;
    const stone=materialColor.rgb;
    const tint=mix(vec3(.828,.856,.905),vec3(1.126,1.086,1.038),wear);
    const high=stone.mul(tint).mul(chip.mul(.304).add(1.)).mul(old.mul(.177).add(.911));
    node.colorNode=high;
    node.roughnessNode=materialRoughness.add(wear.sub(.56).mul(.16)).sub(chip.mul(.086)).clamp(.51,.96);
    if(bare)node.normalNode=normalView;
    else {
      const base=normalMap(texture(src.normalMap).rgb,vec2(src.normalScale.x,src.normalScale.y));
      node.normalNode=materialNormal(positionView,base,chip.mul(.00051));
    }
    return;
  }

  const [,rgb,rough,scale,mean,depth]=courses[kind];
  const name=src.name.split(' ')[0].slice(4);
  const coord=uv().mul(elevations[name]/scale);
  const pebble=texture(src.map,coord).rgb;
  const pores=pebble.g.div(mean).clamp(.1,2.1);
  // The existing corner colours include the individual slab's tone, the
  // bevel and contact with sand, plus stains from actual drainpipe outlets.
  // The earlier mineral survey now drives only patchy weathering. A broken
  // strip of grit follows the true outline of each individual hewn stone.
  const salt=texture(world.masonry.patina,coord.mul(.647).add(row.mul(.116))).g.div(.262).clamp(.27,1.92);
  const age=old.sub(.5).mul(.219).add(grit.sub(.5).mul(.13)).add(1.);
  const color=pebble.mul(vec3(...rgb)).mul(age).mul(salt.sub(1).mul(lining?.51:rim?.254:.323).add(1));
  let relief=float(1.);
  let recess=null;
  let matte=pores.sub(1).mul(-.166).add(rough).add(grit.sub(.5).mul(.117)).add(salt.sub(1).mul(.073));
  if(lining||rim){
    const bottom=smoothstep(-.115,.136,p.y.add(grit.sub(.5).mul(.097)).add(salt.sub(1).mul(.087))).oneMinus();
    const smooth=smoothstep(.131,.167,p.y).mul(smoothstep(.38,.93,normalWorld.y));
    const deposits=mix(vec3(1),vec3(.592,.575,.484),bottom);
    node.colorNode=color.mul(deposits);
    relief=lining?float(.823):smooth.mul(-.37).add(1.2);
    matte=matte.sub(bottom.mul(.081)).sub(smooth.mul(.118));
  }else if(plinth){
    const splash=smoothstep(.17,.79,p.y.add(grit.mul(.147))).oneMinus();
    node.colorNode=color.mul(mix(vec3(1),vec3(.772,.70,.602),splash));
  }else{
    const kerb=t.abs().sub(8.755).abs();
    const dust=smoothstep(.12,1.09,kerb.add(old.sub(.5).mul(.48))).oneMinus();
    const rubbed=smoothstep(.75,1.66,kerb).mul(smoothstep(2.82,3.94,kerb).oneMinus());
    relief=rubbed.mul(-.246).add(1.09);
    const powder=color.mul(vec3(1.04,.942,.809)).add(vec3(.051,.038,.029));
    let pavement=mix(color,powder,dust.mul(grit.mul(.366).add(.223)));
    if(kind!=='apron'){
      const margin=attribute('rim104','vec2').mul(.6375);
      const reach=margin.x.min(margin.y);
      const dirt=smoothstep(.0005,grit.mul(.041).add(.014),reach).oneMinus();
      const chipped=smoothstep(.001,salt.mul(.009).add(.005),reach).oneMinus();
      const deposit=dirt.mul(old.mul(.21).add(.23)).mul(grit.mul(.75).add(.65));
      pavement=mix(pavement,pavement.mul(vec3(.59,.477,.342)),deposit);
      recess=chipped.mul(salt.sub(1.48)).mul(.00162);
      matte=matte.add(deposit.mul(.09));
    }
    node.colorNode=pavement;
    matte=matte.sub(rubbed.mul(.095));
  }
  node.roughnessNode=matte.clamp(.474,.955);
  if(bare)node.normalNode=normalView;
  else if(world.textureQuality<=2)node.normalNode=materialNormal(positionView,normalView,pores.sub(1.).mul(depth*.61).mul(relief));
  else{
    const stone=normalOfStone(src.map,coord,mean,scale,depth,relief);
    node.normalNode=recess?materialNormal(positionView,stone,recess):stone;
  }
}
