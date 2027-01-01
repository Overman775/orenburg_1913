import { encounterSound, wheelLoopEnd } from './encounters.js';
import { citySound111 } from './city111.js';
import lengths from './guide-times105.json' with {type:'json'};
import { bindMixer } from './sound-mixer.js';
import { installNarrator } from './narration.js';
import { MathUtils, Vector3 } from 'three';
import { localCoordinates } from './coordinates.js';
import { FOOT_REACH } from './walk.js';
import { PASSER_SLOT, passerSound } from './passer-sound.js';

const SLOTS = { stone: 0, wood: 4, earth: 8 };
const STEP_SECONDS = .42;
const clamp = MathUtils.clamp;

// The crossing and bridge bounds overlap. Check the supporting tread at foot
// height first, so a foot on a sloping bridge is never mistaken for the road.
export function walkingSurfaces(bounds = [], beds = []) {
  const treads = bounds.filter(b => b.kind === 'step');
  const roads = bounds.filter(b => b.kind === 'floor' && (b.id === 'cartway' || /^cross\d/.test(b.id)));
  return function underfoot(feet) {
    const { s, t } = localCoordinates(feet.x, -feet.z);
    const gap = b => {
      const ds=s-(b.s0+b.s1)*.5, dt=t-(b.t0+b.t1)*.5;
      const cos=b.yaw?Math.cos(b.yaw):1,sin=b.yaw?Math.sin(b.yaw):0;
      const a=Math.max(0,Math.abs(ds*cos-dt*sin)-(b.s1-b.s0)*.5);
      const bdist=Math.max(0,Math.abs(ds*sin+dt*cos)-(b.t1-b.t0)*.5);
      return Math.hypot(a,bdist);
    };
    const supports = b => Math.abs(b.z-feet.y) < .028 && gap(b)<=.022;
    // WalkSurface can lift the body on the leading toe or lower it with
    // the heel still on a plank. Match the height of that support before
    // falling back to the surface directly under the capsule centre.
    const tread = treads.find(b => Math.abs(b.z-feet.y) < .001 &&
      gap(b)<=FOOT_REACH + .001) ?? treads.find(supports);
    if (tread) return /_bridge_/i.test(tread.id) ? 'wood' : 'stone';
    if(beds.some(([,s0,s1,t0,t1])=>s>s0+.09&&s<s1-.09&&t>t0+.09&&t<t1-.09))return 'earth';
    // Same centre strip and paved shoulders as street.py and layout.py.
    const road = roads.find(supports);
    if (!road) return 'stone';
    if (road.id === 'cartway') return Math.abs(t) < 3.16 ? 'earth' : 'stone';
    return Math.min(s-road.s0,road.s1-s) >= 3.52 ? 'earth' : 'stone';
  };
}

export function carriageLevel(distance, speed) {
  const attenuation = 1 / (1 + (distance / 13) ** 2);
  return 1.45 * attenuation * (1 - MathUtils.smoothstep(distance, 30, 45))
    * MathUtils.smoothstep(speed, .04, 1.0);
}

async function fetchClip(path, signal) {
  const response = await fetch('./sounds/'+path+(path==='carriage.mp3'?'?v=115':''), {signal});
  if (!response.ok) throw new Error('Sound unavailable: '+path);
  return response.arrayBuffer();
}

// Offline decoding has no audio output. On platforms without an offline
// decoder keep the bytes and let the first user gesture create the live bus.
export async function prepareSounds(buffers, city, report) {
  const paths = ['steps.wav','street.mp3','carriage.mp3','people.wav','murmur115.mp3',
    ...(city ? ['city111.mp3'] : []), ...Object.keys(lengths).map(id=>'guide/'+id+'.mp3')];
  const deadline = new AbortController();
  const timer = setTimeout(()=>deadline.abort(), 25000);
  let decoder, done=0;
  try { decoder = new OfflineAudioContext(1,1,44100); } catch { /* defer decoding */ }
  const total=paths.length;
  report(0,total);
  async function worker() {
    while (paths.length) {
      const path=paths.shift();
      try {
        const bytes=await fetchClip(path,deadline.signal);
        buffers.set(path,decoder ? await decoder.decodeAudioData(bytes) : bytes);
      } catch { /* A missing clip can be retried on demand without blocking the street. */ }
      report(++done,total);
    }
  }
  try { await Promise.all([worker(),worker(),worker()]); }
  finally { clearTimeout(timer); }
}

