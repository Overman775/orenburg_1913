// Soundscape for a summer walk. Spatial anchors follow the same s,t grid
// as the shopfronts and tree pits. Only the occluded, distant base is stereo.
import {localCoordinates} from './coordinates.js';
import cues from './city-cues111.json' with { type:'json' };

const yards=[[-12.8,-18,.96],[-8.5,-13.6,1.10],[-9.6,29.36,.64],[30.64,9.78,.72],[46.4,9.6,.64],
  [107.39,-11.84,.67],[130.92,-11.497,.69],[286.63,9.64,.58]];
const arcades=[[9,104,-12.4],[134,224,-12.5],[158,207,13.4],[250,279,11.2],[251,279,-11.3]];
const doors=[9.7,22,37,52,65.7,81,94.3,101.4,137.1,148.9,163.1,181,195.4,208,221]
  .map(s=>[s,-12.1]).concat([[224.8,-28.7],[176.95,13.75],[253,-11.8],[255,10.8],[269.7,10.7]]);
const weights={
  morning:[.79,1.2,0,.31],day:[1,1,0,.32],
  evening:[.56,.38,.68,.215],night:[0,0,1,.083],
};
const bell=[118.32,-25.5],corner=[224.8,-29];
const dist=(s,t,p)=>Math.hypot(p[0]-s,p[1]-t);
const atten=(d,k)=>1/(1+(d/k)**2);

export function cityMix111(s,t,time,hour){
  const [market,birds,insects,wind]=weights[hour]??weights.day;
  let shop=corner,near=dist(s,t,shop);
  for(const [a,b,y] of arcades){
    const point=[Math.max(a,Math.min(b,s)),y],d=dist(s,t,point);
    if(d<near){near=d;shop=point;}
  }
  let grove=null,green=0;
  for(const tree of yards){
    const force=tree[2]*atten(dist(s,t,tree),tree===yards[0]?14.5:12)*(tree===yards[0]||tree===yards[1]? .62+.38*Math.min(1,Math.max(0,(-t-3)/9)) : 1);
    if(force>green){grove=tree;green=force;}
  }
  let door=doors[0];
  for(const p of doors)if(dist(s,t,p)<dist(s,t,door))door=p;
  // Around the garden corner the end of the arcade screens the voices.
  const screened=Math.max(0,Math.min(1,(6-s)*.125))*Math.max(0,Math.min(1,(-t-4)*.125));
  // Carry voices across the opening intersection. Leave the screened side
  // of the garden quiet and keep the birds, isolated details and guide intact.
  const voices=1+(1-.74*screened)*(.55+.25*(1-atten(near,18)));
  const murmur=.94+.048*Math.sin(time*.421+s*.106)+.04*Math.cos(time*.21);
  const breeze=.91+.09*Math.sin(time*.37+t*.04);
  return {
    air:wind*(.97+.05*Math.sin(.22*time)),
    rows:(.115+.26*atten(near,11))*market*murmur*(1-.56*screened)*voices, shop,
    garden:(.045+.34*green)*birds*breeze, grove,
    cricket:(.13+.215*Math.sqrt(green))*insects*(.82+.18*Math.cos(time*.144)),
    bronze:hour==='night'?0:(.079+.143*atten(dist(s,t,bell),55)),
    door:market*.285*atten(dist(s,t,door),7.75), entrance:door,
  };
}

// Check the interval rather than a frame number. A jump, pause, hidden tab
// or reverse seek never queues missed sounds for the next frame.
const events={door:[5.4,47.2,103.8,161.9,209.1],bronze:[14.7,147.85]};
export function crossed111(kind,then,now){
  if(then==null||now<=then||now-then>.45)return false;
  return events[kind].some(t=>Math.floor((then-t)/264)!==Math.floor((now-t)/264));
}
const length=Math.hypot(82.72,224.76);
export function streetPan111(s,t,target,camera){
  const dx=target[0]-s,dy=target[1]-t,right=camera.matrixWorld.elements;
  return (right[0]*(-82.72*dx+224.76*dy)-right[2]*(224.76*dx+82.72*dy))
    /(length*Math.hypot(dx,dy,2));
}

