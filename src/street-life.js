import { MathUtils, MeshDepthMaterial, Vector3 } from 'three';
import { advanceActivity, attend, bindActivities, needsPose } from './actor-activity.js';
import { createPedestrianLoops } from './pedestrian-loops.js';
import { sampleRide, streetPeriod } from './ride.js';
import { processionClocks } from './procession.js';
import { motionBase } from './optics-state.js';

const { smoothstep, clamp } = MathUtils;
const team = new Set(['Cast_Driver', 'Cast_Visitor', 'Cast_Equipage']);
const trackKey = track => (track.actor ?? '') + '/' + track.node;

// Screen-door coverage keeps the eyes, coat, wheel spokes, reins and skin in
// the same pixels. The same rule in the sun pass avoids a detached shadow.
// Opaque surfaces keep normal depth writes and need no sorted alpha passes.
function fadeMaterial(material, coverage, source = material, motionIndex) {
  const before = source.onBeforeCompile, key = source.customProgramCacheKey();
  material.onBeforeCompile = function(shader, renderer) {
    before.call(this, shader, renderer);
    // Only opaque colour writes carry an actor ID. This spare channel of the
    // linear RGBA16F buffer never participates in the displayed canvas alpha.
    if(motionIndex!=null && !material.transparent){
      shader.uniforms.actorTag={value:motionBase+motionIndex};
      shader.fragmentShader='uniform float actorTag;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=actorTag;');
    }
    shader.uniforms.streetCoverage = coverage;
    shader.fragmentShader = 'uniform float streetCoverage;\n' + shader.fragmentShader.replace('void main() {', `
      void main() {
        if (streetCoverage < 1.0) {
          float grain = fract(52.982 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
          if (grain >= streetCoverage) discard;
        }`);
  };
  material.customProgramCacheKey = () => key + ':street-coverage';
  return material;
}

function installCoverage(meshes, proxies, actors, webgpu) {
  const clocks=new Set([...actors.values()].map(actor=>actor.clock));
  let index=0;
  for(const clock of clocks)clock.motionIndex=index++;
  // Three may share the same hat or skin material across several rigs.
  // Isolate only the uniforms. Textures and compiled programs stay shared.
  for (const mesh of meshes) {
    let owner = mesh.parent;
    while (owner && !actors.has(owner.userData.stableId)) owner = owner.parent;
    const actor = owner && actors.get(owner.userData.stableId);
    if (!actor) continue;
    const { clock } = actor;
    const original = mesh.material;
    if (!clock.materials.has(original)) {
      // Preserve NodeMaterial's graph-aware key on WebGPU. The TSL
      // pass does its own tagging and the coach alone needs a fade mask.
      const instance = original.clone();
      clock.materials.set(original, webgpu ? instance : fadeMaterial(instance, clock.coverage, original, clock.motionIndex));
    }
    mesh.material = clock.materials.get(original);
    const shadow = proxies?.get(mesh) ?? mesh;
    if (!webgpu && shadow.castShadow) {
      clock.depth ??= fadeMaterial(new MeshDepthMaterial(), clock.coverage);
      shadow.customDepthMaterial = clock.depth;
    }
    actor.meshes.push(mesh);
  }
}

function makeClock() {
  return {frame:1, seconds:0, opacity:1, moving:false, coverage:{value:1}, materials:new Map()};
}

// One vehicle and one load. A change of livery is possible only during the
// hidden return. Preserve the original dark wood and linen for the film.
const liveries = [
  null,
  {Panel:0x50252a, PaintedSpring:0x332426, Pad:0x5f3e30, WeatherRail:0x663628, Linen:0xf4dfba, Raisin:0xccb4ac},
  {Panel:0x1b3735, PaintedSpring:0x192725, Pad:0x453025, WeatherRail:0x424d3c, Linen:0xbad4e7, Raisin:0xa4bbce},
];

