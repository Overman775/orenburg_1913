import { Matrix4, PropertyBinding, Quaternion, Vector3 } from 'three';

const BASIS = new Matrix4().set(
  1, 0, 0, 0,
  0, 0, 1, 0,
  0, -1, 0, 0,
  0, 0, 0, 1,
);
const INVERSE_BASIS = BASIS.clone().invert();
const SAMPLE_WIDTHS = { 'world-trs': [7, 10], 'joint-local-trs': [7, 10], 'joint-local-rotation': [4] };

function invalid(id, detail) {
  return new Error(`Дорожка ${id || 'без ID'}: ${detail}`);
}

function trackSamples(track, binary, widths) {
  const { node, samples, offset, count, stride = widths[0] } = track;
  if (Array.isArray(samples)) {
    const width = samples[0]?.length;
    if (!widths.includes(width) || samples.some((row) => !Array.isArray(row) || row.length !== width)) {
      throw invalid(node, `в каждом отсчёте нужны ${widths.join(' или ')} значений`);
    }
    if (offset !== undefined || count !== undefined) throw invalid(node, 'указаны одновременно массив и двоичный диапазон');
    return { count: samples.length, width, get: (i, j) => samples[i][j] };
  }
  if (!binary || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(count) || count <= 0
    || !widths.includes(stride) || count > (binary.byteLength / 4 - offset) / stride) {
    throw invalid(node, 'двоичный диапазон выходит за пределы файла или имеет неверный размер');
  }
  return { count, width: stride, get: (i, j) => binary.getFloat32((offset + i * stride + j) * 4, true) };
}

function frameLookup(node, offset, binary, count) {
  if (offset === undefined) return null;
  if (!binary || !Number.isSafeInteger(offset) || offset < 0 || count > binary.byteLength / 4 - offset) {
    throw invalid(node, 'timesOffset выходит за пределы двоичного файла');
  }
  const get = (index) => binary.getFloat32((offset + index) * 4, true);
  let previous = -Infinity;
  for (let index = 0; index < count; index++) {
    const frame = get(index);
    if (!Number.isFinite(frame) || frame <= previous) throw invalid(node, 'кадры должны строго возрастать');
    previous = frame;
  }
  return get;
}

class SampledTrack {
  constructor(track, binary, frameStart, referenceFrame) {
    const { node, actor, kind, step = 1, scale } = track;
    if (!Object.hasOwn(SAMPLE_WIDTHS, kind) || typeof node !== 'string' || !node.trim()) {
      throw invalid(node, 'нужны ID и известный тип дорожки');
    }
    this.local = kind !== 'world-trs';
    if (this.local && (typeof actor !== 'string' || !actor.trim())) throw invalid(node, 'нужен стабильный ID актёра');
    if (!Number.isSafeInteger(step) || step <= 0) throw invalid(node, 'step должен быть положительным числом кадров');
    if (scale !== undefined && (!Array.isArray(scale) || scale.length !== 3 || !scale.every((value) => Number.isFinite(value) && value > 0))) {
      throw invalid(node, 'постоянный масштаб должен иметь три положительных компонента');
    }
    this.data = trackSamples(track, binary, SAMPLE_WIDTHS[kind]);
    const { count, width, get } = this.data;
    this.rotationStart = width === 4 ? 0 : 3;
    if (this.local && scale !== undefined) throw invalid(node, 'для кости используется экспортный масштаб или stride 10');
    if (width === 10 && scale !== undefined) throw invalid(node, 'масштаб уже находится в отсчётах');
    this.node = node;
    this.actor = actor;
    this.frameStart = frameStart;
    this.step = step;
    this.scale = this.local ? null : (scale ?? [1, 1, 1]);
    this.times = frameLookup(node, track.timesOffset, binary, count);
    const start = this.times ? this.times(0) : frameStart;
    const end = this.times ? this.times(count - 1) : frameStart + (count - 1) * step;
    if (!this.local && (referenceFrame < start || referenceFrame > end)) throw invalid(node, 'опорный кадр вне диапазона');
    this.first = { position: new Vector3(), rotation: new Quaternion(), scale: new Vector3() };
    this.second = { position: new Vector3(), rotation: new Quaternion(), scale: new Vector3() };
    for (let index = 0; index < count; index++) {
      let norm = 0;
      for (let column = 0; column < width; column++) {
        const value = get(index, column);
        if (!Number.isFinite(value) || (column >= 7 && value <= 0)) throw invalid(node, `неверное значение в отсчёте ${index}`);
        if (column >= this.rotationStart && column < this.rotationStart + 4) norm += value * value;
      }
      if (!(norm > 1e-16) || !Number.isFinite(norm)) throw invalid(node, `неверный кватернион в отсчёте ${index}`);
    }
  }