export function citySound111(context,output,street,buffer){
  if(!buffer||buffer.duration<cues.duration-.025)return null;
  const hits={bronze:0,door:0},notes=new Set();
  const air=street.weight.gain;
  const bottom=context.createBiquadFilter();
  bottom.type='highpass';bottom.frequency.value=121;bottom.Q.value=.66;
  street.source.disconnect();street.source.connect(bottom).connect(street.weight);
  function channel(kind,rate,offset){
    const [start,seconds]=cues.clips[kind],loop=offset!=null;
    const node=context.createBufferSource(),vol=context.createGain(),stereo=context.createStereoPanner();
    node.buffer=buffer;node.playbackRate.value=rate;vol.gain.value=0;
    node.connect(vol).connect(stereo).connect(output);
    if(loop){node.loop=true;node.loopStart=start;node.loopEnd=start+seconds;node.start(0,start+offset);}
    else node.start(0,start,seconds);
    const part={node,level:vol.gain,angle:stereo.pan,kind};
    node.onended=()=>{notes.delete(part);node.disconnect();vol.disconnect();stereo.disconnect();};
    return part;
  }
  // Independent loop lengths, rates and start points. Their joins cannot
  // coincide on each lap. Night insects have quiet intervals in the take.
  const rows=channel('rows',.958,13.2),garden=channel('garden',1,9.9),cricket=channel('cricket',.963,2.5);
  let last=null,period='',lastDoor=null,until=0;
  function steer(part,level,pan,at,ramp){
    part.level.setTargetAtTime(level,at,ramp);
    part.angle.setTargetAtTime(pan,at,Math.min(.145,ramp));
  }
  function reset(){
    last=null;until=0;
    for(const part of notes){
      part.level.setTargetAtTime(0,context.currentTime,.018);
      part.node.stop(context.currentTime+.09);
    }
    notes.clear();
  }
  function update(now,camera,hour){
    const at=context.currentTime;
    if(at<until&&period===hour)return;
    until=at+.04;
    if(last!==null&&(now<last||now-last>.45||hour!==period))reset();
    const {s,t}=localCoordinates(camera.position.x,-camera.position.z);
    const levels=cityMix111(s,t,now,hour);
    const side=p=>streetPan111(s,t,p,camera);
    const speed=period ? .34 : .18;
    air.setTargetAtTime(levels.air,at,speed);
    steer(rows,levels.rows,side(levels.shop)*.43,at,speed);
    steer(garden,levels.garden,side(levels.grove)*.58,at,speed);
    steer(cricket,levels.cricket,side(levels.grove)*.65,at,speed);
    for(const kind of ['door','bronze']){
      const wood=kind==='door';
      if(levels[kind]<(wood ? .066:.001)||!crossed111(kind,last,now))continue;
      const rate=wood?(.96+.062*Math.cos(now*.134)):1;
      const note=channel(kind,rate);
      note.where=wood?levels.entrance:bell;
      note.level.value=levels[kind];note.angle.value=side(note.where)*(wood ? .82:.55);
      hits[kind]++;notes.add(note);
      if(wood)lastDoor=note.where;
    }
    for(const n of notes){
      const wood=n.kind==='door';
      const volume=wood ? .285*(weights[hour]??weights.day)[0]*atten(dist(s,t,n.where),7.75):levels.bronze;
      steer(n,volume,side(n.where)*(wood ? .82:.55),at,.12);
    }
    last=now;period=hour;
  }
  const stats=()=>({period,hits:{...hits},lastDoor,active:notes.size,air:air.value,
    rows:rows.level.value,garden:garden.level.value,cricket:cricket.level.value,
    marketSide:rows.angle.value,treeSide:garden.angle.value});
  return {update,reset,stats};
}
