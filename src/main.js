import { installPresentation, prepareIntroSound } from './presentation.js';
import { filmFrame, positionFilmCamera } from './cinema.js';
import { createStreetLife } from './street-life.js';
import { createFootfallPlayer } from './passer-sound.js';
import { loadRide } from './ride.js';
import { assembleStreet, loadPeople } from './procession.js';
import { finishStreet } from './street-finish.js';
import { Frustum, Matrix4, Sphere, Vector3 } from 'three';
import {bounds109,access109} from './architecture109.js';
import { measureNode, probeColliders, rectangleColliders } from './colliders.js';
import { repairedBounds } from './street-repairs.js';
import { landscapeBounds } from './ground.js';
import { cameraSettings, fromBlender, positionCamera, projectAnchor, toBlender } from './coordinates.js';
import { HistoryPanel } from './history.js';
import { installPlaces } from './place-marks.js';
import { sourceRecord } from './static-meshes.js';
import { auditGeometryAttributes } from './attribute-audit.js';
import { castMaterials, createCastLightAudit } from './cast-light.js';
import { withCastMetadata } from './cast-metadata.js';
import { ScenePlayback } from './playback.js';
import { EYE_HEIGHT, Walker, WalkSurface, walkFov } from './walk.js';
import { bindWalkOptions } from './walk-input.js';
import { changeLight,readHour } from './light-periods.js';
import { installSound, prepareSounds } from './street-sound.js';
import { setupFullscreen, setupScreenWakeLock, setupWalkMenu } from './controls.js';
import { readJSON, World } from './world.js';
import { AdaptiveScale, displayScale, performancePanel, selectQuality } from './quality.js';
import { OpticsState, readLook } from './optics-state.js';
import { installImageControls } from './image-controls.js';
import { gpuNotice, startGpu } from './renderer-policy.js';

const options = new URLSearchParams(location.search);
const clean = options.get('clean') === '1';
const requestedDpr = Number(options.get('dpr'));
let dpr = requestedDpr > 0 ? Math.max(0.5, Math.min(2, requestedDpr))
  : Math.min(1.5, window.devicePixelRatio || 1);
const el = Object.fromEntries([...document.querySelectorAll('[id]')].map((element) => [element.id, element]));
const introSound = prepareIntroSound(el['intro-sound']);
const drawers = ['route', 'history', 'help'];
const START = performance.now();
const bootStages = {};
const mark = (stage) => { bootStages[stage] = Math.round(performance.now() * 10) / 10; };
let world;
let walker;
let history;
let defaultWalk;
let currentCamera;
let currentStop;
let playback;
let holdStreet = false;
let startingEpisode = false;
let currentRoute;
let dirty = true;
let navigating = false;
let samples = null;
let graphics, automatic, panel;
let sound, resetTouch;
let presentation, imageControls;
let failed=false;
let hudHidden=false;
let marks;
const placeHud=setupWalkMenu(el);
const fullscreen=setupFullscreen(el,()=>resetTouch?.());

el.viewer.classList.toggle('clean', clean);
el.retry.addEventListener('click', () => location.reload());

function drawer(name = null) {
  if(name)resetTouch?.();
  if(name||marks?.reading)marks?.reset();
  for (const id of drawers) {
    const open = id === name && el[id].hidden;
    el[id].hidden = !open;
    el[`${id}-button`].setAttribute('aria-expanded', String(open));
  }
  if(name && !el[name].hidden)el[name].scrollTop=0;
  if (!el.history.hidden) history?.draw();
}

// A temporary walk preference. Neither a new visit nor the film should
// inherit a hidden interface from the previous walk.
function setHudHidden(value,focus=false) {
  hudHidden=Boolean(value&&!clean);
  const control=el['hud-switch'];
  const label=hudHidden?'Показать интерфейс':'Скрыть интерфейс';
  el.viewer.classList.toggle('hud-off',hudHidden);
  placeHud();
  control.querySelector('span').textContent=label;
  control.setAttribute('aria-label',label);
  control.title=label+' (H)';
  if(hudHidden){
    marks?.reset();
    imageControls?.close();
    drawer();
    resetTouch?.();
  }
  syncWalkUI();
  if(focus){
    el.scene.focus({preventScroll:true});
    announce(hudHidden?'Интерфейс скрыт. Нажмите H, чтобы вернуть его.':'Интерфейс виден.');
  }
}
el['hud-switch'].addEventListener('click',()=>setHudHidden(!hudHidden,true));

for (const name of drawers) el[`${name}-button`].addEventListener('click', () => {
  drawer(name);
  if (el[name].hidden) el.scene.focus({preventScroll:true});
});
for (const close of document.querySelectorAll('[data-close]')) close.addEventListener('click', () => {
  drawer();
  el.scene.focus({preventScroll:true});
});

let sceneProgress=0, audioProgress=0, audioDetail='';
function progress(amount, detail) {
  if(failed)return;
  const bar = el['load-progress'];
  sceneProgress=Math.max(sceneProgress,amount);
  // The two tasks run concurrently. Only the final ready state reaches 100%.
  bar.value = amount===1 ? 1 : Math.min(.995, .92*sceneProgress + .08*audioProgress);
  if (sceneProgress===.99 && audioProgress<1) detail=audioDetail;
  el['load-percent'].textContent = Math.floor(bar.value*100) + '%';
  if (detail) el['loading-detail'].textContent = detail;
}

function message(title, detail, canRetry = false) {
  if(failed)return;
  marks?.reset();
  failed=true;
  el.viewer.dataset.ready='error';
  navigating=false;
  walker?.stop();
  imageControls?.close();
  if(document.pointerLockElement===el.scene)document.exitPointerLock();
  el.viewer.dataset.mode = 'error';
  el.welcome.hidden = false;
  el.scene.inert = true;
  el.cinema.hidden = el.choices.hidden = el['intro-sound'].hidden = true;
  sound?.setPaused(true);
  el['load-percent'].hidden = true;
  el['loading-title'].hidden = false;
  el['load-progress'].hidden = true;
  el['loading-title'].textContent = title;
  el['loading-detail'].textContent = detail;
  el.retry.hidden = !canRetry;
  el.loading.hidden = false;
  if(canRetry)el.retry.focus({preventScroll:true});
}

function graphicsFailure(code,error) {
  if(failed)return;
  const backend=el.viewer.dataset.renderer;
  if(error)console.warn(backend,error);
  // Once the world owns device resources, retry in a clean document once.
  if(backend==='webgpu' && !el.viewer.dataset.ready){
    failed=true;
    const url=new URL(location.href);
    url.searchParams.set('renderer','webgl2');
    location.replace(url);
    return;
  }
  el.viewer.dataset.graphicsError=code;
  const [title,detail]=gpuNotice(code,backend);
  message(title,detail,true);
}

