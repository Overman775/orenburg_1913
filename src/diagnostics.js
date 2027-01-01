import { Frustum, Matrix4, Sphere, Vector3 } from 'three';
import { cameraSettings, fromBlender, positionCamera, projectAnchor, toBlender } from './coordinates.js';
import { measureNode } from './colliders.js';
import { changeLight } from './light-periods.js';
import { createFootfallPlayer } from './passer-sound.js';
import { sourceRecord } from './static-meshes.js';
import { auditGeometryAttributes } from './attribute-audit.js';
import { castMaterials, createCastLightAudit } from './cast-light.js';
export { finishStreet } from './street-finish.js';

// Installed only for ?qa=1. Camera and navigation state can change after boot.
export function installDiagnostics({
  metadata, options, world, walker, sound, playback, history, presentation, imageControls,
  graphics, automatic, bootStages, startedAt, readyMilliseconds, goTo, repaint, currentView,
}) {
  const clean = options.get('clean') === '1';
  let samples = null;
  let holdStreet = false;
  const castLight = metadata.version === 'B01_v092' && options.get('castLightAudit') === '1'
    ? createCastLightAudit(castMaterials(world.skinnedMeshes), world.scene.environment)
    : null;
  const canvas = world.canvas;
  const camera = world.camera;
  const device = world.driver.name;
  const anchors = (metadata.anchors ?? []).map(({ id, xyz }) => [id, fromBlender(xyz, `ориентира ${id}`)]);
  const meter = measureNode(world.model, metadata.meterNode ?? 'B01_H05_Meter');
  const pavement = measureNode(world.model, 'B01_H05_Pavement');
  const attributeAudit = options.get('attributes') === '1' ? auditGeometryAttributes(world.model) : undefined;
  const shadow = world.sun.shadow;
  const displays = [];
  if (options.get('display') === '1') {
    world.model.traverseVisible((node) => {
      if (node.isMesh && !node.userData.streetBatchProxy && sourceRecord(node, {}).layer === 'Display') displays.push(node);
    });
  }
  const alphaMasks = new Map();
  world.model.traverseVisible((node) => {
    if (!node.isMesh || !node.material?.alphaTest) return;
    const key = node.material.name || node.material.uuid;
    if (!alphaMasks.has(key)) alphaMasks.set(key, { name: key, cutoff: node.material.alphaTest,
      hasAlphaTexture: Boolean(node.material.map || node.material.alphaMap), transparent: node.material.transparent,
      instances: 0, shadowCasters: 0 });
    const detail = alphaMasks.get(key);
    const count = node.isInstancedMesh ? node.count : 1;
    detail.instances += count;
    if (node.castShadow) detail.shadowCasters += count;
  });
  const castMeshes = world.skinnedMeshes.map((mesh) => {
    const shadowMesh = world.geometryLod?.shadowMeshes.get(mesh) ?? mesh;
    return { mesh, shadowMesh, record: sourceRecord(mesh, metadata.byNode ?? {}),
      casts: shadowMesh.castShadow, receives: mesh.receiveShadow };
  });
  const motion = world.motion?.motion;
  let boundScans = 0;
  let boundMs = 0;
  let verticesScanned = 0;
  if (options.get('traceBounds') === '1') {
    for (const mesh of world.skinnedMeshes) {
      const original = mesh.computeBoundingSphere;
      mesh.computeBoundingSphere = function () {
        const before = performance.now();
        original.call(this);
        boundScans++;
        verticesScanned += this.geometry.attributes.position.count;
        boundMs += performance.now() - before;
      };
    }
  }
  const motionDuration = motion?.frameEnd === undefined ? null : (motion.frameEnd - motion.frameStart) / motion.fps;
  const calibration = meter ? (() => {
    const base = new Vector3((meter.min[0] + meter.max[0]) / 2, meter.min[1], (meter.min[2] + meter.max[2]) / 2);
    const tip = base.clone().addScaledVector(world.solar.direction, -meter.dimensions[1] / world.solar.direction.y);
    tip.y = base.y;
    return { base, tip };
  })() : null;
  let reviewPlayer;
  const reviewSteps=[];
  window.b01 = {
    drawBudget() {
      const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
        camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth);
      const result=[];
      const sphere=new Sphere();
      world.scene.traverseVisible(mesh=>{
        if(!mesh.isMesh || !camera.layers.test(mesh.layers) || !mesh.material.visible)return;
        if(mesh.frustumCulled && !frustum.intersectsObject(mesh))return;
        const geo=mesh.geometry;
        if(!geo.boundingSphere)geo.computeBoundingSphere();
        sphere.copy(mesh.boundingSphere??geo.boundingSphere).applyMatrix4(mesh.matrixWorld);
        const count=Math.min(geo.drawRange.count,geo.index?.count??geo.attributes.position.count);
          result.push({name:mesh.name,material:mesh.material.name,source:mesh.userData.layer,
            geometry:geo.id,materialId:mesh.material.id,vertices:geo.attributes.position.count,
            variant:[!!mesh.isInstancedMesh,!!geo.attributes.tangent,geo.attributes.color?.itemSize??0],
          type:mesh.isSkinnedMesh?'actor':mesh.isInstancedMesh?'instances':'mesh',
          distance:Math.round(camera.position.distanceTo(sphere.center)-sphere.radius),
          radius:Math.round(10*sphere.radius)/10,triangles:count*(mesh.count??1)/3});
      });
      return result;
    },
    ...(castLight ? { castLight(mode) {
      const corrections = castLight(mode);
      world.render(0, false);
      return { corrections, time: world.animationTime };
    } } : {}),
    snapshot() {
      const {currentCamera, navigating, currentStop, currentRoute, dpr} = currentView();
      camera.updateMatrixWorld();
      const aim = camera.getWorldDirection(new Vector3());
      const { render, memory } = world.renderer.info;
      return {
        readyMilliseconds, meter, pavement, finish:world.finish?.materials, wind:world.windStats,
        gait: navigating && walker ? walker.view.stats() : null,
        sound: sound?.stats() ?? null,
        sinceNavigationMilliseconds: startedAt + readyMilliseconds, bootStages,
        camera: { id: currentCamera?.id ?? null, eye: toBlender(camera.position), target: currentCamera ? toBlender(currentCamera.aim) : null, direction: toBlender(aim), vfov: camera.fov, aspect: camera.aspect, time: currentCamera?.time ?? null },
        anchors: Object.fromEntries(anchors.map(([id, xyz]) => [id, projectAnchor(camera, xyz, canvas.width, canvas.height)])),
        period:world.period,lamps:world.lanterns?.stats,summer111:world.summer?.stats,
        sun: { direction: toBlender(world.solar.direction), shadowAzimuth: world.solar.shadowAzimuth, shadowLengthPerMeter: world.solar.shadowLengthPerMeter },
        shadow: {
          intensity: world.sun.intensity, radius: world.shadowRadius,
          split: Boolean(world.dynamicSun), updates: { ...world.shadowUpdates },
          tier: world.blockShadowTier || null,
          casters: world.shadowFilter?.stats ?? null,
          movingMap: world.dynamicSun?.shadow.mapSize.toArray() ?? null,
          culledRigs: world.skinBounds?.map(({ actor, meshes, sphere }) => ({ actor, meshes: meshes.length, radius: sphere.radius })) ?? [],
          fit: { center: toBlender(world.shadowFit.center), width: world.shadowFit.width, height: world.shadowFit.height },
          map: shadow.map && { width: shadow.map.width, height: shadow.map.height },
          meterFoot: calibration && projectAnchor(camera, calibration.base, canvas.width, canvas.height),
          expectedTipOnLevelGround: calibration && projectAnchor(camera, calibration.tip, canvas.width, canvas.height),
          meterUv: calibration && calibration.base.clone().applyMatrix4(shadow.matrix).toArray(),
        },
        buffer: { width: canvas.width, height: canvas.height, dpr },
        graphics: {mode:graphics.mode,tier:graphics.tier,initial:graphics.initial,limitedBy:graphics.ceiling,
          target:graphics.target,battery:graphics.battery,compact:!!world.profile.lightAssets,calibration:graphics.calibration,
          scale:automatic?.scale??1,changes:automatic?.changes??0,shadowTier:world.blockShadowTier},
        device, render: { ...render }, memory: { ...memory },
        rendererBackend: world.driver.id,
        [world.driver.id]: world.driver.stats,
        ground: world.ground?.stats,
        joinery: world.joinery,
        masonry: world.masonry?.stats,
        post: world.tonePass?.metrics?.() ?? null,
        optimization: { ...world.staticBatches },
        streetBatches: world.streetBatches?.stats ?? null,
        distanceDetail: world.distanceDetail?.stats ?? null,
        geometryLod: world.geometryLod?.stats ?? null,
        streetRepairs: world.streetRepairs ?? null,
        dukat: world.dukat ?? null,
        garden107: world.garden107?.stats ?? null,
        front109: world.front109 ?? null,
        shop114: world.shop114?.stats ?? null,
        street108: world.street108 ?? null,
        farSections: world.farSections?.map(({ stats }) => stats) ?? null,
        alphaMasks: [...alphaMasks.values()],
        glassProbes: world.glassProbeStats ?? null,
        diffusePages: world.diffusePageStats ?? null,
        tone: world.tonePass ? { mode: 'blender-agx', ...world.tonePass.settings }
          : { mode: 'three-agx', exposureEV: Math.log2(world.renderer.toneMappingExposure) },
        attributeAudit,
        animation: { time: world.animationTime, duration: motionDuration, live: Boolean(playback), clips: world.mixers.length,
          absoluteTracks: world.motion?.worldBindings.length ?? 0, jointTracks: world.motion?.localBindings.length ?? 0,
          skinnedMeshes: world.skinnedMeshes.length, castSheen: world.castSheen ?? [], castOptics: world.castOptics ?? [] },
        feet: navigating ? toBlender(walker.feet()) : null,
        currentStop: currentStop ?? null, walking: navigating, auto: Boolean(walker?.path),
        route: currentRoute ?? null, routeResult: walker?.pathResult ?? null,
        pointerLocked: document.pointerLockElement === canvas,
        resources: performance.getEntriesByType('resource').map(({ name, transferSize, encodedBodySize, duration }) => ({ name, transferSize, encodedBodySize, duration })),
      };
    },
    startFrameSample() {
      samples = { frames: [], peaks: { calls: 0, triangles: 0, geometries: 0, textures: 0, jsHeapBytes: 0 } };
    },
    stopFrameSample() {
      const result = samples;
      samples = null;
      return result;
    },
    routeState() { return { auto: Boolean(walker?.path), result: walker?.pathResult ?? null }; },
    summer(enabled) { repaint();return world.summer?.set(enabled); },
    captureWalkSound() { return sound?.capture(); },
    walkFrom(feet,aim,seconds) {
      if (!playback || !world.streetLife || presentation?.isFilm()) throw new Error('Нужна прогулка');
      if (!goTo({feet:fromBlender(feet), aim:fromBlender(aim)},.25)) return false;
      playback.seek(seconds);
      holdStreet=false;
      world.living=true;
      world.setAnimationTime(seconds);
      repaint();
      return true;
    },
    streetView(input) {
      // Single-frame capture used by the local motion check, including the
      // real shadows, LOD, materials and camera-dependent glances.
      if (!clean || !world.streetLife || playback) throw new Error('Нужна контрольная камера прогулки');
      const settings = cameraSettings(input);
      if(input.resetHistory)world.optics?.reset('seek');
      const savedNear = camera.near;
      if (input.near >= .02 && input.near <= .25) camera.near = input.near;
      positionCamera(camera, settings);
      if (input.roll) camera.rotateZ(input.roll);
      world.living = true;
      world.render(0,true,settings.time);
      if (input.footsteps) {
        reviewPlayer ??= createFootfallPlayer(world.streetLife,camera,cue=>reviewSteps.push(cue));
        reviewPlayer.update(settings.time);
      }
      if (savedNear !== camera.near) {
        camera.near = savedNear;
        camera.updateProjectionMatrix();
      }
      return input.pixels ? canvas : canvas.toDataURL('image/jpeg',.96);
    },
    takeStepCues() { return reviewSteps.splice(0); },
    streetAt(seconds) {
      if (!world.streetLife || presentation?.isFilm()) throw new Error('Нужна прогулка');
      holdStreet = seconds != null;
      if (holdStreet) {
        world.optics?.reset('seek');
        if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Время прогулки вне диапазона');
        playback?.seek(seconds);
        world.living = true;
        world.setAnimationTime(seconds);
      }
      repaint();
    },
    streetFrame() {
      const life = world.streetLife;
      if (!life) return null;
      return {
        time:world.animationTime, active:life.active, fitted:world.horseFitted, livery:life.horse.livery,
        actors:Object.fromEntries(Array.from(life.actors, ([id,a]) => [id,{
          position:toBlender(new Vector3().setFromMatrixPosition(a.path.matrixWorld)),
          seconds:a.clock.seconds, opacity:a.clock.opacity, moving:a.clock.moving,
          activity:a.activity.value, poseHz:a.poseHz, sampled:a.sampled,
          meshes:a.meshes.filter(mesh => mesh.visible).length,
          shadows:a.meshes.filter(mesh => mesh.visible && (world.geometryLod?.shadowMeshes.get(mesh) ?? mesh).castShadow).length,
          head:a.bones.head?.quaternion.toArray(), hem:a.hems[0]?.node.position.toArray(),
        }])),
      };
    },
    walkFrame() {
      const {navigating} = currentView();
      const { calls:total, drawCalls, triangles } = world.renderer.info.render;
      const calls=drawCalls??total;
      return { feet: navigating ? toBlender(walker.feet()) : null, calls, triangles, time: world.animationTime,
        gait:navigating ? walker.view.stats() : null, sound:sound?.stats() ?? null,
        shadow: { ...world.shadowUpdates }, dynamic: Boolean(world.dynamicSun),
        sectors: world.farSections?.map(({ stats }) => ({ ...stats })) ?? [] };
    },
    pick(x, y, layer) { return history.pick(x, y, layer); },
    historySelection() { return history.selected; },
    drawLayers() {
      const { renderer } = world;
      const map = renderer.shadowMap;
      const original = { autoUpdate: map.autoUpdate, needsUpdate: map.needsUpdate };
      const layers = new Map();
      const restore = [];
      world.model.traverseVisible((node) => {
        if (!node.isMesh) return;
        const { onBeforeRender, onAfterRender } = node;
        const { layer } = sourceRecord(node, metadata.byNode ?? {});
        let start;
        node.onBeforeRender = function (...args) {
          onBeforeRender.apply(this, args);
          const { calls, triangles } = renderer.info.render;
          start = { calls, triangles };
        };
        node.onAfterRender = function (...args) {
          onAfterRender.apply(this, args);
          const material = args[4];
          const kind = material.transparent ? 'transparent' : material.alphaTest ? 'masked' : 'opaque';
          const group = `${layer ?? 'Без слоя'}/${kind}`;
          const row = layers.get(group) ?? { calls: 0, triangles: 0 };
          row.calls += renderer.info.render.calls - start.calls;
          row.triangles += renderer.info.render.triangles - start.triangles;
          layers.set(group, row);
        };
        restore.push(() => Object.assign(node, { onBeforeRender, onAfterRender }));
      });
      map.autoUpdate = false;
      map.needsUpdate = false;
      try {
        world.render(0, false);
        return { totals: { ...renderer.info.render }, layers: Object.fromEntries(layers) };
      } finally {
        Object.assign(map, original);
        for (const reset of restore) reset();
      }
    },
    showDisplay(visible) {
      world.streetBatches?.setLayerVisible('Display', visible);
      for (const node of displays) node.visible = visible;
      world.sun.shadow.needsUpdate = true;
      world.renderer.shadowMap.needsUpdate = true;
      world.render(0, false);
    },
    measureDisplay() {
      const ids = new Map();
      let instances = 0;
      for (const node of displays) {
        const records = node.userData.instanceRecords ?? node.userData.faceRanges?.map(({ record }) => record)
          ?? [sourceRecord(node, metadata.byNode ?? {})];
        instances += records.length;
        for (const record of records) if (record.stableId) ids.set(record.stableId, record.passportId);
      }
      const shadowMap = world.renderer.shadowMap;
      const automatic = shadowMap.autoUpdate;
      const pending = shadowMap.needsUpdate;
      shadowMap.autoUpdate = false;
      shadowMap.needsUpdate = false;
      let withDisplay, withoutDisplay;
      try {
        world.render(0, false);
        withDisplay = { ...world.renderer.info.render };
        world.streetBatches?.setLayerVisible('Display', false);
        for (const node of displays) node.visible = false;
        world.render(0, false);
        withoutDisplay = { ...world.renderer.info.render };
      } finally {
        world.streetBatches?.setLayerVisible('Display', true);
        for (const node of displays) node.visible = true;
        shadowMap.autoUpdate = automatic;
        shadowMap.needsUpdate = pending;
        world.render(0, false);
      }
      return { meshes: displays.length, instances, ids: Object.fromEntries(ids), withDisplay, withoutDisplay,
        visibleCalls: withDisplay.calls - withoutDisplay.calls,
        visibleTriangles: withDisplay.triangles - withoutDisplay.triangles };
    },
    motionState(seconds = world.animationTime) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Время движения должно быть неотрицательным');
      world.setAnimationTime(seconds);
      repaint();
      return { time: seconds, nodes: world.motion?.snapshot() ?? [] };
    },
    castState() {
      const actors = new Map();
      for (const { mesh, record, casts, receives } of castMeshes) {
        if (!actors.has(record.stableId)) actors.set(record.stableId, { ...record, meshes: 0, casts: 0, receives: 0,
          excludedFromShadow: [] });
        const actor = actors.get(record.stableId);
        actor.meshes++;
        actor.casts += Number(casts);
        actor.receives += Number(receives);
        if (!casts || !receives) {
          actor.excludedFromShadow.push({ id: mesh.material?.name, casts, receives });
        }
      }
      return [...actors.values()];
    },
    castFrame(seconds, { updateShadows = true, updateStatic = false, casting = true, receiving = true } = {}) {
      boundScans = boundMs = verticesScanned = 0;
      if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Время движения должно быть неотрицательным');
      const map = world.renderer.shadowMap;
      const previousAuto = map.autoUpdate;
      const previousUpdate = map.needsUpdate;
      const start = performance.now();
      map.autoUpdate = updateShadows;
      map.needsUpdate = updateShadows;
      for (const { mesh, shadowMesh, casts, receives } of castMeshes) {
        shadowMesh.castShadow = casts && casting;
        mesh.receiveShadow = receives && receiving;
      }
      try {
        const poseStart = performance.now();
        world.setAnimationTime(seconds);
        const renderStart = performance.now();
        map.needsUpdate = updateShadows;
        if (world.dynamicSun && updateShadows) world.dynamicSun.shadow.needsUpdate = true;
        if (world.dynamicSun && updateStatic) world.sun.shadow.needsUpdate = true;
        world.render(0, false);
        const end = performance.now();
        return { ...world.renderer.info.render, boundScans, boundMs, verticesScanned, cpuMilliseconds: end - start,
          poseMilliseconds: renderStart - poseStart, renderMilliseconds: end - renderStart };
      } finally {
        map.autoUpdate = previousAuto;
        map.needsUpdate = previousUpdate;
        for (const { mesh, shadowMesh, casts, receives } of castMeshes) {
          shadowMesh.castShadow = casts;
          mesh.receiveShadow = receives;
        }
      }
    },
    timeOfDay(name) {
      if(imageControls)imageControls.choose(name);
      else changeLight(world,name);
      repaint();
      return world.period;
    },
    sunAngles(azimuth, elevation) {
      world.setSunAngles({ azimuth, elevation });
      world.render(0, false);
      return this.snapshot().shadow;
    },
    skinVisibility(withVertices = false) {
      const view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,
        camera.matrixWorldInverse), camera.coordinateSystem);
      const shadow = (world.dynamicSun ?? world.sun).shadow.getFrustum();
      return (world.skinBounds ?? []).map(({ actor, anchor, sphere, meshes }) => {
        const bounds = new Sphere().copy(sphere).applyMatrix4(anchor.matrixWorld);
        let farthestVertex = null;
        if (withVertices) {
          const vertex = new Vector3();
          farthestVertex = 0;
          for (const mesh of meshes) {
            const count = mesh.geometry.getAttribute('position').count;
            for (let index = 0; index < count; index++) {
              mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld);
              farthestVertex = Math.max(farthestVertex, vertex.distanceToSquared(bounds.center));
            }
          }
          farthestVertex = Math.sqrt(farthestVertex);
        }
        return { actor, eye: view.intersectsSphere(bounds), shadow: shadow.intersectsSphere(bounds),
          radius: bounds.radius, farthestVertex, meshes: meshes.length };
      });
    },
  };

  function sample(milliseconds) {
    // Count rendered frames in both the walking and guided modes.
    if (samples && samples.frames.length < 72000) {
      samples.frames.push(milliseconds);
      const { render, memory } = world.renderer.info;
      const peak = samples.peaks;
      peak.calls = Math.max(peak.calls, render.drawCalls??render.calls);
      peak.triangles = Math.max(peak.triangles, render.triangles);
      peak.geometries = Math.max(peak.geometries, memory.geometries);
      peak.textures = Math.max(peak.textures, memory.textures);
      peak.jsHeapBytes = Math.max(peak.jsHeapBytes, performance.memory?.usedJSHeapSize ?? 0);
    }
  }
  return {sample, get paused() { return holdStreet; }};
}
