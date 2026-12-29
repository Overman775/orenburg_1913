import { Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { fromLocal, localCoordinates } from './coordinates.js';

function checkRect({ s0, s1, t0, t1 }, label) {
  if (![s0, s1, t0, t1].every(Number.isFinite) || s0 >= s1 || t0 >= t1) {
    throw new Error(`Некорректные пределы коллизии ${label}`);
  }
}

const BANK_SEAM = 0.008;
const LOW_BANK_REACH = 0.14;

function addGutterSupports(graph, bounds) {
  const floors = bounds.filter((bound) => bound.kind === 'floor');
  for (const ditch of floors) {
    const main = /^drain[WE]\d+$/.test(ditch.id);
    if (!main && !/^cross_drain\d+[+-]?1[+-]?1$/.test(ditch.id)) continue;
    const [a0, a1, b0, b1] = main ? ['t0', 't1', 's0', 's1'] : ['s0', 's1', 't0', 't1'];
    const banks = floors.filter((bank) => bank !== ditch && bank.z > ditch.z
      && bank[b0] < ditch[b1] && bank[b1] > ditch[b0]);
    const lowerCoordinate = banks.filter((bank) => Math.abs(bank[a1] - ditch[a0]) <= BANK_SEAM);
    const upperCoordinate = banks.filter((bank) => Math.abs(bank[a0] - ditch[a1]) <= BANK_SEAM);
    for (const first of lowerCoordinate) for (const second of upperCoordinate) {
      const begin = Math.max(ditch[b0], first[b0], second[b0]);
      const end = Math.min(ditch[b1], first[b1], second[b1]);
      if (end <= begin) continue;

      // Start putting weight on the low bank before the ditch. The centre can then
      // leave the high edge without the rear of the capsule catching on the lip.
      const crossStart = ditch[a0] - (first.z < second.z ? Math.min(LOW_BANK_REACH, first[a1] - first[a0]) : BANK_SEAM);
      const crossEnd = ditch[a1] + (second.z < first.z ? Math.min(LOW_BANK_REACH, second[a1] - second[a0]) : BANK_SEAM);
      if (Math.abs(first.z - second.z) > 0.24 * (crossEnd - crossStart)) continue;
      const corners = main
        ? [[begin, crossStart, first.z], [begin, crossEnd, second.z], [end, crossStart, first.z], [end, crossEnd, second.z]]
        : [[crossStart, begin, first.z], [crossStart, end, first.z], [crossEnd, begin, second.z], [crossEnd, end, second.z]];
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((point) => fromLocal(...point).toArray()), 3));
      geometry.setIndex([0, 1, 2, 1, 3, 2]);
      const support = new Mesh(geometry);
      support.name = `${ditch.id} · walk support`;
      support.userData.walkGutterSupport = ditch.id;
      graph.add(support);
    }
  }
}

// The wood has visible gaps, but a shoe always bears on its neighbours.
// Sample a continuous top, without the hidden risers of stacked collision
// boxes. The octree still handles every wall, post, fence, kerb and floor.
function deckSampler(ramps) {
  const list=Array.from(ramps);
  return (x,z)=>{
    const {s,t}=localCoordinates(x,-z);
    for(const r of list){
      const ds=s-r.s,dt=t-r.t;
      if(Math.abs(ds)>r.length+r.half || Math.abs(dt)>r.length+r.half) continue;
      const along=ds*r.ds+dt*r.dt;
      if(along<0 || along>r.length || Math.abs(ds*r.dt-dt*r.ds)>r.half) continue;
      const a=along/r.length*(r.heights.length-1);
      const i=Math.min(r.heights.length-2,Math.floor(a));
      return r.heights[i]+(r.heights[i+1]-r.heights[i])*(a-i);
    }
    return null;
  };
}

export function rectangleColliders(bounds, limits) {
  const graph = new Group();
  graph.userData.walkRectangles = true;
  const ramps = new Set();
  const sAxis = fromLocal(1, 0, 0);
  const bearing = Math.atan2(-sAxis.x, -sAxis.z);
  for (const bound of bounds) {
    const { id = '', kind, s0, s1, t0, t1, z, height = kind === 'wall' ? 3.2 : 0.14 } = bound;
    checkRect(bound, id);
    if (!['wall', 'floor', 'step'].includes(kind) || !Number.isFinite(z) || !Number.isFinite(height) || height <= 0) {
      throw new Error(`Некорректная коллизия ${id}`);
    }
    if(bound.ramp){ramps.add(bound.ramp);continue;}
    const box = new Mesh(new BoxGeometry(t1 - t0, height, s1 - s0));
    const centerY = z + (kind === 'wall' ? height : -height) / 2;
    box.position.copy(fromLocal((s0 + s1) / 2, (t0 + t1) / 2, centerY));
    box.rotateY(bearing+(bound.yaw??0));
    box.name = id;
    graph.add(box);
  }
  addGutterSupports(graph, bounds);
  if(ramps.size)graph.userData.deckHeight=deckSampler(ramps);
  if (limits) checkRect(limits, 'зоны ходьбы');
  const allowed = limits ? (east, threeZ) => {
    const { s, t } = localCoordinates(east, -threeZ);
    const margin = 0.25;
    return s >= limits.s0 + margin && s <= limits.s1 - margin && t >= limits.t0 + margin && t <= limits.t1 - margin;
  } : null;
  return { graph, allowed };
}

export function probeColliders(model, metadata) {
  const graph = model.clone(true);
  const excluded = new Set(metadata.walk?.excludeNodes ?? ['B01_H05_Meter']);
  const remove = [];
  graph.traverse((node) => {
    if (excluded.has(node.name) || node.userData.walkCollision === false) remove.push(node);
  });
  for (const node of remove) node.removeFromParent();

  const floors = metadata.walk?.floorNodes ?? ['B01_H05_Pavement'];
  const floorBox = new Box3();
  for (const name of floors) {
    const node = graph.getObjectByName(name);
    if (node) floorBox.expandByObject(node);
  }
  const { min, max } = floorBox.isEmpty() ? new Box3().setFromObject(graph) : floorBox.expandByScalar(0.12);
  return {
    graph,
    allowed: (x, z) => x >= min.x && x <= max.x && z >= min.z && z <= max.z,
  };
}

export function measureNode(model, name) {
  const object = model.getObjectByName(name);
  if (!object) return null;
  const bounds = new Box3().setFromObject(object, true);
  if (bounds.isEmpty()) return null;
  return { name, dimensions: bounds.getSize(new Vector3()).toArray(), min: bounds.min.toArray(), max: bounds.max.toArray() };
}
