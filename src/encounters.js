import { MathUtils, Vector3 } from 'three';
import { hoofContacts } from './ride.js';
import portions from './murmur115.json' with {type:'json'};

// Cuts from one non-verbal walla recording. Numbers refer to trimmed,
// individually faded takes in the preloaded file, in seconds.
const voices = {
  Cast_Birch:    { bank:[0,2,1,3], rate:.98 },
  Cast_Practice: { bank:[6,4,5,4,6], rate:.95 },
  Cast_Sparrow:  { bank:[7,10,8,9], rate:.93 },
  Cast_Lilac:    { bank:[4,6,5,6,4], rate:1.045 }
};

export const wheelLoopEnd=3.36;
export function nearTalk(metres) {
  return (1 - MathUtils.smoothstep(metres,6.5,13)) / (1+(metres/4.35)**2);
}

function after(t) {
  let lo=0,hi=hoofContacts.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(hoofContacts[mid].sec<=t)lo=mid+1;
    else hi=mid;
  }
  return lo;
}

// A source belongs to one gesture or landing. Jumping in a tour, resuming
// a tab, or walking between the two pairs must never queue earlier sounds.
export function encounterCues(life,camera,emit,clear) {
  const actors=[];
  for(const [id,voice] of Object.entries(voices)){
    const actor=life.actors.get(id);
    if(actor?.talk)actors.push({actor,id,voice});
  }
  const team=life.actors.get('Cast_Equipage');
  const eye=new Vector3();
  let previous=null,rideTime=null,index=0;
  function reset() {
    previous=rideTime=null;
    clear();
  }
  function update(time) {
    if(!life.active || !Number.isFinite(time)){
      if(previous!==null)reset();
      return;
    }
    if(previous!==null && (time<previous || time-previous>.24 || eye.distanceToSquared(camera.position)>12.25))reset();
    if(previous===time)return;
    const dt=previous===null ? 0 : time-previous;
    previous=time;
    eye.copy(camera.position);
    if(team){
      const {seconds,opacity,speed}=team.clock;
      if(rideTime===null || seconds<rideTime || seconds-rideTime>.24)index=after(seconds);
      rideTime=seconds;
      while(index<hoofContacts.length && hoofContacts[index].sec<=seconds){
        const hit=hoofContacts[index++];
        if(!team.visible || !opacity || !dt)continue;
        const planted=team.bones[hit.id];
        const fore=hit.id.startsWith('hoof');
        const power=speed<.01 ? .26 : Math.min(1,.27+speed*.5);
        emit('hoof',planted,3.44+.25*((index*5+Math.floor(index/7))%8),.209,
          (fore?1.017:.938)+.025*Math.sin(index*2.73),opacity*power*(fore?.79:.68));
      }
    }
    for(const speaker of actors){
      const {actor,voice}=speaker;
      const {seconds,pass}=actor.clock;
      // Use a half-open interval on the same unwrapped actor clock. A
      // subtraction of modulo times can fire twice on an exact frame.
      const from=speaker.previous;
      speaker.previous=pass*actor.period+seconds;
      if(!dt||!actor.visible||actor.clock.moving)continue;
      for(let i=0;i<actor.talk.length;i++){
        const [at,span]=actor.talk[i];
        const cycle=seconds<at ? pass-1 : pass;
        if(cycle*actor.period+at<=from)continue;
        const n=i+cycle*3;
        const which=voice.bank[(n%voice.bank.length+voice.bank.length)%voice.bank.length];
        const [start,duration]=portions[which];
        const rate=voice.rate*(1+.042*Math.sin(n*2.67));
        emit('talk',actor.bones.head,start,Math.min(duration,(span-.09)*rate),rate,.211);
      }
    }
  }
  return {reset,update};
}

export function encounterSound(context,channels,world,carriage,walla) {
  const right=new Vector3(),relative=new Vector3();
  const active=new Set();
  const counts={talk:0,hoof:0};
  function level(kind,node) {
    relative.setFromMatrixPosition(node.matrixWorld).sub(world.camera.position);
    const d=relative.length();
    return kind==='talk'?nearTalk(d):(1-MathUtils.smoothstep(d,23,39))/(1+(d/12)**2);
  }
  function pan(){
    return .86*MathUtils.clamp(relative.dot(right)/Math.max(.25,relative.length()),-1,1);
  }
  function emit(kind,node,offset,duration,rate,amount) {
    const buffer=kind==='talk'?walla:carriage;
    if(!buffer||!node||duration<.1)return;
    const weight=level(kind,node);
    if(weight<.015)return;
    const source=context.createBufferSource(),stereo=context.createStereoPanner(),gain=context.createGain();
    const play={node,kind,source,stereo,gain,amount};
    source.buffer=buffer;source.playbackRate.value=rate;
    gain.gain.value=weight*amount;
    stereo.pan.value=pan();
    source.connect(gain).connect(stereo).connect(kind==='talk'?channels.voices:channels.carriages);
    source.onended=()=>{
      source.disconnect();gain.disconnect();stereo.disconnect();active.delete(play);
    };
    active.add(play);
    counts[kind]++;
    source.start(0,offset,duration);
  }
  function stop(){
    for(const {source,gain} of active){
      gain.gain.setTargetAtTime(0,context.currentTime,.009);
      source.stop(context.currentTime+.035);
    }
    active.clear();
  }
  const cues=encounterCues(world.streetLife,world.camera,emit,stop);
  function update(time) {
    right.setFromMatrixColumn(world.camera.matrixWorld,0).normalize();
    cues.update(time);
    for(const play of active){
      if(play.kind!=='talk')continue;
      play.gain.gain.setTargetAtTime(level('talk',play.node)*play.amount,context.currentTime,.046);
      play.stereo.pan.setTargetAtTime(pan(),context.currentTime,.052);
    }
  }
  return {update,reset:cues.reset,stats:()=>({...counts,active:active.size})};
}