function announce(text) {
  el.announcement.textContent = text;
}

function syncWalkUI() {
  const locked = document.pointerLockElement === el.scene;
  el.viewer.dataset.locked = String(locked);
  const auto = Boolean(walker?.path);
  el.crosshair.hidden = !locked || clean || hudHidden;
  el['navigation-hint'].hidden = !navigating;
  el['walk-button'].textContent = locked ? 'Освободить курсор' : auto ? 'Идти самостоятельно' : navigating ? 'Обзор мышью' : 'Идти';
  el['walk-button'].dataset.free = String(navigating && !auto && !locked);
  el.autowalk.textContent = auto ? 'Остановить автопрогулку' : 'Начать автопрогулку';
  el.reset.hidden = !navigating;
  el['touch-walk'].hidden = !navigating || locked;
}

function resize() {
  if (world) {
    if (graphics?.enabled && !(requestedDpr > 0)) {
      const mode = graphics.mode === 'auto' && graphics.tier !== 'high' ? graphics.tier : graphics.mode;
      dpr = displayScale(mode,el.stage.clientWidth,el.stage.clientHeight,window.devicePixelRatio,automatic?.scale);
    }
    if (navigating) world.camera.fov = walkFov(el.stage.clientWidth/Math.max(1,el.stage.clientHeight));
    world.resize(el.stage, currentCamera?.aspect,dpr);
    dirty = true;
  }
}

function viewCamera(settings) {
  marks?.reset();
  resetTouch?.();
  walker?.stop();
  if (document.pointerLockElement) document.exitPointerLock();
  currentCamera = settings;
  navigating = false;
  positionCamera(world.camera, settings);
  if (!playback) world.setAnimationTime(settings.time);
  world.frameShadows(settings);
  el.camera.value = settings.id;
  syncWalkUI();
  resize();
  announce(settings.label);
}

function enableNavigation() {
  currentCamera = null;
  navigating = true;
  el.camera.value = '';
  syncWalkUI();
  resize();
}

function goTo(placement, search) {
  marks?.reset();
  resetTouch?.();
  if (!walker?.spawn(placement.feet, placement.aim, search)) {
    announce('В этой точке нет безопасной опоры.');
    return false;
  }
  enableNavigation();
  world.optics?.reset('teleport');
  return true;
}

async function startEpisode(seconds, place) {
  if (startingEpisode) return;
  const shutter = el['episode-shutter'];
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150;
  startingEpisode = true;
  shutter.hidden = false;
  const close = shutter.animate([{ opacity: 0 }, { opacity: 1 }], { duration, fill: 'forwards' });
  try {
    await close.finished;
    if (place()) {
      playback.seek(seconds);
      world.setAnimationTime(seconds);
      dirty = true;
      await new Promise((ready) => requestAnimationFrame(() => requestAnimationFrame(ready)));
    }
    const open = shutter.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: 'forwards' });
    await open.finished;
    open.cancel();
  } finally {
    shutter.hidden = true;
    close.cancel();
    startingEpisode = false;
  }
}

function lock(event) {
  if (document.pointerLockElement === el.scene) {
    document.exitPointerLock();
    return;
  }
  if (!navigating) {
    const localView = playback && currentCamera ? {
      feet: currentCamera.position.clone().add(new Vector3(0, -EYE_HEIGHT, 0)), aim: currentCamera.aim,
    } : null;
    if (!(localView && goTo(localView, 0.9)) && !goTo(defaultWalk, 5)) return;
  }
  walker.stop();
  if (el.history.hidden) drawer();
  el.scene.focus({ preventScroll: true });
  if (event?.pointerType === 'touch' || matchMedia('(pointer:coarse)').matches) { syncWalkUI(); return; }
  const requested = el.scene.requestPointerLock?.();
  requested?.catch(() => announce('Захват курсора недоступен в этом окне. Ходьба с клавиатуры доступна.'));
  syncWalkUI();
}

function reset() {
  if (!navigating) return;
  resetTouch?.();
  walker.reset();
  drawer();
  el.scene.focus({preventScroll:true});
  dirty = true;
  syncWalkUI();
  announce('Вы вернулись в безопасную точку.');
}

function handleKeyboard(event, pressed) {
  if(failed)return;
  if(pressed && el.viewer.dataset.mode==='walk' && !clean && event.code==='KeyH'
    && !event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
    setHudHidden(!hudHidden,true);
    return;
  }
  if(pressed&&marks?.key(event))return;
  if(pressed&&imageControls?.key(event))return;
  if (el.viewer.dataset.mode !== 'walk') {
    if (pressed && !event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey) presentation?.key(event);
    return;
  }
  if (pressed && event.code === 'Escape' && !document.pointerLockElement && drawers.some(name=>!el[name].hidden)) {
    drawer();
    el.scene.focus({preventScroll:true});
    return;
  }
  if (pressed && !event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey &&
    !(event.target instanceof HTMLInputElement)) {
    if (event.code === 'KeyP' && !hudHidden) { panel?.toggle(); return; }
    if (event.code === 'KeyM') { sound?.toggle(); return; }
    if (event.code === 'KeyF') {
      fullscreen();
      return;
    }
  }
  if (!navigating || !walker || (pressed && event.repeat)) return;
  if (pressed && (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ||
      event.altKey || event.metaKey || event.ctrlKey)) return;
  if (pressed && (document.activeElement === document.body || document.activeElement === el['sound-button'] || document.activeElement === el.fullscreen) && drawers.every(name => el[name].hidden)
    && /^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(event.code)) {
    el.scene.focus({preventScroll:true});
  }
  const sceneFocused = document.activeElement === el.scene || document.pointerLockElement === el.scene;
  if (!sceneFocused && !walker.path && pressed) return;
  if (event.code === 'Escape' && pressed) {
    walker.stop();
    if (document.pointerLockElement === el.scene) document.exitPointerLock();
    syncWalkUI();
    return;
  }
  if (event.code === 'KeyR' && pressed) reset();
  if (event.code === 'KeyE' && pressed && !el.history.hidden) history.select();
  if (walker.key(event.code, pressed)) {
    event.preventDefault();
    dirty = true;
    syncWalkUI();
  }
}

function readWalk(input, defaultAim) {
  const feet = fromBlender(input.feet, 'точки стоп');
  return { feet, aim: input.target ? fromBlender(input.target, 'цели взгляда') : defaultAim };
}

