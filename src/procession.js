import { streetPeriod, unpackRide } from './ride.js';
import { readAsset } from './transfer.js';

// Each pedestrian has a closed take. Waiting and turning are animated on
// the rig. No camera-dependent end, invisible return leg or opacity gate.
export function processionClocks(entries) {
  const actors=Object.keys(entries);
  if (actors.length!==17 || actors.some(id=>{
    const {offset,period,steps,spans}=entries[id];
    return !Number.isFinite(offset)||!(period>0)||streetPeriod%period!==0||
      !Array.isArray(steps)||!steps.length||!spans?.length;
  })) throw new Error('Неполные маршруты прохожих');
  return {
    actors,
    sample(time,id,out) {
      const {period,offset,spans,exchange}=entries[id];
      const elapsed=time-offset;
      const pass=Math.floor(elapsed/period);
      out.seconds=elapsed-pass*period;
      out.pass=pass;
      out.opacity=1;
      out.moving=false;
      out.glance=0;
      for (const span of spans) if (out.seconds>=span[0] && out.seconds<=span[1]) {
        out.moving=true;
        // Leave authored interactions alone during a stop and blend back
        // only after the first full step, in both directions of playback.
        const edge=Math.min(out.seconds-span[0],span[1]-out.seconds);
        const t=Math.max(0,Math.min(1,(edge-.45)/.82));
        out.glance=t*t*(3-2*t);
        // Keep a passing greeting focused on the other person, even if
        // the viewer walks up close while the hand is touching the brim.
        if(exchange){
          const gap=Math.max(exchange[0]-out.seconds,out.seconds-exchange[1]);
          const free=Math.max(0,Math.min(1,gap/.56));
          out.glance*=free*free*(3-2*free);
        }
        break;
      }
      return out;
    },
  };
}

export function assembleStreet(people,ride) {
  if (people.fps!==ride.fps||people.frameStart!==ride.frameStart||people.frameEnd!==ride.frameEnd||
      people.anchors?.size!==20) throw new Error('Несогласованные дорожки улицы');
  // The survey cameras still use the original time range. Live motion uses
  // independent modulo clocks and keeps the native origin of each rig.
  return {...people,tracks:[...people.tracks,...ride.tracks],frameEnd:people.sourceLast};
}

export async function loadPeople({walk, streams}) {
  return unpackRide(await readAsset(walk, streams[walk]), true);
}
