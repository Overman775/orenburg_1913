import { MathUtils, Ray, Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { Octree } from 'three/addons/math/Octree.js';

import { EYE_HEIGHT, WALK_SPEED, RUN_SPEED, MAX_FRAME, WalkCamera, signedAngle } from './walk-camera.js';
export { EYE_HEIGHT, WALK_SPEED, RUN_SPEED, STEP_LENGTH, walkFov } from './walk-camera.js';
const RADIUS = 0.25;
export const FOOT_REACH = RADIUS * .96;
const BODY_HEIGHT = 1.78;
const STEP_UP = 0.23;
const STEP_DOWN = 0.26;
const MAX_SLOPE = 0.66;
export const SKIN = 0.004;
const MAX_MOVE = .0144;
const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);
const HEEL_ANGLES = [0, -Math.PI / 4, Math.PI / 4, -Math.PI / 2, Math.PI / 2];
const MOVEMENT_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
const OTHER_KEYS = new Set(['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyC']);

export class WalkSurface {
  constructor(collisionGraph, allowed = null) {
    const tree = new Octree();
    if (collisionGraph.userData.walkRectangles) {
      // Large overlapping street slabs otherwise subdivide down to millimetres,
      // duplicating triangles in many cells. Narrow phase still uses every face.
      tree.trianglesPerLeaf = 64;
      tree.maxLevel = 9;
    }
    this.octree = tree.fromGraphNode(collisionGraph);
    this.deckHeight = collisionGraph.userData.deckHeight;
    this.allowed = allowed;
    this.ray = new Ray(new Vector3(), DOWN);
    this.normal = new Vector3();
  }

  floor(position, rise, drop) {
    if (this.allowed && !this.allowed(position.x, position.z)) return null;
    this.ray.origin.copy(position);
    this.ray.origin.y += rise;
    const hit = this.octree.rayIntersect(this.ray);
    if (this.deckHeight) {
      const y = this.deckHeight(position.x, position.z);
      if (y !== null && y <= this.ray.origin.y + 1e-6 && y >= position.y - drop - 1e-6 &&
          (!hit || hit.position.y < y)) return position.clone().setY(y);
    }
    if (!hit || hit.distance > rise + drop) return null;
    hit.triangle.getNormal(this.normal);
    return this.normal.y >= MAX_SLOPE ? hit.position : null;
  }

  feet(capsule) {
    return capsule.start.clone().addScaledVector(UP, -RADIUS - SKIN);
  }

  capsuleAt(position) {
    return new Capsule(
      position.clone().addScaledVector(UP, RADIUS + SKIN),
      position.clone().addScaledVector(UP, BODY_HEIGHT - RADIUS + SKIN),
      RADIUS,
    );
  }

  resolve(capsule) {
    for (let pass = 0; pass < 4; pass++) {
      const hit = this.octree.capsuleIntersect(capsule);
      if (!hit || hit.depth < 1e-6) break;
      capsule.translate(hit.normal.multiplyScalar(hit.depth + SKIN));
    }
    return capsule;
  }

  stand(position, rise = STEP_UP, drop = STEP_DOWN) {
    const floor = this.floor(position, rise, drop);
    return floor ? this.clearBodyAt(floor) : null;
  }

  clearBodyAt(position) {
    const capsule = this.capsuleAt(position);
    const collision = this.octree.capsuleIntersect(capsule);
    return collision && collision.depth > SKIN ? null : capsule;
  }

