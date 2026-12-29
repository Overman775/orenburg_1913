const periodSeconds = 204;

// Travel windows are from the v093 blocking. Each start is a time in the independent street period.
const definitions = {
  Cast_Reader: [[101.5, 203.5], [[0, 72.749259]]],
  Cast_Courier: [[12, 114], [[86.82, 110.582881], [115.503881, 130.428353], [140.588353, 176.30908]]],
  Cast_Tobacco: [[180.614], [[180.614, 195.19271], [200.82871, 215.95157]]],
  Cast_Birch: [[54.05, 156.05], [[16.73, 86.511419]]],
  Cast_Practice: [[54, 156], [[16.68, 85.500588]]],
  Cast_Velvet: [[47, 115, 183], [[5.437, 35.195439], [42.800439, 64.454614]]],
  Cast_Silk: [[38.25, 106.25, 174.25], [[44.839, 63.883076], [70.373076, 94.604887]]],
  Cast_Summer: [[41.75, 107.75, 176.75], [[31.167, 81.331805]]],
  Cast_Senior: [[86, 188], [[72.116, 91.278448], [95.508448, 142.084067]]],
  Cast_Shade: [[13.5, 64.5, 115.5, 166.5], [[98.315, 107.73484], [110.05284, 141.557678]]],
  Cast_Letter: [[4, 72, 140], [[137.161, 163.864495], [170.047495, 199.233345]]],
  Cast_Sparrow: [[20.25, 88.25, 156.25], [[156.028, 214.888738]]],
  Cast_Bronze: [[66, 134, 202], [[133.938, 182.730135]]],
  Cast_Lilac: [[32.092683, 72.892683, 113.692683, 154.492683, 195.292683], [[195.32, 205.068515], [221.954515, 227.764579]]],
  Cast_Fawn: [[24.5, 92.5, 160.5], [[163.88, 209.025775]]],
  Cast_Trade: [[1.5, 69.5, 137.5], [[142.945, 190.153089]]],
  Cast_Valley: [[59.75, 129.5, 199], [[0, 5.081926], [7.398926, 46.918822]]],
};

export const pedestrianSchedule = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([id, [starts, travel]]) => [id, Object.freeze({
  starts: Object.freeze(starts), travel: Object.freeze(travel.map((range) => Object.freeze(range))),
  sourceStart: travel[0][0], sourceEnd: travel.at(-1)[1],
})])));
const actors = Object.freeze(Object.keys(pedestrianSchedule));
const smooth = (value) => value * value * (3 - 2 * value);

export function createPedestrianLoops({ period = periodSeconds } = {}) {
  if (period !== periodSeconds) throw new RangeError(`Расписание пешеходов рассчитано на ${periodSeconds} с`);
  return {
    period,
    actors,
    /** The source pose can switch at opacity zero. A walking pause still samples gestures. */
    sample(seconds, actorId, out = {}) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Время прогулки должно быть конечным и неотрицательным');
      if (!Object.hasOwn(pedestrianSchedule, actorId)) return null;
      const actor = pedestrianSchedule[actorId];
      const phase = seconds % period;
      const duration = actor.sourceEnd - actor.sourceStart;
      let elapsed = Infinity;
      for (const start of actor.starts) {
        const delta = phase - start;
        elapsed = Math.min(elapsed, delta < 0 ? delta + period : delta);
      }
      if (elapsed >= duration) {
        out.seconds = actor.sourceStart;
        out.opacity = 0;
        out.moving = false;
      } else {
        out.seconds = actor.sourceStart + elapsed;
        out.opacity = smooth(Math.min(1, elapsed / 0.8, (duration - elapsed) / 0.9));
        out.moving = out.opacity > 0 && actor.travel.some(([first, last]) => out.seconds >= first && out.seconds < last);
      }
      return out;
    },
  };
}