  read(index, pose) {
    const { get, width } = this.data;
    const q = this.rotationStart;
    if (q) pose.position.set(get(index, 0), get(index, 1), get(index, 2));
    pose.rotation.set(get(index, q + 1), get(index, q + 2), get(index, q + 3), get(index, q)).normalize();
    if (width === 10) pose.scale.set(get(index, 7), get(index, 8), get(index, 9));
    else if (this.scale) pose.scale.fromArray(this.scale);
  }

  samplePosition(frame) {
    const last = this.data.count - 1;
    if (!this.times) return Math.max(0, Math.min(last, (frame - this.frameStart) / this.step));
    if (frame <= this.times(0)) return 0;
    if (frame >= this.times(last)) return last;
    let left = 0, right = last;
    while (right - left > 1) {
      const middle = Math.floor((left + right) / 2);
      if (this.times(middle) <= frame) left = middle;
      else right = middle;
    }
    const start = this.times(left);
    return left + (frame - start) / (this.times(right) - start);
  }

  poseAt(frame) {
    const position = this.samplePosition(frame);
    const index = Math.floor(position);
    const alpha = position - index;
    this.read(index, this.first);
    if (alpha > 0) {
      this.read(index + 1, this.second);
      if (this.rotationStart) this.first.position.lerp(this.second.position, alpha);
      this.first.rotation.slerp(this.second.rotation, alpha);
      if (this.data.width === 10) this.first.scale.lerp(this.second.scale, alpha);
    }
    return this.first;
  }

  matrixAt(frame, target) {
    const { position, rotation, scale } = this.poseAt(frame);
    return target.compose(position, rotation, scale).premultiply(BASIS).multiply(INVERSE_BASIS);
  }

  applyLocal(frame, bone) {
    const { position, rotation, scale } = this.poseAt(frame);
    if (this.rotationStart) bone.position.copy(position);
    bone.quaternion.copy(rotation);
    if (this.data.width === 10) bone.scale.copy(scale);
    bone.updateMatrix();
  }
}

export function readMotion(document, bytes = null) {
  if (!document || typeof document !== 'object') throw new Error('Не удалось прочитать данные движения');
  const { version, space, fps, frameStart, frameEnd, referenceFrame = frameStart, tracks } = document;
  if (version !== 1 || space !== 'blender-world-z-up' || !Number.isFinite(fps) || fps <= 0
    || !Number.isSafeInteger(frameStart) || !Number.isSafeInteger(referenceFrame) || !Array.isArray(tracks)) {
    throw new Error('Некорректный заголовок файла движения версии 1');
  }
  if (bytes && bytes.byteLength % 4 !== 0) throw new Error('Длина двоичных дорожек не кратна float32');
  const binary = bytes ? new DataView(bytes) : null;
  if (frameEnd !== undefined && (!Number.isSafeInteger(frameEnd) || frameEnd < frameStart)) {
    throw new Error('Некорректный последний кадр файла движения');
  }
  const parsed = tracks.map((track) => new SampledTrack(track, binary, frameStart, referenceFrame));
  const keys = parsed.map((track) => JSON.stringify([track.local ? track.actor : null, track.node]));
  if (new Set(keys).size !== parsed.length) throw new Error('Повтор ID узла в дорожках движения');
  return { fps, frameStart, frameEnd, referenceFrame, tracks: parsed };
}

function indexNode(index, key, node) {
  if (!key) return;
  if (index.has(key)) index.get(key).push(node);
  else index.set(key, [node]);
}

function depth(node) {
  let level = 0;
  for (let current = node.parent; current; current = current.parent) level++;
  return level;
}