  advance(capsule, move) {
    const start = this.feet(capsule);
    const desired = start.clone().add(move);
    const toe = move.clone().setLength(FOOT_REACH);
    const vanilla = this.resolve(capsule.clone().translate(move));
    const end = this.feet(vanilla);
    const vanillaStand = this.stand(end, STEP_UP - (end.y - start.y), STEP_DOWN + (end.y - start.y));
    const progress = vanillaStand ? this.feet(vanillaStand).sub(start).dot(move) : 0;
    if (progress >= move.lengthSq() * 0.92) return vanillaStand;

    // A diagonal exit can leave support at the side of the rear half of the foot.
    // Keep the height only while this footprint still touches the tread and there is a lower floor.
    const nextFloor = this.floor(desired, STEP_UP, STEP_DOWN);
    if (nextFloor && nextFloor.y < start.y - SKIN) {
      const supported = HEEL_ANGLES.some((angle) => {
        const heel = toe.clone().applyAxisAngle(UP, angle);
        return this.floor(desired.clone().sub(heel), SKIN, SKIN);
      });
      const edge = supported && this.clearBodyAt(desired);
      if (edge) return edge;
    }

    // Raise only within the configured step height and check overhead while lifting.
    const lifted = capsule.clone().translate(new Vector3(0, STEP_UP, 0));
    const overhead = this.octree.capsuleIntersect(lifted);
    if (!overhead || overhead.depth <= SKIN) {
      const stepped = this.resolve(lifted.translate(move));
      const steppedFeet = this.feet(stepped);
      steppedFeet.y = start.y;
      const steppedStand = this.stand(steppedFeet);
      if (steppedStand && this.feet(steppedStand).sub(start).dot(move) > progress + 1e-8
          && steppedFeet.distanceToSquared(desired) <= move.lengthSq()) return steppedStand;
      // A capsule meets the riser before its center reaches the tread. Test support
      // near the toe so the foot can begin to rise without passing through the riser.
      if (nextFloor && steppedFeet.distanceToSquared(desired) <= move.lengthSq()) {
        const toeFloor = this.floor(steppedFeet.clone().add(toe), STEP_UP, SKIN);
        if (toeFloor && toeFloor.y > nextFloor.y + SKIN) {
          const raised = this.clearBodyAt(steppedFeet.setY(toeFloor.y));
          if (raised && this.feet(raised).sub(start).dot(move) > progress + 1e-8) return raised;
        }
      }
    }
    return progress > 0 ? vanillaStand : capsule;
  }

  findSafe(origin, search = 5) {
    // Begin at the camera's projected feet. Search nearby only when the camera is an exterior view.
    const exact = this.stand(origin, 0.5, 3);
    if (exact) return exact;
    for (let radius = 0.4; radius <= search; radius += 0.4) {
      const count = Math.ceil(2 * Math.PI * radius / 0.5);
      for (let index = 0; index < count; index++) {
        const angle = index * 2 * Math.PI / count;
        const point = origin.clone().add(new Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius));
        const safe = this.stand(point, 0.5, 3);
        if (safe) return safe;
      }
    }
    return null;
  }
}

export class Walker {
  constructor(camera, surface) {
    this.camera = camera;
    this.surface = surface;
    this.capsule = this.safe = null;
    this.keys = new Set();
    this.view = new WalkCamera(camera);
    this.direction = new Vector3();
    this.velocity = new Vector3();
    this.delta = new Vector3();
    this.path = this.pathResult = null;
    this.onStep = null;
    this.arrowWalk = false;
    this.stickX = this.stickY = 0;
    this.autoFast = false;
  }

  spawn(feet, aim, search) {
    const capsule = this.surface.findSafe(feet, search);
    if (!capsule) return false;
    this.safe = { capsule, aim: aim.clone() };
    this.reset();
    return true;
  }

  feet() { return this.surface.feet(this.capsule); }

  reset() {
    if (!this.safe) return;
    this.stop();
    this.capsule = this.safe.capsule.clone();
    const feet = this.feet();
    this.camera.position.copy(feet).y += EYE_HEIGHT;
    this.camera.lookAt(this.safe.aim);
    this.view.reset(feet.y);
  }

  stop(result = null) {
    this.keys.clear();
    this.velocity.set(0, 0, 0);
    this.stickX = this.stickY = 0;
    this.path = null;
    this.pathResult = result;
  }

  interrupt() {
    if (!this.path) return;
    this.pathResult = 'interrupted';
    this.path = null;
  }

  key(code, pressed) {
    if (!MOVEMENT_KEYS.has(code) && !OTHER_KEYS.has(code)) return false;
    if (pressed) {
      if (MOVEMENT_KEYS.has(code) || code.startsWith('Arrow')) this.interrupt();
      this.keys.add(code);
    } else this.keys.delete(code);
    return true;
  }

  stick(x, y) {
    if (x || y) this.interrupt();
    this.stickX = x;
    this.stickY = y;
  }

  look(dx, dy) { this.view.look(dx, dy); }

  follow(path) {
    this.stop();
    this.path = { points: path, index: 0, stalled: 0 };
  }