function applyLivery(teamClock, pass) {
  const index = ((pass % liveries.length) + liveries.length) % liveries.length;
  if (teamClock.livery === index) return;
  teamClock.livery = index;
  for (const [source, material] of teamClock.materials) {
    const tone = liveries[index]?.[source.name.slice(4)];
    if (tone) material.color.setHex(tone);
    else material.color.copy(source.color);
  }
}

// All rotations are offsets on freshly sampled poses, never accumulated.
// Source rig is Z-up, local forward is -Y. Path matrices are already Y-up.
function gesture(actor, seconds, camera, actors) {
  const { bones, path, seed, id } = actor;
  const m = path.matrixWorld.elements;
  const x = m[12], z = m[14];
  const t = seconds + seed;
  const partner = actor.clock.continuous ? null :
    id === 'Cast_Practice' ? 'Cast_Birch' : id === 'Cast_Birch' ? 'Cast_Practice' : null;
  // Look towards a companion first, then glance back at the street.
  const special = id === 'Cast_Tobacco' || id === 'Cast_Courier';
  let yaw = 0, pitch = 0;
  if (partner) {
    const other = actors.get(partner);
    const a = other.path.matrixWorld.elements;
    const side = (a[12] - x) * m[0] + (a[14] - z) * m[2];
    const listen = smoothstep(Math.sin(seconds * .66 + (id === 'Cast_Birch' ? .82 : 0)), .26, .91);
    yaw = clamp(side, -1, 1) * .31 * listen * other.clock.opacity;
    pitch = .027 * listen * Math.sin(t * 5.7);
  } else if (!special) {
    const glance = smoothstep(Math.sin(t * .77 + .47 * Math.sin(t * .31)), .48, .98);
    const towardShop = (x * .93846 - z * .345388) * m[0] > 0 ? 1 : -1;
    yaw = towardShop * (.135 + .037 * Math.sin(.33 * t)) * glance;
    pitch = -.037 * glance;
    if (camera) {
      const dx = camera.position.x - x, dz = camera.position.z - z;
      const ahead = dx * m[8] + dz * m[10], side = dx * m[0] + dz * m[2];
      const near = smoothstep(ahead, .25, 2.1) * (1 - smoothstep(ahead, 3.4, 5.8))
        * (1 - smoothstep(Math.abs(side), 1.8, 3.4));
      // A brief glance, without tracking the viewer after passing.
      yaw += (.117 * clamp(side,-1,1) - yaw) * near;
    }
  }
  // Retargeted takes already include nods, direct eye contact and reading.
  const amount = actor.activity.hasTag('free') ? actor.clock.glance ?? 1 : 0;
  attend(actor);
  const amplitude = (special ? .007 : .016) * amount;
  const head = bones.head;
  if (head) {
    const bias = amount * clamp(1 - Math.abs(head.quaternion.z) * 2.5, 0, 1);
    head.rotateZ(bias * yaw + amplitude * Math.sin(t * 1.37));
    head.rotateX(bias * pitch + amplitude * .7 * Math.sin(t * 1.69));
    if (bones.chest) bones.chest.rotateZ(.17 * bias * yaw);
    for (const eye of actor.eyes) eye.rotateZ(.16 * bias * yaw);
  }

  if (actor.hems.length) {
    const wind = Math.sin(.112 * x + .073 * z - seconds * 1.17);
    const gust = .35 + .65 * smoothstep(wind, -.72, .92);
    const strength = (.008 + .004 * Math.sin(t * 2.94)) * gust;
    const lateral = .84 * m[0] + .54 * m[2];
    const fore = .84 * m[8] + .54 * m[10];
    for (const { node, angle } of actor.hems) {
      const wave = Math.sin(t * 4.19 + angle + wind);
      // Only the loose edge moves. The waist stays attached to the pelvis.
      node.position.x += lateral * strength + .0027 * wave;
      node.position.y -= fore * strength + .0024 * Math.cos(t * 3.42 + angle);
      node.rotateX(.006 * gust * wave);
    }
  }
}

