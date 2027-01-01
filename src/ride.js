import { readMotion } from './motion.js';

import score from './ride115.json' with {type:'json'};

export const streetPeriod = score.period;
export const rideEpoch = score.epoch;
export const coachLane = score.lane;
const [approach, departure] = score.sections;
const on = approach.a, off = departure.b;
export const hotelStop = Object.freeze([approach.b,departure.a]);

// One time base for the rig, wheel contact, hoof sounds and road dust.
// Distances are evaluated on the same ease-in/out curve as the Blender take.
export function coachMotion(seconds,out={}) {
  const t=seconds+rideEpoch, segment=t<departure.a?approach:departure;
  const {a,b,start,end,ramp}=segment;
  const span=b-a;
  const u=Math.max(0,Math.min(span,t-a)), h=Math.min(u,span-u), f=Math.min(h,ramp);
  const cruise=(start-end)/(span-ramp);
  const metres=cruise*(h-.5*(f+ramp/Math.PI*Math.sin(Math.PI*f/ramp)));
  out.s=u<span*.5?start-metres:end+metres;
  out.speed=cruise*(.5-.5*Math.cos(Math.PI*f/ramp));
  return out;
}

// Contact stamps come directly from the constrained sole solver, including
// two soft replants with the wheels stopped. No second procedural gait.
export const hoofContacts=Object.entries(score.hits).flatMap(([id,hits])=>
  hits.map(([frame,s])=>({id,frame,s,sec:frame/score.fps,
    t:coachLane+(id.endsWith('.L')?1:-1)*(id.startsWith('hoof')?.171:.17)}))
).sort((a,b)=>a.frame-b.frame);

function ease(t) {
  t = Math.max(0, Math.min(1, t));
  return t*t*(3-2*t);
}

export function sampleRide(seconds, out = {}) {
  out.seconds = ((seconds - rideEpoch) % streetPeriod + streetPeriod) % streetPeriod;
  out.pass = Math.floor((seconds - rideEpoch) / streetPeriod);
  const t = rideEpoch + out.seconds;
  // Begin while moving and finish before the stop. The entire team crosses
  // the discontinuity during the same invisible interval, never in reverse.
  out.opacity = ease((t-on)/1.85) * ease((off-t)/2.05);
  coachMotion(out.seconds,out);
  out.moving = out.opacity > 0 && out.speed > .001;
  return out;
}

// Rebuild the exact v1 track layout. Only local channel ranges use 16 bits.
// The three street paths and all key times are lossless.
export function unpackRide(buffer, pedestrians = false) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  if (view.getUint32(0) !== (pedestrians ? 0x50313035 : 0x52303939)) throw new Error('Неверный заголовок движения');
  let cursor = 8 + view.getUint32(4, true);
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(8, cursor)));
  if (!Number.isSafeInteger(doc.words) || doc.words < 1 || doc.words > (pedestrians ? 6500000 : 4000000) ||
      doc.frameEnd !== 1 + streetPeriod * doc.fps || doc.tracks?.length !== (pedestrians ? 490 : 111)) {
    throw new Error('Неверная версия движения на улице');
  }
  const data = new Float32Array(doc.words);
  for (const { count, offset, timesOffset, stride, ranges } of doc.tracks) {
    if (timesOffset !== undefined) {
      let time = 0;
      for (let i=0; i<count; i++, cursor+=2) data[timesOffset+i] = time += view.getUint16(cursor, true);
    }
    if (!ranges) {
      const length = count * stride;
      for (let i=0; i<length; i++, cursor+=4) data[offset+i] = view.getFloat32(cursor, true);
      continue;
    }
    for (let c=0; c<stride; c++) {
      const [base,step] = ranges[c];
      let value = 0;
      for (let i=0; i<count; i++) {
        if (step) value = (value + bytes[cursor+i] + (bytes[cursor+count+i] << 8)) & 65535;
        data[offset+i*stride+c] = base + step * value;
      }
      if (step) cursor += 2*count;
    }
  }
  if (cursor !== bytes.length) throw new Error('Файл движения прочитан не полностью');
  const motion=readMotion(doc, data.buffer);
  if (pedestrians) {
    const anchors=readMotion({...doc,tracks:doc.anchors});
    motion.anchors=new Map(anchors.tracks.map(track=>[track.node,track]));
    motion.procession=doc.procession;
    motion.sourceLast=doc.sourceLast;
  }
  return motion;
}

export async function loadRide() {
  const res = await fetch('./life/ride099.bin?v=116');
  if (!res.ok) throw new Error('Не удалось загрузить проезд экипажа');
  const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
  return unpackRide(await new Response(stream).arrayBuffer());
}
