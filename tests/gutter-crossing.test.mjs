import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { rectangleColliders } from '../src/colliders.js';
import { repairedBounds } from '../src/street-repairs.js';
import { landscapeBounds,readGround } from '../src/ground.js';
import { fromLocal, localCoordinates } from '../src/coordinates.js';
import { WalkSurface } from '../src/walk.js';

const metadata = JSON.parse(await readFile(new URL('../public/scene/street.json', import.meta.url), 'utf8'));
const { limits } = metadata;
const bytes = await readFile(new URL('../public/ground/summer104.bin', import.meta.url));
const {plan} = readGround(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength));
const bounds = landscapeBounds(repairedBounds(metadata.bounds),plan);
const bankObstacles = bounds.filter(({ kind }) => kind === 'wall' || kind === 'step');
const reach = 0.36;

function scene(prototype) {
  const { graph, allowed } = rectangleColliders(bounds, limits);
  const supports = graph.children.filter((node) => node.userData.walkGutterSupport);
  if (prototype) for (const node of supports) node.removeFromParent();
  const surface = new WalkSurface(graph, allowed);
  return { surface, supports };
}

const { surface, supports } = scene(false);
const before = scene(true).surface;

function stepAcross(world, start, end, extra = 0) {
  let capsule = world.stand(start);
  if (!capsule) return null;
  const from = world.feet(capsule);
  const move = end.clone().sub(start).setY(0);
  const span = move.length();
  move.setLength(0.012);
  let maxRise = 0, low = from.y, high = from.y, lastY = from.y;
  const relative = new Vector3();
  for (let i = 0; i < Math.ceil((span + extra) / move.length()) + 32; i++) {
    capsule = world.advance(capsule, move);
    const at = world.feet(capsule);
    low = Math.min(low, at.y);
    high = Math.max(high, at.y);
    maxRise = Math.max(maxRise, Math.abs(at.y - lastY));
    lastY = at.y;
    if (relative.copy(at).sub(from).dot(move) >= (span + extra - 0.018) * move.length()) break;
  }
  const feet = world.feet(capsule);
  return { feet, low, high, maxRise, remaining: relative.copy(end).sub(feet).dot(move) / move.length() };
}

function point(s, t, z = 0.08) {
  return fromLocal(s, t, z);
}

function openPath(s0, t0, s1, t1, deck=null) {
  const margin = 0.28;
  return !bankObstacles.some((tile) => (!deck || tile.ramp!==deck) && Math.max(s0, s1) + margin > tile.s0 && Math.min(s0, s1) - margin < tile.s1
    && Math.max(t0, t1) + margin > tile.t0 && Math.min(t0, t1) - margin < tile.t1);
}

function traverseSamples() {
  const failures = [];
  let tests = 0, worstStep = 0, worstRemaining = 0;
  const covered = new Set();
  const rows = new Map(bounds.map((bound) => [bound.id, bound]));
  for (const mesh of supports) {
    const id = mesh.userData.walkGutterSupport;
    const ditch = rows.get(id);
    const { position } = mesh.geometry.attributes;
    const first = localCoordinates(position.getX(0), -position.getZ(0));
    const last = localCoordinates(position.getX(3), -position.getZ(3));
    const longitudinal = id.startsWith('drain');
    const [a, b] = longitudinal ? ['s', 't'] : ['t', 's'];
    const places = [
      Math.max(first[a] + 0.5, limits[`${a}0`] + 0.5),
      Math.min(last[a] - 0.5, limits[`${a}1`] - 0.5),
    ];
    const section = Math.max(1, Math.ceil((places[1] - places[0]) / 2.7));
    for (let i = 0; i <= section; i++) {
      const station = places[0] + i / section * (places[1] - places[0]);
      for (const tilt of [0, -0.28, 0.28]) {
        const near = { [a]: station - tilt, [b]: ditch[`${b}0`] - reach };
        const far = { [a]: station + tilt, [b]: ditch[`${b}1`] + reach };
        if (!openPath(near.s, near.t, far.s, far.t)) continue;
        const A = point(near.s, near.t);
        const B = point(far.s, far.t);
        if (!surface.allowed(A.x, A.z) || !surface.allowed(B.x, B.z)) continue;
        for (const [start, end] of [[A, B], [B, A]]) {
          tests++;
          covered.add(id);
          const result = stepAcross(surface, start, end);
          if (!result || result.remaining > 0.035 || result.low < -0.015 || result.maxRise > 0.018) {
            failures.push({ id, station, tilt, towards: localCoordinates(end.x, -end.z), result });
          } else {
            worstStep = Math.max(worstStep, result.maxRise);
            worstRemaining = Math.max(worstRemaining, result.remaining);
          }
        }
      }
    }
  }
  return { tests, covered: covered.size, worstStep, worstRemaining, failures };
}