function readRoutes(metadata) {
  const routes = metadata.routes ?? (metadata.route ? [{ id: 'main', title: 'Николаевская улица', points: metadata.route }] : []);
  const result = new Map();
  for (const route of routes) {
    if (!route.id || result.has(route.id) || !Array.isArray(route.points) || route.points.length < 2) {
      throw new Error(`Некорректный маршрут ${route.id ?? ''}`);
    }
    const points = route.points.map((point) => fromBlender(point, `маршрута ${route.id}`));
    result.set(route.id, { id: route.id, title: route.title ?? route.id, points, bidirectional: route.bidirectional !== false });
  }
  return result;
}

const detailLabels = {
  Lyra: 'Музыкальный магазин «Лира»', Kodak: 'Вывеска «Кодакъ»', FruitView: 'Фруктовая лавка',
  Shanin: 'Магазин Шанина', GD_South: 'Лавки Гостиного двора', GD_Books: 'Книжный магазин',
  Tea: 'Чайная лавка', Pottery: 'Фарфор и стекло', InnSide: 'Гостиница с улицы',
  Altar: 'Алтарный выступ', Mezzanine: 'Мезонин', K06_Diagonal: 'Диагональ на Гостинодворской',
  Clock: 'Часы', D24: 'Ступени у витрины', D24_Top: 'Ступени сверху', ShopGlass: 'Стекло витрины', Boardwalk: 'Мосток',
  Pharmacy: 'Аптека', Hotel: 'Гостиница', UnderCanopy: 'Под навесом', Overview: 'Общий вид',
  H05_Street: 'С улицы', H05_Entry: 'Витрина и ступени', H05_Roof: 'Кровля',
  H05_Front: 'Прямой вид', H05_Drain: 'Водосток', H05_Light: 'Контроль тени',
};

function cameraDescription(description, stopTitles, animationFps, frameStart) {
  const { id, label, frame } = description;
  const station = stopTitles.get(id.replace(/_S$/, '_N'));
  const direction = id.endsWith('_S') ? 'к Орской' : 'к Гостинодворской';
  const title = label ?? (station ? `${station} · ${direction}` : detailLabels[id] ?? id);
  const time = description.time ?? (Number.isFinite(frame) && Number.isFinite(animationFps) && animationFps > 0
    ? Math.max(0, frame - frameStart) / animationFps : 0);
  return { ...cameraSettings({ ...description, label: title, time }),
    category: station ? 'Остановки' : /^V\d+$/.test(id) ? 'Архивные виды' : 'Контрольные ракурсы' };
}

function setupNavigation(profile, metadata, cameras) {
  let collision;
  if (metadata.bounds?.length) {
    world.walkBounds=metadata.version === 'B01_v096'
      ? landscapeBounds(repairedBounds(metadata.bounds),world.ground?.plan) : metadata.bounds;
    if(world.front109)world.walkBounds=bounds109(world.walkBounds,world.ground.plan);
    collision=rectangleColliders(world.walkBounds, metadata.limits);
    if(world.front109&&collision.allowed)collision.allowed=access109(collision.allowed);
  }
  else if (profile.probe) collision = probeColliders(world.model, metadata);
  if (!collision) return [];
  const surface = new WalkSurface(collision.graph, collision.allowed);
  if (metadata.bounds?.length) collision.graph.traverse((node) => node.geometry?.dispose());
  walker = new Walker(world.camera, surface);
  const first = cameras.values().next().value;
  defaultWalk = metadata.walk ? readWalk(metadata.walk, first.aim) : {
    feet: first.position.clone().add(new Vector3(0, -EYE_HEIGHT, 0)), aim: first.aim,
  };
  if (!surface.findSafe(defaultWalk.feet, 5)) {
    announce('В пробном фрагменте не найдена безопасная точка начала прогулки.');
    walker = null;
    return [];
  }
  el['walk-button'].hidden = false;
  el['walk-button'].addEventListener('click', lock);
  el.reset.addEventListener('click', reset);
  const stops = (metadata.stops ?? []).map((stop) => ({
    id: stop.id, title: stop.title, ...readWalk(stop, defaultWalk.aim),
  }));
  for (const id of playback?.cameraStarts.keys() ?? []) {
    const camera = cameras.get(id);
    if (!camera || stops.some((stop) => stop.id === id)) continue;
    const feet = camera.position.clone().add(new Vector3(0, -EYE_HEIGHT, 0));
    if (surface.findSafe(feet, 0.9)) stops.push({ id, title: camera.label, feet, aim: camera.aim });
  }
  if (playback) {
    const episodeOrder = ({ id }) => playback.stopStarts.get(id) ?? playback.cameraStarts.get(id) ?? playback.duration;
    stops.sort((a, b) => episodeOrder(a) - episodeOrder(b));
  }
  const routes = readRoutes(metadata);
  for (const stop of stops) {
    const listItem = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = stop.title;
    button.dataset.stop = stop.id;
    listItem.append(button);
    el.stops.append(listItem);
    function visit() {
      if (!goTo(stop, 0.9)) return false;
      currentStop = stop.id;
      for (const entry of el.stops.querySelectorAll('button[data-stop]')) entry.setAttribute('aria-current', String(entry === button));
      drawer();
      el.scene.focus({ preventScroll: true });
      announce(stop.title);
      return true;
    }
    button.addEventListener('click', visit);
    const episodeTime = playback?.stopStarts.get(stop.id) ?? playback?.cameraStarts.get(stop.id);
    if (episodeTime !== undefined) {
      listItem.classList.add('has-episode');
      const episode = document.createElement('button');
      episode.type = 'button';
      episode.textContent = '↺ Эпизод';
      episode.title = 'С начала эпизода';
      episode.setAttribute('aria-label', `${stop.title}, с начала эпизода`);
      episode.dataset.episode = stop.id;
      episode.addEventListener('click', () => startEpisode(episodeTime, visit));
      listItem.append(episode);
    }
  }
  el['route-button'].hidden = !stops.length && !routes.size;
  el['route-description'].hidden = !stops.length;
  el['route-options'].hidden = !routes.size;
  for (const route of routes.values()) {
    const option = document.createElement('option');
    option.value = route.id;
    option.textContent = route.title;
    el['route-selection'].append(option);
  }
  function syncRouteDirection() {
    const chosen = routes.get(el['route-selection'].value);
    el['route-reverse-label'].hidden = !chosen?.bidirectional;
    if (!chosen?.bidirectional) el['route-reverse'].checked = false;
    el['route-episode'].hidden = playback?.routeTime(chosen?.id, el['route-reverse'].checked) === undefined;
  }
  function followRoute(chosen, reverse) {
    const points = reverse ? [...chosen.points].reverse() : chosen.points;
    if (!goTo({ feet: points[0], aim: points[1].clone().add(new Vector3(0, EYE_HEIGHT, 0)) }, 0.9)) return false;
    currentRoute = { id: chosen.id, reverse };
    currentStop = null;
    for (const entry of el.stops.querySelectorAll('button[data-stop]')) entry.removeAttribute('aria-current');
    walker.follow(points.slice(1));
    drawer();
    el.scene.focus({ preventScroll: true });
    announce(chosen.title);
    syncWalkUI();
    return true;
  }
  el['route-selection'].addEventListener('change', syncRouteDirection);
  el.pace.addEventListener('change', () => { walker.autoFast = el.pace.value === 'run'; });
  el['route-reverse'].addEventListener('change', syncRouteDirection);
  syncRouteDirection();
  el.autowalk.addEventListener('click', () => {
    if (walker.path) walker.stop('interrupted');
    else {
      const chosen = routes.get(el['route-selection'].value);
      if (!chosen) return;
      const reverse = el['route-reverse'].checked && chosen.bidirectional;
      followRoute(chosen, reverse);
    }
    syncWalkUI();
  });
  el['route-episode'].addEventListener('click', () => {
    const chosen = routes.get(el['route-selection'].value);
    if (!chosen) return;
    const reverse = el['route-reverse'].checked && chosen.bidirectional;
    const seconds = playback?.routeTime(chosen.id, reverse);
    if (seconds !== undefined) startEpisode(seconds, () => followRoute(chosen, reverse));
  });
  return stops;
}