export function installSound({ el, walker, metadata, world, announce, buffers }) {
  const button = el['sound-button'];
  const audible = el['street-enabled'];
  const underfoot = walkingSurfaces(world.walkBounds??metadata.bounds,world.ground?.plan.beds);
  const horse = world.motion?.worldBindings.find(b => b.track.node === 'Cast_Equipage.Path')?.node;
  const position = new Vector3(), previous = new Vector3(), direction = new Vector3(), right = new Vector3();
  const emitted = { stone:0, wood:0, earth:0 };
  const lastSlot = { stone:-1, wood:-1, earth:-1 };
  let context, environment, steps, street, passing, people, city, encounters, loading;
  let enabled = false, active = !document.hidden, moving = false, paused = false;
  let lastTime = null, separation = null, level = 0, nextUpdate = 0, failure = false;
  let stopTimer, mix, voice, speaking=false;
  const supported = Boolean(window.AudioContext);
  if (!supported) { el['volume-control'].hidden = true; return; }
  button.hidden = false;
  const mixer=bindMixer(el);
  let channels;

  function bus(gesture=false){
    if(!context){
      context = new AudioContext({latencyHint:'interactive'});
      mix=context.createGain();mix.connect(context.destination);
      environment=context.createGain();environment.gain.value=0;environment.connect(mix);
      voice=context.createGain();voice.gain.value=0;voice.connect(mix);
      channels=mixer.connect(context,mix,environment,voice);
    }
    if(gesture&&context.state!=='running')context.resume().catch(failed);
    return {context,output:channels.guide};
  }
  const guide=installNarrator({el,bus,decode,announce,duck(on){speaking=on;fade();}});
  function label() {
    for (const trigger of [button, el['film-sound']]) {
      trigger.setAttribute('aria-pressed',String(enabled));
      trigger.ariaLabel = (enabled ? 'Выключить' : 'Включить') + ' звуки улицы';
      trigger.title = trigger.ariaLabel + (matchMedia('(pointer:coarse)').matches ? '' : ' (M)');
    }
    button.querySelector('span').textContent = enabled ? 'Звук вкл.' : 'Звук выкл.';
    audible.checked=enabled;
    el['sound-note'].textContent = failure ? 'Звук недоступен. Попробуйте ещё раз.' :
      enabled && !street ? 'Подготовка звука…' :
      'Голос экскурсовода можно слушать и с выключенными звуками улицы.';
  }
  function fade() {
    if (!context) return;
    clearTimeout(stopTimer);
    const listening = enabled && active && !paused;
    if(!listening){city?.reset();encounters?.reset();}
    if (listening || (speaking && active)) {
      if (context.state !== 'running') context.resume().catch(failed);
    } else {
      lastTime = null;
      people?.reset();
      stopTimer = setTimeout(() => {
        if ((!active || ((!enabled || paused) && !speaking)) && context.state === 'running') context.suspend().catch(()=>{});
      }, 150);
    }
    environment.gain.setTargetAtTime(listening ? (speaking ? .40 : 1) : 0, context.currentTime, speaking ? .065 : .16);
    voice.gain.setTargetAtTime(speaking&&active ? 1 : 0, context.currentTime, .012);
  }
  function failed() {
    enabled = false; failure = true; speaking=false; fade(); label();
    announce('Не удалось воспроизвести звуки. Прогулка продолжается.');
  }
  async function decode(path) {
    const prepared=buffers.get(path);
    if (prepared && !(prepared instanceof ArrayBuffer)) return prepared;
    buffers.delete(path);
    const buffer=await context.decodeAudioData(prepared ?? await fetchClip(path,AbortSignal.timeout(25000)));
    buffers.set(path,buffer);
    return buffer;
  }
  function loop(buffer, output, gain, pan, end=0) {
    const source = context.createBufferSource();
    const weight = context.createGain();
    const stereo = pan ? context.createStereoPanner() : null;
    weight.gain.value = gain;
    source.buffer = buffer;
    source.loop = true;
    if(end)source.loopEnd=end;
    source.connect(weight);
    if (stereo) weight.connect(stereo).connect(output);
    else weight.connect(output);
    source.start();
    return { source, weight, stereo };
  }
  async function load() {
    const [clips, air, wheels, footwear, walla, ambience] = await Promise.all([decode('steps.wav'),decode('street.mp3'),
      horse ? decode('carriage.mp3') : null, world.streetLife ? decode('people.wav') : null,
      world.streetLife ? decode('murmur115.mp3').catch(()=>null) : null,
      new URLSearchParams(location.search).get('city')==='0' ? null : decode('city111.mp3').catch(()=>null)]);
    if (clips.duration + .001 < 12*STEP_SECONDS) throw new Error('Incomplete steps');
    if (footwear && footwear.duration + .001 < 12*PASSER_SLOT) throw new Error('Incomplete footwear');
    if (footwear) people=passerSound(context,channels.steps,world,footwear,clips);
    steps = clips;
    street = loop(air,channels.ambience,ambience ? .19 : .55,false);
    city = citySound111(context,channels.ambience,street,ambience);
    if(!city)street.weight.gain.value=.55;
    if (wheels) passing = loop(wheels,channels.carriages,0,true,wheelLoopEnd);
    if (world.streetLife) encounters=encounterSound(context,channels,world,wheels,walla);
  }
  function toggle() {
    enabled = !enabled;
    syncPlayback();
  }
  function syncPlayback() {
    failure = false;
    if(!enabled && !context){label();return;}
    try {
      bus(true);
      fade();
      label();
      if (enabled && !loading) {
        loading = load().then(label).catch(() => { loading = null; failed(); });
      }
    } catch { failed(); }
  }

  // Transient state from this tab's graphics reload. Do not create a live
  // AudioContext on page load or change the silent entry policy for new visits.
  function restore(streetOn, narration) {
    enabled=Boolean(streetOn);
    if(typeof narration==='boolean')guide.prefer(narration);
    label();
    if(!enabled&&!narration)return;
    const firstGesture=new AbortController();
    function unlock(event){
      if(!event.isTrusted || event.repeat || event.key==='Escape') return;
      if(event.type==='pointerup' && event.target.closest('button,input,label,select'))return;
      firstGesture.abort();
      if(enabled&&!loading)syncPlayback();
      else if(el['film-narration'].getAttribute('aria-pressed')==='true')bus(true);
    }
    for(const type of ['click','keydown','pointerup']){
      window.addEventListener(type,unlock,{signal:firstGesture.signal});
    }
  }

  function step(feet, side, strength = 1) {
    if (!enabled || !active || paused || !steps || context.state !== 'running') return;
    const kind = underfoot(feet);
    const previous = lastSlot[kind];
    let choice = Math.floor(Math.random() * (previous < 0 ? 4 : 3));
    if (previous >= 0 && choice >= previous) choice++;
    lastSlot[kind] = choice;
    emitted[kind]++;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const pan = context.createStereoPanner();
    source.buffer = steps;
    source.playbackRate.value = .95 + Math.random()*.10;
    gain.gain.value = strength*((kind==='wood' ? .46 : .55) + Math.random()*.08);
    pan.pan.value = side*.115;
    source.connect(gain).connect(pan).connect(channels.steps);
    source.onended = () => { source.disconnect(); gain.disconnect(); pan.disconnect(); };
    source.start(0,STEP_SECONDS*(SLOTS[kind]+choice),STEP_SECONDS);
  }

  function update(now) {
    guide.tick();
    if (!enabled || !active || paused || context?.state!=='running') return;
    people?.update(world.animationTime);
    encounters?.update(world.animationTime);
    city?.update(world.animationTime,world.camera,world.period);
    if (!passing || now < nextUpdate) return;
    nextUpdate = now + 35;
    position.setFromMatrixPosition(horse.matrixWorld);
    const dt = lastTime === null ? 0 : world.animationTime - lastTime;
    const metres = position.distanceTo(previous);
    // The team returns to the far end while hidden. Never feed a seek or
    // the 289 m wrap into the velocity estimate of the hoof and wheel loop.
    const speed = dt > 0 && dt < .32 && metres < .8 ? metres / dt : 0;
    previous.copy(position);
    lastTime = world.animationTime;
    direction.subVectors(position,world.camera.position);
    separation = direction.length();
    level = carriageLevel(separation, speed) * (world.streetLife?.active ? world.streetLife.horse.opacity : 1);
    if (!moving && level === 0) return;
    const time = context.currentTime;
    moving = level > 0;
    const angle = direction.normalize().dot(right.setFromMatrixColumn(world.camera.matrixWorld,0));
    passing.weight.gain.setTargetAtTime(level,time,moving ? .10 : .06);
    passing.stereo.pan.setTargetAtTime(.9*clamp(angle,-1,1),time,.065);
    passing.source.playbackRate.setTargetAtTime(clamp(speed/1.49,.88,1.10),time,.22);
  }
  function focus(activeNow) { active = activeNow && !document.hidden; guide.focus(active); fade(); }
  document.addEventListener('visibilitychange', () => focus(!document.hidden && document.hasFocus()));
  window.addEventListener('blur', () => focus(false));
  window.addEventListener('focus', () => focus(true));
  window.addEventListener('pagehide', () => focus(false));
  window.addEventListener('pageshow', () => focus(true));
  audible.addEventListener('change',toggle);
  button.addEventListener('click',toggle);
  el['film-sound'].addEventListener('click',toggle);
  if (walker) walker.onStep = step;
  label();
  // QA records only this page's mix. It never opens a microphone or captures system sound.
  function capture() {
    if (!mix) return null;
    const output = context.createMediaStreamDestination();
    mix.connect(output);
    return {stream:output.stream,close:()=>mix.disconnect(output)};
  }
  function setPaused(value) {
    if (value === paused) return;
    paused = value;
    fade();
  }
  return { toggle, restore, update, capture, setPaused, step, guide, get enabled(){return enabled;}, stats: () => ({
    enabled, active, paused, guide:guide.stats(), ready:Boolean(street), state:context?.state ?? 'off', emitted:{...emitted},
    horse:Boolean(horse), separation, level, moving, pan:passing?.stereo.pan.value ?? null,
    people:people?.stats() ?? null, city:city?.stats() ?? null, encounters:encounters?.stats() ?? null,
    channels:mixer.stats(),
    environmentGain:mix ? environment.gain.value*mix.gain.value : 0,
    guideGain:mix ? voice.gain.value*channels.guide.gain.value*mix.gain.value : 0,
    clips:street ? [steps.duration,street.source.buffer.duration,passing?.source.buffer.duration ?? null] : [],
  }) };
}
