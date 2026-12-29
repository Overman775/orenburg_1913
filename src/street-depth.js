import { BackSide, BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

export const windowDepthPairs = Object.freeze([
  Object.freeze({ foreground: 'B01.Ledge', background: 'B01.Civic', assembly: 'window' }),
]);

const PLANE_TOLERANCE = 0.000012;
const MIN_AREA = 1e-9;

function faceList(geometry, transform) {
  const { index } = geometry;
  const { position } = geometry.attributes;
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(transform));
  const count = index?.count ?? position.count;
  const faces = [];
  const edge = new Vector3();
  for (let offset = 0; offset < count; offset += 3) {
    const ids = [0, 1, 2].map((i) => index ? index.getX(offset + i) : offset + i);
    const [a, b, c] = ids.map((i) => points[i]);
    const normal = new Vector3().subVectors(b, a).cross(edge.subVectors(c, a));
    if (normal.lengthSq() <= 1e-14) continue;
    normal.normalize();
    const minimum = new Vector3().copy(a).min(b).min(c);
    const maximum = new Vector3().copy(a).max(b).max(c);
    faces.push({ ids, points: [a, b, c], normal, minimum, maximum, plane: normal.dot(a) });
  }
  return faces;
}

function project(points, normal) {
  const x = Math.abs(normal.x), y = Math.abs(normal.y), z = Math.abs(normal.z);
  if (x >= y && x >= z) return points.map((point) => [point.y, point.z]);
  if (y >= z) return points.map((point) => [point.x, point.z]);
  return points.map((point) => [point.x, point.y]);
}

export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    const [nextX, nextY] = points[(i + 1) % points.length];
    sum += x * nextY - y * nextX;
  }
  return sum;
}

export function clipTriangle(subject, clip) {
  let polygon = subject;
  const orientation = Math.sign(signedArea(clip));
  for (let i = 0; i < clip.length && polygon.length; i++) {
    const [x, y] = clip[i];
    const [nextX, nextY] = clip[(i + 1) % clip.length];
    const edgeX = nextX - x, edgeY = nextY - y;
    const distance = (point) => orientation * (edgeX * (point[1] - y) - edgeY * (point[0] - x));
    const clipped = [];
    let previous = polygon.at(-1);
    let previousDistance = distance(previous);
    for (const current of polygon) {
      const currentDistance = distance(current);
      if ((previousDistance < 0) !== (currentDistance < 0)) {
        const fraction = previousDistance / (previousDistance - currentDistance);
        clipped.push([previous[0] + (current[0] - previous[0]) * fraction, previous[1] + (current[1] - previous[1]) * fraction]);
      }
      if (currentDistance >= 0) clipped.push(current);
      previous = current;
      previousDistance = currentDistance;
    }
    polygon = clipped;
  }
  return polygon;
}

function facesOnSamePlane(a, b) {
  const epsilon = PLANE_TOLERANCE;
  return a.maximum.x + epsilon >= b.minimum.x && a.minimum.x - epsilon <= b.maximum.x
    && a.maximum.y + epsilon >= b.minimum.y && a.minimum.y - epsilon <= b.maximum.y
    && a.maximum.z + epsilon >= b.minimum.z && a.minimum.z - epsilon <= b.maximum.z
    && a.normal.dot(b.normal) > 0.9999995
    && b.points.every((point) => Math.abs(a.normal.dot(point) - a.plane) <= epsilon)
    && a.points.every((point) => Math.abs(b.normal.dot(point) - b.plane) <= epsilon);
}

function interpolateWeights([x, y], [a, b, c]) {
  const denominator = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / denominator;
  const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / denominator;
  return [u, v, 1 - u - v];
}

function constantAttribute(attribute, ids) {
  if (!attribute) return true;
  const [a, b, c] = ids;
  for (let channel = 0; channel < attribute.itemSize; channel++) {
    const first = attribute.getComponent(a, channel);
    if (Math.abs(attribute.getComponent(b, channel) - first) > 1e-5
      || Math.abs(attribute.getComponent(c, channel) - first) > 1e-5) return false;
  }
  return true;
}

function matchingPatches(foreground, background, transform) {
  const biased = [];
  const frontFaces = faceList(foreground, new Matrix4());
  const backFaces = faceList(background, transform);
  for (const front of frontFaces) {
    // A clipped triangle must preserve the original interpolated shading as well as the silhouette.
    if (!constantAttribute(foreground.attributes.normal, front.ids)
      || !constantAttribute(foreground.attributes.tangent, front.ids)) continue;
    let subject;
    for (const back of backFaces) {
      if (!facesOnSamePlane(front, back)) continue;
      subject ??= project(front.points, front.normal);
      const clipped = clipTriangle(subject, project(back.points, front.normal));
      for (let i = 1; i + 1 < clipped.length; i++) {
        const face = [clipped[0], clipped[i], clipped[i + 1]];
        if (Math.abs(signedArea(face)) <= MIN_AREA) continue;
        biased.push({ ids: front.ids, weights: face.map((point) => interpolateWeights(point, subject)) });
      }
    }
  }
  return biased;
}

/** Clip the foreground to the shared coplanar area inside its authored assembly. */
export function streetDepthPatches(node, rules, cache) {
  const { parent, material } = node;
  if (!parent || material.side === BackSide || !material.depthTest || !material.depthWrite || material.polygonOffset
    || material.alphaTest || material.alphaHash) return null;
  const fronts = rules.filter(({ foreground, assembly }) => material.name === foreground
    && (!assembly || `${parent.name}/${node.name}`.toLowerCase().includes(assembly.toLowerCase())));
  if (!fronts.length) return null;
  const relatives = new Set(fronts.map(({ background }) => background));
  const overlay = [];
  const inverse = node.matrix.clone().invert();
  for (const sibling of parent.children) {
    if (!sibling.isMesh || !sibling.visible || !relatives.has(sibling.material?.name) || sibling.material.transparent
      || sibling.material.alphaTest || sibling.material.side === BackSide || sibling.material.polygonOffset
      || !sibling.geometry.attributes.position || sibling.geometry.groups.length) continue;
    const transform = inverse.clone().multiply(sibling.matrix);
    const key = [node.geometry.uuid, sibling.geometry.uuid, ...transform.elements].join('|');
    if (!cache.has(key)) cache.set(key, matchingPatches(node.geometry, sibling.geometry, transform));
    overlay.push(...cache.get(key));
  }
  return overlay.length ? overlay : null;
}

export function createStreetDepthGeometry(source, patches) {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const values = new Float32Array(patches.length * 3 * attribute.itemSize);
    let offset = 0;
    for (const { ids: [a, b, c], weights } of patches) {
      for (const [u, v, w] of weights) for (let channel = 0; channel < attribute.itemSize; channel++) {
        values[offset++] = attribute.getComponent(a, channel) * u + attribute.getComponent(b, channel) * v + attribute.getComponent(c, channel) * w;
      }
    }
    geometry.setAttribute(name, new BufferAttribute(values, attribute.itemSize));
  }
  return geometry;
}