function registerInput() {
  window.addEventListener('resize', resize);
  const header = el.viewer.querySelector('.toolbar');
  const updateDrawer = () => {
    const bottom = header.querySelector('.actions').getBoundingClientRect().bottom;
    el.viewer.style.setProperty('--drawer-top',Math.ceil(bottom+10)+'px');
  };
  new ResizeObserver(updateDrawer).observe(header);
  updateDrawer();
  window.addEventListener('keydown', (event) => handleKeyboard(event, true));
  window.addEventListener('keyup', (event) => handleKeyboard(event, false));
  window.addEventListener('blur', () => {
    walker?.stop();
    syncWalkUI();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) walker?.stop();
    syncWalkUI();
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== el.scene) walker?.stop();
    syncWalkUI();
  });
  document.addEventListener('pointerlockerror', () => announce('Не удалось захватить курсор.'));
  let dragging = false;
  el.scene.addEventListener('pointerdown', event => {
    dragging = event.pointerType === 'mouse' && event.button === 0 && navigating && el.history.hidden && !marks?.reading;
  });
  const releaseDrag = () => { dragging = false; };
  window.addEventListener('pointerup', releaseDrag);
  window.addEventListener('pointercancel', releaseDrag);
  window.addEventListener('blur', releaseDrag);
  document.addEventListener('mousemove', (event) => {
    if (navigating && (document.pointerLockElement === el.scene || (dragging && event.buttons === 1))) {
      if (walker?.path) { walker.interrupt(); syncWalkUI(); }
      walker?.look(event.movementX, event.movementY);
      dirty = true;
    }
  });
  el.scene.addEventListener('click', (event) => {
    if (marks?.reading) { marks.close(); return; }
    if (document.pointerLockElement===el.scene&&marks?.focused) {
      marks.focused.button.click();
      return;
    }
    if (!el.route.hidden || !el.help.hidden) {
      drawer();
      el.scene.focus({preventScroll:true});
      return;
    }
    if (!el.history.hidden) {
      const limits = el.scene.getBoundingClientRect();
      const locked = document.pointerLockElement === el.scene;
      const x = (event.clientX - limits.left) * 2 / limits.width - 1;
      const y = 1 - (event.clientY - limits.top) * 2 / limits.height;
      history.select(locked ? 0 : x, locked ? 0 : y);
    } else if (event.pointerType !== 'touch' && !matchMedia('(pointer:coarse)').matches && navigating && !document.pointerLockElement) lock(event);
  });
}

