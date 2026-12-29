import { streetPeriod, unpackRide } from './ride.js';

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
      const {period,offset,spans}=entries[id];
      const elapsed=time-offset;
      const pass=Math.floor(elapsed/period);
      out.seconds=elapsed-pass*period;
      out.pass=pass;
      out.opacity=1;
      out.moving=false;
      for (const span of spans) if (out.seconds>=span[0] && out.seconds<=span[1]) {
        out.moving=true;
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

export async function loadPeople() {
  const res=await fetch('./life/walk105.bin?v=109');
  if(!res.ok)throw new Error('Не удалось загрузить прогулку горожан');
  const stream=res.body.pipeThrough(new DecompressionStream('gzip'));
  return unpackRide(await new Response(stream).arrayBuffer(),true);
}