export function createStreetLife(world, ride) {
  const { motion, camera } = world;
  const entries = motion.motion.procession;
  const walkers = entries ? processionClocks(entries) : createPedestrianLoops({ period:streetPeriod });
  const horse = makeClock(), actors = new Map();
  const tracks = new Map(ride.tracks.map(track => [trackKey(track), track]));
  for (const {node} of motion.worldBindings) {
    const id = node.userData.actor;
    if (!team.has(id) && !walkers.actors.includes(id)) continue;
    actors.set(id, {
      footfalls:entries?.[id]?.steps,
      talk:entries?.[id]?.talk, period:entries?.[id]?.period,
      id, path:node, clock:team.has(id) ? horse : makeClock(), seed:actors.size * 7.641,
      bones:Object.create(null), eyes:[], hems:[], meshes:[], visible:true,
    });
  }
  if (actors.size !== walkers.actors.length + team.size) throw new Error('Неполный состав прогулки');
  for (const binding of motion.bindings) {
    const { track, node } = binding;
    const actor = actors.get(track.actor ?? node.userData.actor);
    if (!actor) continue;
    const walk = actor.clock === horse ? tracks.get(trackKey(track)) : track;
    if (!walk) throw new Error('Нет дорожки для ' + trackKey(track));
    binding.street = {track:walk, clock:actor.clock, actor};
    if (track.local) {
      actor.bones[track.node] = node;
      if (track.node.startsWith('look.')) actor.eyes.push(node);
      if (track.node.startsWith('hem.') && track.data.width === 7) {
        actor.hems.push({node, angle:Number(track.node.slice(4)) * Math.PI / 4});
      }
    }
  }
  if (entries) for (const actor of actors.values()) actor.clock.continuous = actor.clock!==horse;
  installCoverage(world.skinnedMeshes, world.geometryLod?.shadowMeshes, actors, world.renderer?.isWebGPURenderer);
  const all = Array.from(actors.values());
  bindActivities(actors,entries,horse);
  const lastEye=new Vector3();
  let previous=null;
  const people = all.filter(a => a.clock !== horse);
  if (all.some(actor => !actor.meshes.length)) throw new Error('Не удалось связать модели с маршрутами');
  return {
    actors, horse, active:false,
    sample(seconds, walking) {
      if (walking) {
        sampleRide(seconds, horse);
        horse.frame = ride.frameStart + horse.seconds * ride.fps;
        for (const {id, clock} of people) {
          walkers.sample(seconds, id, clock);
          clock.frame = motion.motion.frameStart + clock.seconds * motion.motion.fps;
        }
      }
      if (walking || this.active) {
        applyLivery(horse, walking ? horse.pass : 0);
        for (const actor of all) {
          const {clock} = actor;
          if (!walking) clock.opacity = 1;
          clock.coverage.value = clock.opacity;
          const visible = clock.opacity > 0;
          if (actor.visible === visible) continue;
          actor.visible = visible;
          for (const mesh of actor.meshes) mesh.visible = visible;
        }
      }
      const continuous=walking && this.active && world.poseLod && previous!==null &&
        seconds>previous && seconds-previous<.14 && lastEye.distanceToSquared(camera.position)<2.25;
      const projection=.86*world.canvas.height*(world.renderScale??1)/Math.tan(camera.getEffectiveFOV()*Math.PI/360);
      let teamDue=false;
      for(const actor of all){
        const changed=advanceActivity(actor,walking);
        actor.sampled=needsPose(actor,seconds,projection,camera.position,continuous,changed);
        if(actor.rider && actor.sampled)teamDue=true;
      }
      // The reins, coach and both riders share one evaluation instant.
      if(teamDue)for(const actor of all)if(actor.rider)actor.sampled=true;
      this.active = walking;
      previous=seconds;
      lastEye.copy(camera.position);
      motion.setTime(seconds, walking);
      if (walking) {
        for (const actor of people) if (actor.visible && actor.sampled) gesture(actor, seconds, camera, actors);
      }
    },
  };
}