function metrics(metadata, readyMilliseconds) {
  const castLight = metadata.version === 'B01_v092' && options.get('castLightAudit') === '1'
    ? createCastLightAudit(castMaterials(world.skinnedMeshes), world.scene.environment)
    : null;
  const canvas = world.canvas;
  const camera = world.camera;
  const device = world.gpu.name;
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
    ...(castLight ? { castLight(mode) {
      const corrections = castLight(mode);
      world.render(0, false);
      return { corrections, time: world.animationTime };
    } } : {}),
    snapshot() {
      camera.updateMatrixWorld();
      const aim = camera.getWorldDirection(new Vector3());
      const { render, memory } = world.renderer.info;
      return {
        readyMilliseconds, meter, pavement, finish:world.finish?.materials, wind:world.windStats,
        gait: navigating && walker ? walker.view.stats() : null,
        sound: sound?.stats() ?? null,
        sinceNavigationMilliseconds: START + readyMilliseconds, bootStages,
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
        graphics: { mode:graphics.mode, tier:graphics.tier, scale:automatic?.scale ?? 1 },
        device, render: { ...render }, memory: { ...memory },
        rendererBackend: el.viewer.dataset.renderer,
        [el.viewer.dataset.renderer]: world.gpu.stats,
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
    summer(enabled) { dirty=true;return world.summer?.set(enabled); },
    captureWalkSound() { return sound?.capture(); },
    walkFrom(feet,aim,seconds) {
      if (!playback || !world.streetLife || presentation?.isFilm()) throw new Error('Нужна прогулка');
      if (!goTo({feet:fromBlender(feet), aim:fromBlender(aim)},.25)) return false;
      playback.seek(seconds);
      holdStreet=false;
      world.living=true;
      world.setAnimationTime(seconds);
      dirty=true;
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
      dirty = true;
    },
    streetFrame() {
      const life = world.streetLife;
      if (!life) return null;
      return {
        time:world.animationTime, active:life.active, fitted:world.horseFitted, livery:life.horse.livery,
        actors:Object.fromEntries(Array.from(life.actors, ([id,a]) => [id,{
          position:toBlender(new Vector3().setFromMatrixPosition(a.path.matrixWorld)),
          seconds:a.clock.seconds, opacity:a.clock.opacity, moving:a.clock.moving,
          meshes:a.meshes.filter(mesh => mesh.visible).length,
          shadows:a.meshes.filter(mesh => mesh.visible && (world.geometryLod?.shadowMeshes.get(mesh) ?? mesh).castShadow).length,
          head:a.bones.head?.quaternion.toArray(), hem:a.hems[0]?.node.position.toArray(),
        }])),
      };
    },
    walkFrame() {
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
      dirty = true;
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
      dirty=true;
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
}

function setupGraphics() {
  panel = performancePanel(el,world,options.get('perf') === '1');
  if (!graphics.enabled) return;
  const apply = el['apply-quality'];
  el.graphics.hidden = false;
  el.quality.value = graphics.mode;
  const text = {
    auto:'Разрешение подстраивается под нагрузку. Цель — 60 кадров/с.',
    high:'Полная геометрия и тени высокого разрешения.',
    balanced:'До 1920 × 1080, меньше памяти для теней и геометрии.',
    low:'До 1440 × 810, облегчённые тени и упрощение дальних объектов там, где оно доступно.',
  };
  function explain() {
    const requested = el.quality.value;
    apply.disabled = requested === graphics.mode;
    el['quality-info'].textContent = text[requested] + (apply.disabled ? '' : ' Сцена откроется заново, прогулка остановится.');
  }
  el.quality.addEventListener('change',explain);
  explain();
  const slot = 'b01:restore-graphics';
  apply.addEventListener('click',() => {
    const url = new URL(location.href);
    url.searchParams.set('quality',el.quality.value);
    url.searchParams.delete('dpr');
    if (currentCamera) url.searchParams.set('camera',currentCamera.id);
    else url.searchParams.delete('camera');
    const state = { url:url.href, time:playback?.time, created:Date.now() };
    if (navigating) {
      state.feet = toBlender(walker.feet());
      // Preserve the unshaken direction instead of baking a partial footfall into the next view.
      const { targetAngle:angle, targetPitch:pitch } = walker.view;
      const dir = new Vector3(-Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),-Math.cos(angle)*Math.cos(pitch));
      state.aim = toBlender(dir.multiplyScalar(5).add(walker.feet()).add(new Vector3(0,EYE_HEIGHT,0)));
    }
    try { sessionStorage.setItem(slot,JSON.stringify(state)); } catch { /* storage is optional */ }
    location.replace(url.href);
  });
  let state;
  try {
    state = JSON.parse(sessionStorage.getItem(slot));
    sessionStorage.removeItem(slot);
  } catch { return; }
  if (state?.url !== location.href || Date.now()-state.created>120000) return;
  if (state.feet && state.aim && walker) goTo({feet:fromBlender(state.feet),aim:fromBlender(state.aim)},.25);
  if (Number.isFinite(state.time) && playback) {
    playback.seek(Math.min(playback.continuous ? Infinity : playback.duration, Math.max(0,state.time)));
  }
  return true;
}

async function boot() {
  let gpu;
  if(options.get('renderer')!=='webgl2' && window.isSecureContext && navigator.gpu?.requestAdapter){
    progress(.025,'Проверяем WebGPU');
    let active=true, earlyError;
    const report=(code,error)=>{
      if(!active)return;
      if(!gpu)earlyError=error??new Error(code);
      else graphicsFailure(code,error);
    };
    const canvas=el.scene;
    try {
      gpu=await startGpu(async()=>{
        const {createGpu}=await import('./gpu/renderer.js');
        const result=await createGpu(canvas,report);
        if(!active)result.renderer.dispose();
        return result;
      });
      if(earlyError)throw earlyError;
    }catch(error){
      active=false;
      gpu?.renderer.dispose();
      gpu=null;
      console.warn('WebGPU → WebGL 2',error);
      // A canvas that acquired a WebGPU context cannot switch context type.
      el.scene=canvas.cloneNode(false);
      canvas.replaceWith(el.scene);
    }
  }
  const gl=!gpu;
  el.viewer.dataset.renderer=gl?'webgl2':'webgpu';
  el.backend.textContent=gl?'WebGL 2':'WebGPU';
  if(gl){
    progress(.03,'Проверяем WebGL 2');
    try{
      const {createGl}=await import('./gl/renderer.js');
      gpu=await createGl(el.scene,graphicsFailure);
    }catch(error){return graphicsFailure('unavailable',error);}
  }
  if(failed)return;
  const config = await readJSON('./project.json?rev=' + import.meta.env.VITE_PROJECT_REV);
  mark('manifest');
  const requestedProfile = options.get('profile') ?? config.defaultProfile;
  const key = requestedProfile === 'b01-compact' && config.profiles.b01?.compactCast ? 'b01' : requestedProfile;
  const sourceProfile = Object.hasOwn(config.profiles, key) ? config.profiles[key] : null;
  if (!sourceProfile) throw new Error(`Профиль «${key}» отсутствует`);
  const smallDevice=navigator.deviceMemory<=4||(navigator.hardwareConcurrency??8)<=4;
  graphics = selectQuality(sourceProfile,options.get('quality'),{smallDevice,gl});
  const profile = graphics.profile;
  const buffers=new Map();
  const soundReady=graphics.enabled && !clean && window.AudioContext
    ? prepareSounds(buffers, options.get('city')!=='0', (done,total)=>{
      audioProgress=done/total;
      audioDetail='Готовим звук · '+done+' из '+total;
      progress(sceneProgress,sceneProgress<.1 ? audioDetail : undefined);
    })
    : null;
  if(!soundReady)audioProgress=1;
  if (graphics.enabled && graphics.mode === 'auto' && !(requestedDpr>0)) automatic = new AdaptiveScale();
  if (key !== 'b01') el.subtitle.textContent = profile.title;
  progress(.04, 'Загружаем улицу');
  const qa = options.get('qa') === '1';
  const parallel = qa && options.has('parallel') ? options.get('parallel') === '1' : profile.parallelAssets;
  const [streetData, castData, take, ride] = await Promise.all([
    readJSON(profile.metadata), profile.castMetadata && readJSON(profile.castMetadata), loadPeople(profile),
    loadRide(),
  ]);
  const motion = assembleStreet(take, ride);
  const metadata = castData ? withCastMetadata(streetData, castData) : streetData;
  mark('metadata');
  progress(.09, 'Загружаем дома и экипажи');
  const liveProfile = Boolean(metadata.playback || profile.playback);
  const glassMode = options.get('glass') ?? profile.glassMode ?? (liveProfile && profile.glassProbes ? 'probe-tuned' : null);
  const experimentalGlass = glassMode === 'probe' || glassMode === 'probe-tuned';
  const useProbeGlass = experimentalGlass || (glassMode !== 'baseline' && profile.enableProbeGlass);
  const glass = glassMode === 'off' && options.get('qa') === '1' ? { hide: true } : useProbeGlass && profile.glassProbes ? {
    url: profile.glassProbes, config: await readJSON(profile.glassProbes), tuned: glassMode === 'probe-tuned',
  } : null;
  if (!glass && experimentalGlass) throw new Error(`Для профиля ${key} не заданы HDR-пробы стекла`);
  const smallReflections = qa && options.has('smallProbes') ? options.get('smallProbes') === '1' : graphics.tier === 'low';
  if (glass) glass.wear = qa && options.has('glassWear') ? Number(options.get('glassWear')) : profile.glassWear;
  if (smallReflections && profile.smallProbes && glass?.config?.probes) {
    for (const probe of glass.config.probes) probe.file = profile.smallProbes[probe.file] ?? probe.file;
  }
  const diffuseEnabled = options.get('diffuse') === '1' || (options.get('diffuse') !== '0' && profile.useDiffusePages);
  const requestedScale = options.get('diffuseScale');
  const diffuseScale = requestedScale === null ? undefined : Number(requestedScale);
  if (diffuseScale !== undefined && (!Number.isFinite(diffuseScale) || diffuseScale < 0)) throw new Error('Недопустимый масштаб атласа');
  const diffuse = diffuseEnabled ? { files: profile.diffuseFiles ?? [], scale: diffuseScale, flipY: options.get('diffuseFlip') === '1' } : null;
  if (diffuse && !diffuse.files.length) throw new Error(`Для профиля ${key} не заданы атласы рассеянного света`);
  const cameras = new Map();
  const stopTitles = new Map((metadata.stops ?? []).map(({ id, title }) => [id, title]));
  for (const description of metadata.cameras ?? []) {
    const settings = cameraDescription(description, stopTitles, motion?.fps ?? metadata.fps, motion?.frameStart ?? metadata.frameStart ?? 1);
    if (cameras.has(settings.id)) throw new Error(`Повтор ID контрольной камеры ${settings.id}`);
    cameras.set(settings.id, settings);
  }
  if (!cameras.size) throw new Error('Не заданы контрольные камеры');
  const requestedCamera = options.get('camera');
  if (requestedCamera && !cameras.has(requestedCamera)) throw new Error(`Камера «${requestedCamera}» отсутствует`);

  const stillView = Boolean(requestedCamera && clean);
  if (motion && liveProfile && (!qa || options.get('liveMotion') === '1') && !stillView) {
    const definition = metadata.playback ?? await readJSON(profile.playback);
    playback = new ScenePlayback(definition, (motion.frameEnd - motion.frameStart) / motion.fps, { continuous:true });
  }
  const exposureEV = qa && options.has('exposureEV') ? Number(options.get('exposureEV')) : undefined;
  if (exposureEV !== undefined && (!Number.isFinite(exposureEV) || Math.abs(exposureEV) > 12)) {
    throw new Error('Ожидалась экспозиция между −12 и +12 EV');
  }
  const skinCulling = qa ? options.get('skinCull') === '1' : Boolean(liveProfile && profile.skinBounds);
  const farSections = qa && options.has('farSections') ? options.get('farSections') === '1' : profile.useFarSections === true;
  if (skinCulling && profile.skinBounds && !metadata.skinBounds) metadata.skinBounds = await readJSON(profile.skinBounds);
  const tone = gl ? 'three-agx' : (qa ? options.get('tone') : null) ?? profile.tone;
  let savedLook;
  if(!qa&&!clean)try{savedLook=localStorage;}catch{ /* local preferences are optional */ }
  const optics=key==='b01'&&tone==='blender-agx'?new OpticsState({
    ...readLook(options,savedLook,qa||clean?'normal':'art'),tier:graphics.tier,
    omit:qa?options.get('omit')?.split(','):undefined,inspect:qa?options.get('inspect'):undefined,
  }):null;
  if(failed)return;
  world = new World(el.scene, profile, { dpr, gpu, shadow: qa ? options.get('shadow') : null,
    showGarden107: !(qa&&options.get('garden107')==='0'),
    showGroves107: !(qa&&options.get('groves107')==='0'),
    streetWind:(key === 'b01' || key === 'b01-static') && !(qa && options.get('finish') === '0'),
    parallel,
    probeWorkers: qa && options.has('workers') ? Number(options.get('workers')) : profile.probeWorkers,
    lightPreset: qa ? options.get('light') : profile.lightPreset ?? (liveProfile ? 'clear-day-fill' : null),
    cloudCover: qa && options.has('sky') ? Math.max(0,Math.min(1,Number(options.get('sky')))) : profile.cloudCover,
    freezeStatic: qa && options.has('freeze') ? options.get('freeze') === '1' : profile.freezeStatic,
    contactShadows: qa && options.has('contact') ? options.get('contact') === '1' : profile.contactShadows,
    filterCasters: qa && options.has('casters') ? options.get('casters') === '1' : profile.filterCasters,
    near: qa && options.has('near') ? Math.max(0.02,Math.min(0.2,Number(options.get('near'))||0.04)) : profile.near,
    streetOptions: qa && (options.has('origin') || options.has('tie')) ? {
      ...profile.streetOptions,
      depthTieBreak: options.has('tie') ? options.get('tie') === '1' : profile.streetOptions?.depthTieBreak,
      localOrigin: options.get('origin') !== '0',
      originSpan: Number(options.get('origin')) > 1 ? Number(options.get('origin')) : undefined,
      preserveLayers: options.get('keep')?.split(','),
    } : profile.streetOptions,
    anisotropy: qa && options.has('af') ? Number(options.get('af')) : profile.anisotropy,
    optimize: !qa || options.get('optimize') !== '0',
    splitShadows: farSections || (qa ? options.get('splitShadow') === '1' : liveProfile || profile.batchShadows),
    skinCulling,
    reuseSkinBounds: qa && options.has('reuseBounds') ? options.get('reuseBounds') === '1' : Boolean(profile.reuseSkinBounds),
    rawCastSheen: qa && options.get('castSheen') === 'raw', exposureEV,
    castOptics: qa ? options.get('actorOptics') : liveProfile ? 'fresnel' : null,
    distanceDetail: qa && options.get('distanceDetail') === '1',
    geometryLod: qa && options.has('geometryLod') ? options.get('geometryLod') === '1' : profile.useGeometryLod && skinCulling,
    flatGroups: qa && options.get('flatGroups') === '1',
    farSections,
    streetBatches: qa && options.has('street') ? options.get('street') === '1' : Boolean(profile.streetBatches),
    streetBudget: qa && options.has('streetMB') ? Number(options.get('streetMB')) : profile.streetBudget,
    batchShadows: qa && options.has('batchShadows') ? options.get('batchShadows') === '1' : Boolean(profile.batchShadows),
    blockShadowTier: qa && options.has('blockShadow') ? (options.get('blockShadow') === '0' ? null : options.get('blockShadow')) : profile.blockShadowTier,
    mergeChunks: options.has('chunks') ? options.get('chunks') !== '0' : liveProfile ? true : undefined });
  mark('renderer');
  world.optics=optics;
  const loadTone = async () => {
    if (tone !== 'blender-agx') return;
    const { loadAgxLut } = await import('./agx-lut.js');
    world.tonePass = new gpu.Display(world.renderer, await loadAgxLut(), exposureEV, {
      optics,
      occlusion: qa && options.has('ao') ? Number(options.get('ao')) : profile.occlusion,
      haze: qa && options.has('haze') ? Number(options.get('haze')) : profile.haze,
      taps: qa && options.has('taps') ? Math.min(40, Math.max(6, Math.round(Number(options.get('taps'))) || 20)) : profile.occlusionTaps,
      samples: qa && options.has('msaa') ? Number(options.get('msaa')) : profile.samples,
      inspect: qa && options.get('aoMap') === '1',
    });
    mark('color');
  };
  const season=ride&&tone==='blender-agx'?import('./summer111.js').then(async api=>({
    api,forms:await api.loadWings111(world.loader),
  })).catch(()=>null):null;
  const [,summer]=await Promise.all([world.load(metadata, (part) => {
    if (typeof part === 'string') progress(Math.min(.9,sceneProgress+.09),part);
    else progress(.1+.62*part, part >= 1 ? 'Готовим фасады и витрины' : 'Загружаем улицу');
  }, motion, glass, diffuse, mark), season, parallel && loadTone()]);
  if (!parallel) await loadTone();
  if(failed)return;
  if (ride) {
    world.streetLife = createStreetLife(world, ride);
    world.living = true;
  }
  if(qa&&world.masonry&&options.get('stoneRelief')==='0')world.masonry.flat=true;
  if (world.streetWind) world.finish = finishStreet(world.model);
  gpu.prepare(world);
  if(summer)world.summer=summer.api.makeSummer111(world,summer.forms,options,savedLook);
  let hourStorage;
  if(!qa&&!clean)try{hourStorage=sessionStorage;}catch{/* optional */}
  if(optics||gl)changeLight(world,readHour(options,hourStorage));
  mark('world');
  const precompile = (qa && options.has('warm') ? options.get('warm') === '1' : profile.warmMaterials)
    ? world.warmMaterials().then(()=>mark('shaders')) : null;
  const stops = setupNavigation(profile, metadata, cameras);
  history = new HistoryPanel({ map: el.map, position: el.position, title: el['building-title'], detail: el['building-detail'] }, metadata, world, stops);
  el['history-button'].hidden = false;

  const loose = document.createElement('option');
  loose.value = '';
  loose.textContent = 'Свободный взгляд';
  loose.disabled = true;
  el.camera.append(loose);
  const groups = new Map();
  const highlights = new Set(['GD_South','Tea','Pottery','Clock','Lyra','ShopGlass','FruitView',
    'Kodak','Shanin','GD_Books','Pharmacy','Hotel','UnderCanopy']);
  const publicViews = key === 'b01' && !qa && !requestedCamera && !clean && !options.has('stop');
  for (const settings of cameras.values()) {
    if (publicViews && settings.category !== 'Остановки' && !highlights.has(settings.id)) continue;
    const category = publicViews && highlights.has(settings.id) ? 'Вывески и фасады' : settings.category;
    if (!groups.has(category)) {
      const group = document.createElement('optgroup');
      group.label = category;
      el.camera.append(group);
      groups.set(category, group);
    }
    const option = document.createElement('option');
    option.value = settings.id;
    option.textContent = settings.label;
    groups.get(category).append(option);
  }
  el.camera.addEventListener('change', () => {
    viewCamera(cameras.get(el.camera.value));
    drawer();
    el.scene.focus({preventScroll:true});
  });
  el['camera-control'].hidden = false;
  el['route-button'].hidden = false;
  el.statusbar.hidden = false;
  const initialStop = playback && stops.find(({ id }) => id === options.get('stop'));
  if (initialStop && goTo(initialStop, 0.9)) {
    currentStop = initialStop.id;
    playback.seek(playback.stopStarts.get(initialStop.id) ?? playback.cameraStarts.get(initialStop.id) ?? playback.time);
  } else if (!requestedCamera && !profile.probe && walker) goTo(defaultWalk, 5);
  else {
    const initialCamera = cameras.get(requestedCamera) ?? cameras.values().next().value;
    if (playback && requestedCamera) {
      playback.seek(playback.stopStarts.get(requestedCamera) ?? playback.cameraStarts.get(requestedCamera) ?? initialCamera.time);
    }
    viewCamera(initialCamera);
  }
  if (walker) {
    resetTouch = bindWalkOptions(el,walker,syncWalkUI,()=>{ dirty=true; },()=>
      navigating && !startingEpisode && !failed && el.viewer.dataset.mode==='walk' &&
      !document.pointerLockElement && !marks?.reading && !el['large-plan'].open &&
      el['look-panel'].hidden && el['hour-panel'].hidden && drawers.every(id=>el[id].hidden));
    if (graphics.enabled) {
      el['volume-control'].hidden = false;
      sound = installSound({ el, walker, world, metadata, announce, buffers });
    }
    if(key==='b01'&&!clean)marks=installPlaces({
      guide:sound?.guide,
      el,metadata,world,walker,announce,sync:syncWalkUI,release:()=>resetTouch?.(),
      allowed:()=>navigating&&!startingEpisode&&!hudHidden&&!failed&&el.viewer.dataset.mode==='walk'
        && el['look-panel'].hidden&&el['hour-panel'].hidden&&drawers.every(id=>el[id].hidden),
    });
  }
  const restored = setupGraphics();
  if((optics||gl)&&!clean){
    imageControls=installImageControls({el,state:optics,storage:savedLook,summer:world.summer,hideDrawers(){resetTouch?.(); drawer();},
      initialHour:world.period,setHour(name){
        if(!changeLight(world,name))return;
        try{hourStorage?.setItem('b01:hour',name);}catch{/* session storage may be disabled */}
      },repaint(){dirty=true;}});
  }
  registerInput();
  progress(.95, 'Готовим первый кадр');
  if (graphics.enabled) await Promise.all([new Promise(requestAnimationFrame),precompile]);
  mark('controls');
  if(failed)return;
  // WebGPU pipelines depend on the actual render targets and visible
  // geometry. Submit both first views while the loading cover is opaque.
  // This does not advance the guide or play the prepared recordings.
  const prepareEntry=!!(precompile && !clean && key==='b01' && walker && playback && world.streetLife);
  if(prepareEntry){
    const camera=world.camera,rot=camera.quaternion.clone(),eye=camera.position.clone(),fov=camera.fov;
    // A new rig can otherwise build dozens of skin/material bindings on
    // its first visible frame. Draw all rigs once, still behind the cover.
    const culled=world.skinnedMeshes.filter(mesh=>mesh.frustumCulled);
    try{
      for(const mesh of culled)mesh.frustumCulled=false;
      const first=filmFrame(0,camera.aspect);
      positionFilmCamera(camera,first);
      optics?.reset('mode');
      world.render(0,true,first.time);
    }finally{
      for(const mesh of culled)mesh.frustumCulled=true;
      camera.position.copy(eye);
      camera.quaternion.copy(rot);
      camera.fov=fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      optics?.reset('mode');
    }
  }
  world.render(0, navigating, playback?.time);
  if(prepareEntry && !failed){
    progress(.98,'Готовим освещение');
    // Paint the real controls behind the opaque cover while the GPU is busy.
    // Keep the loading state and don't let the user focus anything underneath.
    const hud=el.viewer.querySelectorAll('.toolbar,#street-map,#walk-bar');
    for(const node of hud)node.inert=true;
    el.viewer.classList.add('preparing-walk');
    try{
      await Promise.all([
        world.renderer.backend?.device.queue.onSubmittedWorkDone(),
        new Promise(requestAnimationFrame)
      ]);
    }finally{
      el.viewer.classList.remove('preparing-walk');
      for(const node of hud)node.inert=false;
    }
    mark('entryReady');
  }
  if(failed)return;
  if(audioProgress<1)progress(.99,audioDetail);
  await soundReady;
  if(failed)return;
  progress(1,'Улица готова');
  mark('firstRender');
  el.loading.hidden = true;
  if (key === 'b01' && walker && playback && !clean) {
    setupScreenWakeLock(el);
    presentation = installPresentation({
      el, camera:world.camera, playback, sound, introSound, fullscreen, marks, repaint(){ dirty = true; },
      resetImage(reason){
        optics?.reset(reason);
        if(reason==='mode'){
          imageControls?.close();
          if(hudHidden)setHudHidden(false);
        }
      },
      stopWalk(){
        if (startingEpisode) return false;
        marks?.reset();
        if (document.pointerLockElement === el.scene) document.exitPointerLock();
        resetTouch?.();
        walker.stop();
        drawer();
        currentCamera = currentStop = currentRoute = null;
        for (const stop of el.stops.querySelectorAll('[aria-current]')) stop.removeAttribute('aria-current');
        navigating = false;
        syncWalkUI();
        resize();
        return true;
      },
      startWalk(here){
        const place = here ? {feet:here.position.clone().add(new Vector3(0,-EYE_HEIGHT,0)),aim:here.aim} : defaultWalk;
        return goTo(place,.9);
      },
    });
    if (restored || requestedCamera || initialStop || (qa && options.get('intro') !== '1') || options.get('mode') === 'walk') presentation.skip();
    else if (options.get('mode') === 'film') presentation.beginFilm();
    else presentation.home();
  } else {
    el.viewer.dataset.mode = 'walk';
    el.scene.inert = false;
    el.welcome.hidden = true;
  }
  if (options.get('qa') === '1') metrics(metadata, performance.now() - START);
  el.viewer.dataset.ready = 'true';
  if(qa&&clean&&options.get('manualFrames')==='1')return;

  let last = null;
  let lastMotion = 0;
  automatic?.reset(performance.now());
  document.addEventListener('visibilitychange', () => { last = null; automatic?.reset(performance.now()); optics?.reset('visibility'); });
  function frame(now) {
    if(failed)return;
    let drawn = false;
    const milliseconds = last === null ? 0 : Math.max(0, now - last);
    last = now;
    if (!el.welcome.hidden) {
      requestAnimationFrame(frame);
      return;
    }
    const inFilm = presentation?.isFilm();
    world.living = !!world.motion?.motion.procession || !inFilm;
    const sceneTime = playback && !document.hidden && !startingEpisode && !inFilm && !holdStreet
      ? playback.advance(Math.min(milliseconds / 1000, 0.20)) : playback?.time;
    if (inFilm && !document.hidden) {
      if (dirty || presentation.running || optics?.needsRender) {
        presentation.frame(Math.min(milliseconds / 1000,.20));
        world.render(0, true, playback.time);
        drawn = true;
        dirty = false;
      }
    } else if (navigating && !document.hidden) {
      const dt = Math.min(milliseconds / 1000, 0.075);
      const wasAuto = Boolean(walker.path);
      if (wasAuto || walker.keys.size || walker.stickX || walker.stickY || dirty) lastMotion = now;
      walker.update(dt);
      if (wasAuto && !walker.path) {
        syncWalkUI();
        announce(walker.pathResult === 'completed' ? 'Маршрут завершён.' : 'Проход прервался. Можно продолжить самостоятельно.');
      }
      const active = sceneTime !== undefined ? sceneTime !== world.animationTime : Boolean(world.motion || world.mixers.length);
      if (dirty || active || optics?.needsRender || now-lastMotion < 950 || !profile.streetBatches) {
        if (!el.history.hidden) history.draw();
        world.render(dt, true, sceneTime);
        drawn = true;
      }
      dirty = false;
    } else if (!document.hidden && (dirty || optics?.needsRender || (sceneTime !== undefined && sceneTime !== world.animationTime))) {
      world.render(0, false, sceneTime);
      drawn = true;
      if (!el.history.hidden) history.draw();
      dirty = false;
    }
    // Count rendered frames in both the walking and guided modes.
    if (samples && drawn && samples.frames.length < 72000) {
      samples.frames.push(milliseconds);
      const { render, memory } = world.renderer.info;
      const peak = samples.peaks;
      peak.calls = Math.max(peak.calls, render.drawCalls??render.calls);
      peak.triangles = Math.max(peak.triangles, render.triangles);
      peak.geometries = Math.max(peak.geometries, memory.geometries);
      peak.textures = Math.max(peak.textures, memory.textures);
      peak.jsHeapBytes = Math.max(peak.jsHeapBytes, performance.memory?.usedJSHeapSize ?? 0);
    }
    if(!document.hidden)marks?.update();
    sound?.update(now);
    panel.sample(now,drawn);
    if (drawn && automatic?.observe(now,milliseconds)) resize();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((error) => {
  if(failed)return;
  if(el.viewer.dataset.renderer==='webgpu' &&
     /WebGPU|GPUDevice|GPUPipeline|GPUTexture|WGSL/i.test(error.name+' '+error.message)){
    return graphicsFailure('render',error);
  }
  console.error(error);
  message('Не удалось открыть сцену', error.message, true);
});