  routeMotion(feet, frameTime, speed) {
    const { points } = this.path;
    const move = this.direction;
    while (this.path.index < points.length) {
      move.subVectors(points[this.path.index], feet).setY(0);
      if (move.lengthSq() > .05 ** 2) break;
      this.path.index++;
    }
    const i = this.path.index;
    if (i >= points.length) {
      this.stop('completed');
      return move.set(0, 0, 0);
    }
    // Anticipate a corner with the eyes only. The feet still pass through
    // each waypoint, including the ends of the narrow timber crossings.
    const distance = move.length();
    this.path.remaining = distance;
    const heading = Math.atan2(-move.x, -move.z);
    let goal = heading;
    if (i+1 < points.length) {
      const next = points[i+1];
      const after = Math.atan2(points[i].x-next.x, points[i].z-next.z);
      const approach = 1 - MathUtils.smoothstep(distance, .05, .74 * speed);
      goal += signedAngle(after-heading) * .54 * approach;
    }
    const view = this.view;
    const turn = signedAngle(goal-view.targetAngle);
    const maximum = 2.52 * frameTime;
    view.targetAngle += MathUtils.clamp(turn * (1-Math.exp(-6*frameTime)), -maximum, maximum);
    view.targetPitch = MathUtils.damp(view.targetPitch, 0, 3, frameTime);
    return move.setLength(i === points.length-1 ? Math.min(speed, distance * 5.2) : speed);
  }

  // Per-frame motion with distance-limited substeps. A fast display gets
  // a new eye position every frame and a slow one cannot tunnel through a wall.
  advance(dt, before) {
    const move = this.delta.copy(this.velocity).multiplyScalar(dt);
    // At 30 Hz a running stride advances 12.3 cm, farther than the entire
    // 10 cm waypoint catchment. Never overshoot and oscillate across a corner.
    if (this.path) move.clampLength(0, this.path.remaining);
    const distance = move.length();
    if (distance < 1e-12) return before;
    const count = Math.ceil(distance / MAX_MOVE);
    move.multiplyScalar(1 / count);
    for (let i = 0; i < count; i++) {
      this.capsule = this.surface.advance(this.capsule, move);
    }
    return this.feet();
  }

  update(elapsed) {
    if (!this.capsule || !(elapsed > 0)) return;
    const dt = Math.min(elapsed, MAX_FRAME);
    const keys = this.keys;
    const held = code => Number(keys.has(code));
    const x = held('ArrowRight') - held('ArrowLeft');
    const y = held('ArrowUp') - held('ArrowDown');
    if (!this.arrowWalk && (x || y)) this.look(x * dt * 857, -y * dt * 631);
    const right = MathUtils.clamp(this.stickX + held('KeyD') - held('KeyA') + (this.arrowWalk ? x : 0), -1, 1);
    const forward = MathUtils.clamp(this.stickY + held('KeyW') - held('KeyS') + (this.arrowWalk ? y : 0), -1, 1);
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(this.stickX,this.stickY) > .85
      || (this.path && this.autoFast);
    const view = this.view;
    const baseSpeed = fast ? RUN_SPEED : WALK_SPEED;
    const before = this.feet();
    const move = this.direction;
    if (this.path) this.routeMotion(before,dt,baseSpeed);
    view.aim(dt,keys.has('KeyC'));
    const stance = 1 - .58 * view.crouch;
    if (this.path) {
      // Ease changes in speed along the actual direction of the path.
      const speed = MathUtils.damp(this.velocity.length(), move.length()*stance, 10, dt);
      this.velocity.copy(move).setLength(Math.min(speed, move.length()*1.25));
    } else {
      move.set(right, 0, -forward).clampLength(0, 1).applyAxisAngle(UP, view.angle).multiplyScalar(baseSpeed*stance);
      const rate = move.lengthSq() ? 10 : 14;
      this.velocity.lerp(move, 1 - Math.exp(-rate*dt));
      if (!move.lengthSq() && this.velocity.lengthSq() < 1e-20) this.velocity.set(0,0,0);
    }
    const rotation = view.steer(dt, move);
    const after = this.advance(dt, before);
    const distance = Math.hypot(after.x - before.x, after.z - before.z);
    if (this.path) {
      const distanceAlong = (after.x-before.x)*this.velocity.x + (after.z-before.z)*this.velocity.z;
      this.path.stalled = distanceAlong <= .05 * dt * this.velocity.lengthSq() ? this.path.stalled+dt : 0;
      if (this.path.stalled > .75) this.stop('blocked');
    }
    const side = view.step(dt, distance, rotation);
    if (side) this.onStep?.(after, side);
    view.render(dt, after, right);
  }
}
