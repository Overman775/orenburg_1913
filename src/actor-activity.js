import { createMachine, initialTransition, transition } from 'xstate';

// The street clock, rather than timers, owns all cues. Any frame can be
// entered directly from a chapter, the beginning of a loop or a seek.
const states = {
  still: {}, walking: { tags:'free' }, waiting: {},
  speaking:{ tags:['conversation','attentive'] }, listening:{ tags:['conversation','attentive'] },
  greeting:{ tags:'attentive' }, reading:{ tags:'hands' }, carrying:{ tags:['hands','free'] },
  parcel:{ tags:'hands' }, parasol:{ tags:'hands' }, hailing:{ tags:'attentive' },
  bowing:{ tags:'hands' }, folded:{ tags:'hands' }, cuffs:{ tags:'hands' }, saluting:{ tags:'hands' },
  driving:{ tags:'ride' }, riding:{ tags:'ride' }, parked:{ tags:'ride' }, hidden:{ tags:'ride' },
};
const machine=createMachine({
  id:'street',initial:'still',states,
  on:Object.fromEntries(Object.keys(states).map(name=>[name,'.'+name])),
});
// These snapshots are immutable. Reuse them when an actor holds the same pose.
const [initial]=initialTransition(machine);
const cues=Object.fromEntries(Object.keys(states).map(type=>[type,{type}]));
const partners={
  Cast_Practice:'Cast_Birch', Cast_Birch:'Cast_Practice',
  Cast_Sparrow:'Cast_Lilac', Cast_Lilac:'Cast_Sparrow',
  Cast_Courier:'Cast_Fawn', Cast_Fawn:'Cast_Courier',
};
const carrying=new Set(['Cast_Reader','Cast_Letter','Cast_Trade','Cast_Valley']);
function speaking(actor) {
  if(!actor?.talk || actor.clock.moving)return false;
  const {seconds}=actor.clock;
  for(const [at,length] of actor.talk) {
    const elapsed=seconds>=at?seconds-at:seconds+actor.period-at;
    if(elapsed<length)return true;
  }
  return false;
}
// Local seconds from the matching prop and wrist takes (business.py).
const actions={
  Cast_Reader: ['reading',[[0,16],[24.5,47.2],[70,80.7],[86.2,98.5],[110,123.18],[148.7,164],[173,204]]],
  Cast_Letter: ['reading',[[4.6,15.23],[31.4,41.9],[85.23,96.17],[120,129.14],[156,173.83],[193.47,201.2]]],
  Cast_Trade: ['parcel',[[5.1,9.94],[28,35.9],[66.5,75],[86.6,91.04],[113.77,119],[161.73,167.43],[180.83,186.07]]],
  Cast_Tobacco: ['hailing',[[10.76,14.31]]],
  Cast_Valley: ['parasol',[[3.6,5.76],[36,41.08],[107.71,111.7],[178.38,182.5]]],
  Cast_Summer: ['saluting',[[23.53,26.29]]],
};
function classify(actor,active) {
  if(!active)return 'still';
  const {id,clock,partner,exchange}=actor;
  if(actor.rider){
    if(clock.opacity<=0)return 'hidden';
    if(!clock.moving)return 'parked';
    return id==='Cast_Visitor'?'riding':'driving';
  }
  if(exchange && clock.seconds>=exchange[0] && clock.seconds<=exchange[1])return 'greeting';
  if(clock.moving)return carrying.has(id)?'carrying':'walking';
  if(speaking(actor))return 'speaking';
  if(actor.talk && speaking(partner))return 'listening';
  const action=actions[id];
  if(action)for(const [start,end] of action[1])if(clock.seconds>=start && clock.seconds<end)return action[0];
  const {rest}=actor;
  if(rest && clock.seconds>=rest.start && clock.seconds<rest.end)return rest.action;
  return 'waiting';
}

export function bindActivities(actors,entries,teamClock) {
  for(const actor of actors.values()) {
    actor.rider=actor.clock===teamClock;
    actor.partner=actors.get(partners[actor.id]);
    actor.exchange=entries?.[actor.id]?.exchange;
    const spans=entries?.[actor.id]?.spans;
    if(spans?.length>=3){
      const index=actor.id==='Cast_Silk'||actor.id==='Cast_Senior'?0:1;
      const start=spans[index][1],end=spans[index+1][0];
      if(actor.id==='Cast_Senior')actor.rest={start:start+1.56,end:start+18.73,action:'bowing'};
      if(['Cast_Summer','Cast_Bronze'].includes(actor.id))actor.rest={start:start+.32,end:end-.24,action:'folded'};
      if(['Cast_Silk','Cast_Shade','Cast_Velvet'].includes(actor.id))actor.rest={start:start+.53,end:end-.26,action:'cuffs'};
    }
    actor.activity=initial;
  }
}

export function advanceActivity(actor,active) {
  const next=classify(actor,active);
  if(actor.activity.value===next)return false;
  [actor.activity]=transition(machine,actor.activity,cues[next]);
  return true;
}

// Use a small eye lead on an authored turn, then settle on the listener.
// Hands, shoulders, the root and the leg cycle are never moved by this cue.
export function attend(actor) {
  const {partner,activity,bones,clock,path}=actor;
  if(!activity.hasTag('attentive') || !partner?.visible || !bones.head)return;
  const m=path.matrixWorld.elements, p=partner.path.matrixWorld.elements;
  const dx=p[12]-m[12], dz=p[14]-m[14];
  if(dx*dx+dz*dz>28)return;
  const turn=Math.atan2(dx*m[0]+dz*m[2],-dx*m[8]-dz*m[10]);
  let phase=0;
  if(activity.hasTag('conversation')){
    const speaker=activity.value==='speaking'?actor:partner;
    for(const [start,length] of speaker.talk) {
      const elapsed=(speaker.clock.seconds-start+speaker.period)%speaker.period;
      if(elapsed<length){phase=elapsed/length;break;}
    }
  }else if(actor.exchange){
    phase=(clock.seconds-actor.exchange[0])/(actor.exchange[1]-actor.exchange[0]);
  }
  const envelope=Math.sin(Math.PI*phase)**2;
  const yaw=Math.min(.72,Math.max(-.72,turn))*envelope;
  for(const eye of actor.eyes)eye.rotateZ(yaw*.063);
  if(activity.value==='listening'){
    const nod=Math.sin(phase*Math.PI*4)*envelope;
    bones.head.rotateX(.023*nod);
    bones.head.rotateZ(.028*yaw);
  }
}

// Projected height keeps a distant portrait at full speed with a long lens.
// Never throttle the path transform, audio clock, close hands or a camera cut.
export function needsPose(actor,seconds,projection,camera,continuous,changed) {
  const {clock}=actor;
  const m=actor.path.matrixWorld.elements;
  const distance=Math.hypot(camera.x-m[12],camera.y-m[13]-1,camera.z-m[14]);
  const size=projection/Math.max(distance,.2);
  const precise=actor.activity.hasTag('attentive')||actor.activity.hasTag('hands');
  const hz=size>=185 || distance<5.5 || (precise && size>=114) ? 0 : size>=106?30:size>=57?20:size>=29?12:8;
  const pass=hz?Math.floor(seconds*hz+(actor.rider?0:actor.seed%1)):0;
  const refresh=!continuous || !hz || changed || clock.frame===1 ||
    actor.poseHz!==hz || actor.poseIndex!==pass || actor.posePass!==clock.pass;
  actor.poseIndex=pass;
  actor.posePass=clock.pass;
  actor.poseHz=hz;
  return refresh;
}
