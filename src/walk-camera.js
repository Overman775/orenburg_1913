// First-person movement adapted from norio's Kōenji Station, MIT.
// https://github.com/norio/tokyo-platform/tree/66be30773d9e396975f0b93f82faf935b3d9e141/src
// See public/licenses/tokyo-platform-MIT.txt. The street has independent terrain
// elevation and authored targets. Keep the optical axis separate from the gait.
import { Euler, MathUtils } from 'three';

const { damp, clamp, smoothstep } = MathUtils;
const { sin, cos, PI } = Math;
export const EYE_HEIGHT = 1.563;
export const WALK_SPEED = 2.24;
export const RUN_SPEED = 3.68;
export const STEP_LENGTH = .92;
export const MAX_FRAME = .072;
export const MOUSE_GAIN = .00192;
export const signedAngle = (delta) => Math.atan2(sin(delta), cos(delta));

export function walkFov(aspect) {
  return aspect < 1 ? clamp(68 + 28 * (1 - aspect), 67, 84)
    : clamp(68 - 9 * (aspect - 1), 52, 67);
}

export class WalkCamera {
  constructor(camera) {
    this.camera = camera;
    this.angles = new Euler(0, 0, 0, 'YXZ');
    this.bob = true;
    this.reset(0);
  }

  reset(floor) {
    this.angles.setFromQuaternion(this.camera.quaternion);
    this.angle = this.targetAngle = this.heading = this.angles.y;
    this.pitch = this.targetPitch = this.angles.x;
    this.ground = floor;
    this.height = EYE_HEIGHT;
    this.clock = this.sway = this.roll = this.crouch = 0;
    this.turn = this.pivot = this.running = this.weight = 0;
    this.phase = PI / 2;
    this.stride = STEP_LENGTH;
    this.speed = 0;
    this.intensity = this.bob ? 1 : 0;
  }

  look(dx, dy) {
    this.targetAngle -= clamp(dx, -350, 350) * MOUSE_GAIN;
    // Pitch is already expressed at the eye, unlike an avatar's neck angle.
    if (dy) this.targetPitch = clamp(this.targetPitch - clamp(dy, -350, 350) * MOUSE_GAIN, -.946, .554);
  }

  aim(dt, low) {
    this.angle = damp(this.angle, this.targetAngle, 26, dt);
    this.pitch = damp(this.pitch, this.targetPitch, 25, dt);
    this.crouch = damp(this.crouch, Number(low), 10, dt);
  }

  steer(dt, motion) {
    // A critically damped body turn. The feet catch up to the view without
    // steering the view themselves, including while backing up or sidestepping.
    const change = motion.lengthSq() > 0 ? signedAngle(Math.atan2(-motion.x, -motion.z) - this.heading) : 0;
    if (!this.weight && !this.turn && change > .3) this.phase = 1.5 * PI;
    const frequency = 14, limit = 6.25, decay = Math.exp(-frequency * dt);
    const error = clamp(change, -2 * limit / frequency, 2 * limit / frequency);
    const angularSpeed = this.turn * limit;
    const correction = (frequency * error - angularSpeed) * dt;
    this.turn = decay * (angularSpeed + frequency * correction) / limit;
    this.pivot = damp(this.pivot, Math.abs(this.turn), 15, dt);
    const delta = error - (error + correction) * decay;
    this.heading += delta;
    return delta;
  }

  step(dt, distance, turn) {
    this.speed = distance / Math.max(.0001, dt);
    this.weight = damp(this.weight, Math.min(1, this.speed / WALK_SPEED), 14, dt);
    this.running = damp(this.running, smoothstep(this.speed, WALK_SPEED, RUN_SPEED),
      10 - 9.5 * Math.abs(this.turn), dt);
    this.stride = (STEP_LENGTH + .27 * this.running) * (1 - .38 * this.crouch);
    if (this.weight < .001 && this.pivot < .001 && Math.abs(this.turn) < .001) {
      this.weight = this.running = this.pivot = this.turn = 0;
      this.phase = PI / 2;
    }
    const last = Math.floor(this.phase / PI);
    this.phase += PI * Math.max(distance / this.stride, Math.abs(turn) / 1.68);
    const foot = Math.floor(this.phase / PI);
    return foot === last || this.speed < .04 ? 0 : (foot % 2 ? 1 : -1);
  }

  render(dt, feet, lateral) {
    this.clock += dt;
    const t = this.clock;
    this.intensity = damp(this.intensity, this.bob ? 1 : 0, 12, dt);
    if (this.intensity < .0001) this.intensity = 0;
    if (this.intensity > .9999) this.intensity = 1;
    const strength = this.intensity;
    const weight = (this.weight + .39 * this.running) * strength;
    const shift = weight * sin(this.phase);
    const bounce = -weight * cos(2 * this.phase);
    const heel = weight * sin(4 * this.phase);
    const breathing = strength * .0039 * sin(t * 1.74);
    // A stair riser changes the support plane instantly. Ease only that plane,
    // leaving the higher-frequency displacement of the eye intact.
    this.ground = damp(this.ground, feet.y, 16, dt);
    const eye = EYE_HEIGHT - .603 * this.crouch + .026 * bounce + .004 * heel + breathing;
    this.height = damp(this.height, eye, 39, dt);
    const bank = clamp((this.angle - this.targetAngle) * .087, -.048, .048) - .013 * lateral;
    this.roll = damp(this.roll, strength * bank - .014 * shift, 12, dt);
    this.sway = .04 * shift + strength * .002 * sin(t * 1.4);
    this.camera.position.set(feet.x + this.sway * cos(this.angle), this.ground + this.height,
      feet.z - this.sway * sin(this.angle));
    this.camera.rotation.set(
      this.pitch + .005 * bounce + .0037 * heel + .41 * breathing,
      this.angle + .007 * shift + strength * .0014 * sin(t * 1.22),
      this.roll + strength * .0018 * cos(t * .84), 'YXZ');
  }

  stats() {
    return { speed:this.speed, stride:this.stride, phase:this.phase, weight:this.weight, running:this.running,
      angle:this.angle, pitch:this.pitch, height:this.height, crouch:this.crouch, roll:this.camera.rotation.z,
      sway:this.sway, ground:this.ground, bob:this.bob };
  }
}