test('street crossfall opens all main and side gutters in both directions, including diagonally', () => {
  assert.equal(supports.length, 14);
  const unchanged = stepAcross(before, point(30, -8.86), point(30, -7.15));
  assert.ok(unchanged.remaining > 1);
  const { failures, ...summary } = traverseSamples();
  console.log(summary);
  assert.equal(summary.covered, 14);
  assert.ok(summary.tests > 750);
  assert.deepEqual(failures.slice(0, 12), [], `Blocked or uneven open samples: ${failures.length}`);
});

test('the clear gutter cannot bypass the palace fence, a lamp post, or the walking limits', () => {
  const fence = stepAcross(surface, point(25.7, 7.14), point(25.7, 10.1), 0.7);
  const fenceFeet = localCoordinates(fence.feet.x, -fence.feet.z);
  assert.ok(fenceFeet.t > 8.74 && fenceFeet.t <= 8.91);
  assert.ok(Math.abs(fence.feet.y - 0.16) < 0.001);
  const lamp = stepAcross(surface, point(84.86, 9), point(84.86, 6.91), 0.7);
  const lampFeet = localCoordinates(lamp.feet.x, -lamp.feet.z);
  assert.ok(lampFeet.t >= 7.76 && lampFeet.t < 7.85);
  const end = stepAcross(surface, point(270.3, -9.4), point(272, -9.4), 0.7);
  const endFeet = localCoordinates(end.feet.x, -end.feet.z);
  assert.ok(endFeet.s <= limits.s1 - 0.25 + 1e-6 && endFeet.s > 270.7);
});

test('gutter supports leave the original bridge and boardwalk height samples intact', () => {
  const treads = bounds.filter(({ id, kind }) => kind === 'step' && /bridge/i.test(id));
  let tested = 0;
  for (const bound of treads) {
    const center = point((bound.s0 + bound.s1) / 2, (bound.t0 + bound.t1) / 2, bound.z);
    const original = before.floor(center, 0.03, 0.03);
    if (!original) continue;
    const modified = surface.floor(center, 0.03, 0.03);
    assert.ok(modified && Math.abs(modified.y - original.y) < 1e-6, bound.id);
    tested++;
  }
  console.log({ bridgeTreads: tested, count: treads.length });
  assert.ok(tested > 260);
});

test('each of the four palace walkways leads through a clear gap in both directions', () => {
  for (const axis of [10.56,23.91,34.74,56.4]) {
    for (const offset of [-.49,0,.49]) for (const reverse of [true,false]) {
      const start=point(axis+offset,6.54,.03);
      const end=point(axis+offset,10.54,.16);
      const result=stepAcross(surface,reverse?end:start,reverse?start:end);
      assert.ok(result && result.remaining<.035,JSON.stringify({axis,offset,reverse,result}));
    }
  }
});

test('each walkable wooden deck follows the curve in either direction without an internal riser',()=>{
  const ramps=new Map();
  for(const b of bounds)if(b.ramp)ramps.set(b.ramp,b.id.slice(0,b.id.lastIndexOf('_')));
  const failures=[];
  let skipped=0,clear=0;
  for(const [r,id] of ramps)for(const bias of [0,-.56,.56]){
    const at=a=>point(r.s+r.ds*a-r.dt*r.half*bias,r.t+r.dt*a+r.ds*r.half*bias,.16);
    const a=at(-.39),b=at(r.length+.39);
    const A=localCoordinates(a.x,-a.z),B=localCoordinates(b.x,-b.z);
    if(!surface.allowed(a.x,a.z)||!surface.allowed(b.x,b.z)||!openPath(A.s,A.t,B.s,B.t,r)){
      skipped++;continue;
    }
    for(const reverse of [false,true]){
      const r=stepAcross(surface,reverse?b:a,reverse?a:b);
      if(!r||r.remaining>.028||r.maxRise>.135)failures.push({id,bias,reverse,r});
      else clear++;
    }
  }
  console.log({decks:ramps.size,clear,skipped,failed:failures.length});
  assert.equal(ramps.size,64);
  assert.ok(clear>260);
  assert.deepEqual(failures.slice(0,5),[]);
});