function requireNode(matches, id, name) {
  if (!matches?.length) throw invalid(id, `в glTF отсутствует ${name}`);
  if (matches.length > 1) throw invalid(id, `неоднозначная привязка (${name})`);
  return matches[0];
}

function indexJoints(actor) {
  const members = new Set();
  const joints = new Set();
  actor.traverse((node) => {
    members.add(node);
    if (node.isSkinnedMesh) for (const bone of node.skeleton.bones) joints.add(bone);
  });
  const byId = new Map(), byName = new Map();
  for (const bone of joints) {
    if (!bone?.isBone || !members.has(bone)) continue;
    indexNode(byId, bone.userData.stableId, bone);
    indexNode(byName, bone.userData.name ?? bone.name, bone);
  }
  return { byId, byName };
}

export function animatedSceneRoots(root, clips) {
  const nodes = new Set();
  for (const clip of clips) {
    for (const track of clip.tracks) {
      let target;
      try {
        const { nodeName } = PropertyBinding.parseTrackName(track.name);
        target = PropertyBinding.findNode(root, nodeName);
      } catch {
        return new Set([root]);
      }
      if (!target) return new Set([root]);
      nodes.add(target);
    }
  }
  return nodes;
}

export class MotionPlayer {
  constructor(root, motion, nativeNodes = new Set()) {
    this.motion = motion;
    const byId = new Map(), byName = new Map();
    root.updateWorldMatrix(true, true);
    root.traverse((node) => {
      indexNode(byId, node.userData.stableId, node);
      indexNode(byName, node.name, node);
    });
    const jointIndex = new Map();
    this.bindings = motion.tracks.map((track) => {
      if (track.local) {
        const actor = requireNode(byId.get(track.actor), track.actor, 'корень актёра');
        if (!jointIndex.has(actor)) jointIndex.set(actor, indexJoints(actor));
        const joints = jointIndex.get(actor);
        const node = requireNode(joints.byId.get(track.node) ?? joints.byName.get(track.node),
          `${track.actor}/${track.node}`, 'сустав скиннинга');
        if (nativeNodes.has(node)) throw invalid(track.node, 'сустав уже управляется встроенным клипом glTF');
        return { track, node };
      }
      const node = requireNode(byId.get(track.node) ?? byName.get(track.node), track.node, 'узел');
      const reference = motion.anchors?.get(track.node) ?? track;
      const relative = reference.matrixAt(motion.referenceFrame, new Matrix4()).invert().multiply(node.matrixWorld);
      node.matrixAutoUpdate = false;
      return { track, node, relative, world: new Matrix4(), depth: depth(node) };
    });
    this.nodes = new Set(this.bindings.map(({ node }) => node));
    if (this.nodes.size !== this.bindings.length) throw new Error('Несколько дорожек указывают на один узел glTF');
    this.localBindings = this.bindings.filter(({ track }) => track.local);
    this.worldBindings = this.bindings.filter(({ track }) => !track.local).sort((a, b) => a.depth - b.depth);
    this.inverseParent = new Matrix4();
  }

  setTime(seconds, walking = false) {
    const frame = this.motion.frameStart + seconds * this.motion.fps;
    for (const { track, node, street } of this.localBindings) {
      if (walking && street) {
        if (street.clock.opacity > 0 && street.actor?.sampled!==false) street.track.applyLocal(street.clock.frame, node);
      } else track.applyLocal(frame, node);
    }
    for (const { track, node, relative, world, street } of this.worldBindings) {
      if (walking && street) street.track.matrixAt(street.clock.frame, world);
      else track.matrixAt(frame, world);
      world.multiply(relative);
      if (node.parent) {
        node.parent.updateWorldMatrix(true, false);
        node.matrix.multiplyMatrices(this.inverseParent.copy(node.parent.matrixWorld).invert(), world);
      } else {
        node.matrix.copy(world);
      }
      node.matrixWorldNeedsUpdate = true;
      node.updateWorldMatrix(false, false);
    }
  }

  snapshot() {
    return this.bindings.map(({ track, node }) => {
      node.updateWorldMatrix(true, false);
      return { node: track.node, ...(track.local ? { actor: track.actor } : {}), matrixWorld: node.matrixWorld.toArray() };
    });
  }
}
