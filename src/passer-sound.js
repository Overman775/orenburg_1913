import { MathUtils, Vector3 } from 'three';
import { footfallTracks } from './footfall-cues.js';

export const PASSER_SLOT = .36;
const kinds = ['slab','wood','setts','lane'];
const levels = [1,.96,.90,.59];
const tones = [12800,8700,10200,3550];
const rates = [1,.95,.985,.94];
const smooth = MathUtils.smoothstep;

export function passerLevel(distance) {
  return (1-smooth(distance,6.2,10.5)) / (1+(Math.max(0,distance-1.4)/3.1)**2);
}

function firstAfter(track,frame) {
  let a=0,b=track.length;
  while(a<b){
    const m=(a+b)>>>1;
    if((track[m]>>>3)<=frame) a=m+1;
    else b=m;
  }
  return a;
}

// A single cursor per person follows the source motion clock. A cut, seek,
// hidden interval or loop may rebase a clock but cannot replay missed steps.
export function createFootfallPlayer(life,camera,emit,cut=()=>{}) {
  const walkers=[];
  for (const [id,track] of Object.entries(footfallTracks)){
    const actor=life.actors.get(id);
    if (!actor?.bones['foot.L'] || !actor?.bones['foot.R']) continue;
    const seed=walkers.length;
    walkers.push({id,actor,track:actor.footfalls??track,seed,heels:actor.hems.length>0,previous:null,index:0});
  }
  const previousEye=new Vector3(), right=new Vector3(), delta=new Vector3();
  let lastTime=null,walk=false;
  function reset(){
    lastTime=null;
    for (const person of walkers) person.previous=null;
    cut();
  }
  function update(time){
    if (!Number.isFinite(time)) return;
    if (lastTime!==null && (walk!==life.active || time<lastTime || time-lastTime>.24
        || camera.position.distanceToSquared(previousEye)>12.25)) reset();
    if (lastTime===time) return;
    lastTime=time;
    previousEye.copy(camera.position);
    walk=life.active;
    right.setFromMatrixColumn(camera.matrixWorld,0).normalize();
    for(const person of walkers){
      const {actor,track,heels,seed}=person;
      const {clock}=actor;
      const seconds=walk ? clock.seconds : time;
      const frame=seconds*24+1e-6;
      if(walk && (!clock.moving || !actor.visible || clock.opacity<=.01)){
        person.previous=null;
        continue;
      }
      if(person.previous===null || seconds<person.previous || seconds-person.previous>.24){
        person.index=firstAfter(track,frame);
      }
      person.previous=seconds;
      const index=person.index;
      if(index===track.length || (track[index]>>>3)>frame) continue;
      const code=track[index], ground=(code>>>1)&3;
      person.index++;
      const side=(code&1)?'R':'L';
      const foot=actor.bones['foot.'+side];
      delta.setFromMatrixPosition(foot.matrixWorld).sub(camera.position);
      const distance=delta.length();
      const attenuation=passerLevel(distance)*(walk?clock.opacity:1);
      if(attenuation<.006) continue;
      // Stable per-person voicing with a different take on every landing.
      const phase=index*2.193+seed*5.781;
      const voice=Math.sin(seed*4.233);
      const slot=(seed+5*index+Math.floor(index/6)*3)%6;
      const gain=(heels?.53:.49)*levels[ground]*attenuation*(.96+.07*Math.sin(phase));
      emit({id:person.id, kind:heels?'heels':'boots', side, surface:kinds[ground],
        slot:slot+(heels?0:6), rate:rates[ground]*(1+.046*voice+.022*Math.cos(phase)),
        gain, pan:.91*MathUtils.clamp(delta.dot(right)/Math.max(.1,distance),-1,1),
        frequency:tones[ground]*(1-.67*smooth(distance,2.5,10.5)),
        distance, frame:(code>>>3)+1, time, seconds});
    }
  }
  return {update,reset,count:walkers.length};
}

export function passerSound(context,master,world,footwear,steps) {
  const active=new Set();
  const count={heels:0,boots:0};
  const surfaces={slab:0,wood:0,setts:0,lane:0};
  let last=null,peak=0;
  function silence(){
    const now=context.currentTime;
    for(const v of active){
      v.gain.gain.setTargetAtTime(0,now,.007);
      v.source.stop(now+.035);
    }
    active.clear();
  }
  function play(cue,board=false){
    const source=context.createBufferSource();
    const gain=context.createGain(),filter=context.createBiquadFilter();
    const pan=context.createStereoPanner();
    source.buffer=board?steps:footwear;
    source.playbackRate.value=cue.rate*(board?.94:1);
    gain.gain.value=cue.gain*(board?.30:1);
    pan.pan.value=cue.pan;
    filter.type='lowpass';
    filter.frequency.value=Math.min(context.sampleRate*.459,board?3250:cue.frequency);
    filter.Q.value=-2;
    source.connect(filter).connect(gain).connect(pan).connect(master);
    const v={source,gain};
    active.add(v);
    source.onended=()=>{
      active.delete(v);
      source.disconnect();filter.disconnect();gain.disconnect();pan.disconnect();
    };
    if(board) source.start(0,.42*(4+cue.slot%4)+.093,.327);
    else source.start(0,PASSER_SLOT*cue.slot,PASSER_SLOT);
  }
  const player=createFootfallPlayer(world.streetLife,world.camera,cue=>{
    if(active.size>=8) return;
    last=cue;
    count[cue.kind]++;
    surfaces[cue.surface]++;
    play(cue);
    if(cue.surface==='wood' && active.size<8) play(cue,true);
    peak=Math.max(peak,active.size);
  },silence);
  return {update:player.update,reset:player.reset,stats:()=>({
    walkers:player.count, active:active.size, peak, count:{...count},surfaces:{...surfaces},last
  })};
}
