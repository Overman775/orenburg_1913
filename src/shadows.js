import { Vector3 } from 'three';
import { fromLocal } from './coordinates.js';

const UP = new Vector3(0, 1, 0);

// One projection fixed in world space for the whole walk. A long rectangular
// texture along the street keeps the texel footprint close to square without
// drawing the buildings again on turns. Actors have a narrower movement volume.
export function blockShadowFit(sun, limits, moving = false) {
  const right = UP.clone().cross(sun).normalize();
  const up = sun.clone().cross(right).normalize();
  const cap = moving ? 9 : 43;
  const side = moving ? 4 : 17;
  const top = moving ? 6 : 33;
  let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
  for (const s of [limits.s0 - cap, limits.s1 + cap]) {
    for (const t of [limits.t0 - side, limits.t1 + side]) {
      for (const h of [-2, top]) {
        const p = fromLocal(s, t, h);
        const x = p.dot(right), y = p.dot(up);
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
  }
  const center = fromLocal((limits.s0+limits.s1)/2, (limits.t0+limits.t1)/2, (top-2)/2);
  return { center, width: Math.ceil((maxX-minX)/2)+1, height: Math.ceil((maxY-minY)/2)+1 };
}

export function blockShadowResolution(maxTextureSize, tier, moving) {
  // Stable across sun angles; Three allocates the target on its first use.
  const maxWidth = tier === 'minimal' ? (moving ? 1536 : 2560)
    : tier === 'high' ? (moving ? 8192 : 12288)
    : tier === 'low' ? (moving ? 3072 : 4096) : (moving ? 6144 : 8192);
  const width = Math.min(maxTextureSize, maxWidth);
  return { width, height: Math.ceil(width * (moving ? .21875 : .3125) / 128) * 128 };
}

function clip(polygon, distance) {
  const out = [];
  let before = polygon.at(-1);
  if (!before) return out;
  let prior = distance(before);
  for (const point of polygon) {
    const current = distance(point);
    if ((current >= 0) !== (prior >= 0)) out.push(before.clone().lerp(point, prior / (prior - current)));
    if (current >= 0) out.push(point);
    before = point;
    prior = current;
  }
  return out;
}

export function streetShadowFit(camera, sun, limits, bounds, size, coverage, minimumRadius) {
  const forward = camera.getWorldDirection(new Vector3()).setY(0);
  if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
  forward.normalize();
  const side = forward.clone().cross(UP);
  const eye = camera.position;
  const reach = Math.tan(camera.fov * Math.PI / 360) * camera.aspect;
  const along = (point) => (point.x - eye.x) * forward.x + (point.z - eye.z) * forward.z;
  const across = (point) => (point.x - eye.x) * side.x + (point.z - eye.z) * side.z;
  const footprint = limits ? [
    fromLocal(limits.s0 - 40, limits.t0 - 10, 0), fromLocal(limits.s1 + 40, limits.t0 - 10, 0),
    fromLocal(limits.s1 + 40, limits.t1 + 10, 0), fromLocal(limits.s0 - 40, limits.t1 + 10, 0),
  ] : [
    new Vector3(bounds.min.x, 0, bounds.min.z), new Vector3(bounds.max.x, 0, bounds.min.z),
    new Vector3(bounds.max.x, 0, bounds.max.z), new Vector3(bounds.min.x, 0, bounds.max.z),
  ];
  const receivers = [
    (point) => along(point) + 14,
    (point) => coverage - along(point),
    (point) => reach * Math.max(0, along(point)) + 13 - across(point),
    (point) => reach * Math.max(0, along(point)) + 13 + across(point),
  ].reduce(clip, footprint);
  if (!receivers.length) return { center: eye.clone(), width: minimumRadius, height: minimumRadius };

  const right = UP.clone().cross(sun).normalize();
  const up = sun.clone().cross(right).normalize();
  const corners = receivers.flatMap((point) => [point, point.clone().setY(Math.min(32, bounds.max.y))]);
  const horizontal = corners.map((point) => point.dot(right));
  const vertical = corners.map((point) => point.dot(up));
  const minX = Math.min(...horizontal), maxX = Math.max(...horizontal);
  const minY = Math.min(...vertical), maxY = Math.max(...vertical);
  const width = Math.max(minimumRadius, Math.ceil((maxX - minX) / 12) * 6 + 6);
  const height = Math.max(minimumRadius, Math.ceil((maxY - minY) / 12) * 6 + 6);
  const snap = (value, radius) => Math.round(value / (2 * radius / size)) * (2 * radius / size);
  const center = right.multiplyScalar(snap((minX + maxX) / 2, width))
    .addScaledVector(up, snap((minY + maxY) / 2, height));
  const depth = receivers.reduce((sum, point) => sum + point.dot(sun), 0) / receivers.length;
  center.addScaledVector(sun, depth + 6 * sun.y);
  return { center, width, height };
}
