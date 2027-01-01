import { installPresentation, prepareIntroSound } from './presentation.js';
import { filmFrame, positionFilmCamera } from './cinema.js';
import { Vector3 } from 'three';
import {bounds109,access109} from './architecture109.js';
import { probeColliders, rectangleColliders } from './colliders.js';
import { repairedBounds } from './street-repairs.js';
import { landscapeBounds } from './ground.js';
import { fromBlender, positionCamera, toBlender } from './coordinates.js';
import { HistoryPanel } from './history.js';
import { installPlaces } from './place-marks.js';
import { EYE_HEIGHT, Walker, WalkSurface, walkFov } from './walk.js';
import { bindWalkOptions } from './walk-input.js';
import { changeLight,readHour } from './light-periods.js';
import { installSound, prepareSounds } from './street-sound.js';
import { setupFullscreen, setupScreenWakeLock, setupWalkMenu } from './controls.js';
import { readJSON } from './transfer.js';
import { fillCameraMenu } from './viewpoints.js';
import { loadScene } from './scene-loader.js';
import { AdaptiveScale, displayScale, performancePanel, rasterPlan } from './quality.js';
import { calibrate, devicePlan, forgetCalibration, frameGate, rememberGraphics, storeCalibration } from './calibration.js';
import { bindQuality } from './quality-controls.js';
import { installSettings } from './settings.js';
import { installImageControls } from './image-controls.js';
import { startRenderer } from './renderer-start.js';
import { gpuNotice } from './renderer-policy.js';

const options = new URLSearchParams(location.search);
const qa = options.get('qa') === '1';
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
let startingEpisode = false;
let currentRoute;
let dirty = true;
let navigating = false;
let graphics, automatic, panel, graphicsStorage, refreshQuality;
let sound, resetTouch;
let presentation, imageControls;
let failed=false;
let hudHidden=false;
let marks;
const placeHud=setupWalkMenu(el);
const fullscreen=setupFullscreen(el,()=>resetTouch?.());
const setSettingsOpen=installSettings(el,closeDrawer);

el.viewer.classList.toggle('clean', clean);
el.retry.addEventListener('click', () => location.reload());

function drawer(name = null) {
  if(name)resetTouch?.();
  if(name==='help'){
    walker?.keys.clear();
    imageControls?.close();
    refreshQuality?.();
  }
  if(name||marks?.reading)marks?.reset();
  for (const id of drawers) {
    const open = id === name && el[id].hidden;
    if(id==='help'){ setSettingsOpen(open); continue; }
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
el['film-settings'].addEventListener('click',()=>drawer('help'));
function closeDrawer(){
  drawer();
  // Make the map and its keyboard shortcut available before the next frame.
  if(el.viewer.dataset.mode==='walk')marks?.update();
  (el.viewer.dataset.mode==='film' ? el.cinema : el.scene).focus({preventScroll:true});
}
for (const close of document.querySelectorAll('[data-close]')) close.addEventListener('click',closeDrawer);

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

function repaint() { dirty = true; }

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
      const mode = graphics.mode==='auto' && graphics.tier==='high' ? 'auto' : graphics.tier;
      const forced=qa?Number(options.get('scaleTest')):0;
      const scale=forced>=.625&&forced<=1?forced:automatic?.scale;
      const plan=rasterPlan(mode,el.stage.clientWidth,el.stage.clientHeight,window.devicePixelRatio,scale,
        world.optics?.active && world.optics?.upscale && !world.profile.lightAssets);
      dpr=plan.dpr;
      world.renderScale=plan.renderScale;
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
  if(el.help.open){
    if(pressed && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
      !(event.target instanceof HTMLSelectElement)){
      if(event.code==='KeyM')sound?.toggle();
      if(event.code==='KeyF')fullscreen();
    }
    return; // Native Escape, tabs, sliders and selects own their keyboard input.
  }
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
  if (pressed && (document.activeElement === document.body || document.activeElement === el['sound-button']) && drawers.every(name => el[name].hidden)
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

function setupGraphics() {
  panel = performancePanel(el,world,options.get('perf') === '1');
  if (!graphics.enabled) return;
  const slot = 'b01:restore-graphics';
  refreshQuality=bindQuality(el,graphics,world.driver.id==='webgpu',(mode,fps,battery,retest)=>{
    rememberGraphics(graphicsStorage,mode,fps,battery);
    const url = new URL(location.href);
    url.searchParams.set('quality',mode);
    url.searchParams.set('fps',fps);
    url.searchParams.set('battery',battery?'1':'0');
    url.searchParams.delete('dpr');
    url.searchParams.delete('benchmark');
    if(retest){
      forgetCalibration(graphics,graphicsStorage);
      url.searchParams.set('benchmark','1');
    }
    if (currentCamera) url.searchParams.set('camera',currentCamera.id);
    else url.searchParams.delete('camera');
    const state = { url:url.href, time:playback?.time, created:Date.now() };
    state.streetSound=sound?.enabled;
    if(presentation?.isFilm()){
      state.filmTime=presentation.elapsed;
      state.narration=el['film-narration'].getAttribute('aria-pressed')==='true';
    }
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
  return state;
}

function setupViews(key, {metadata, cameras, requestedCamera}) {
  const {profile} = graphics;
  const stops = setupNavigation(profile, metadata, cameras);
  history = new HistoryPanel({ map: el.map, position: el.position, title: el['building-title'], detail: el['building-detail'] }, metadata, world, stops);
  el['history-button'].hidden = false;

  const publicViews = key === 'b01' && !qa && !requestedCamera && !clean && !options.has('stop');
  fillCameraMenu(el.camera, cameras, publicViews);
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
  return initialStop;
}

function setupWalkControls(key, metadata, buffers) {
  const canInteract = () => navigating && !startingEpisode && !failed && el.viewer.dataset.mode === 'walk'
    && el['hour-panel'].hidden && drawers.every(id => el[id].hidden);
  resetTouch = bindWalkOptions(el, walker, syncWalkUI, repaint, () =>
    canInteract() && !document.pointerLockElement && !marks?.reading && !el['large-plan'].open);
  if (graphics.enabled) {
    el['volume-control'].hidden = false;
    sound = installSound({ el, walker, world, metadata, announce, buffers });
  }
  if(key==='b01'&&!clean)marks=installPlaces({
    guide:sound?.guide,
    el,metadata,world,walker,announce,sync:syncWalkUI,release:()=>resetTouch?.(),
    allowed: () => canInteract() && !hudHidden,
  });
}

// Submit both starting views while the loading cover is opaque, without
// advancing the tour or playing any audio.
function warmFilmFrame(world) {
  const camera=world.camera,rot=camera.quaternion.clone(),eye=camera.position.clone(),fov=camera.fov;
  // A new rig can otherwise build dozens of skin/material bindings on
  // its first visible frame. Draw all rigs once, still behind the cover.
  const culled=world.skinnedMeshes.filter(mesh=>mesh.frustumCulled);
  try{
    for(const mesh of culled)mesh.frustumCulled=false;
    const first=filmFrame(0,camera.aspect);
    positionFilmCamera(camera,first);
    world.optics?.reset('mode');
    // Frustum culling alone doesn't cover buttons, eyes or the carriage
    // trim. Include those pipelines in the hidden frame on full WebGPU.
    const warmCast=world.driver.id==='webgpu' && !world.profile.lightAssets;
    world.render(0,true,first.time,warmCast);
  }finally{
    for(const mesh of culled)mesh.frustumCulled=true;
    camera.position.copy(eye);
    camera.quaternion.copy(rot);
    camera.fov=fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    world.optics?.reset('mode');
  }
}

async function waitForEntry(driver) {
  progress(.98,'Готовим освещение');
  // Paint the real controls behind the opaque cover while the GPU is busy.
  // Keep the loading state and don't let the user focus anything underneath.
  const hud=el.viewer.querySelectorAll('.toolbar,#street-map,#walk-bar');
  for(const node of hud)node.inert=true;
  el.viewer.classList.add('preparing-walk');
  try{
    await Promise.all([
      driver.waitForFrame?.(),
      new Promise(requestAnimationFrame)
    ]);
  }finally{
    el.viewer.classList.remove('preparing-walk');
    for(const node of hud)node.inert=false;
  }
  mark('entryReady');
}

function openPresentation(key, skipIntro) {
  if (key === 'b01' && walker && playback && !clean) {
    setupScreenWakeLock(el);
    presentation = installPresentation({
      el, camera:world.camera, playback, sound, introSound, fullscreen, marks, repaint,
      resetImage(reason){
        world.optics?.reset(reason);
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
    if (skipIntro?.streetSound || typeof skipIntro?.narration==='boolean') {
      sound?.restore(skipIntro.streetSound,skipIntro.narration);
    }
    if (Number.isFinite(skipIntro?.filmTime)) presentation.beginFilm(skipIntro.filmTime);
    else if (skipIntro || (qa && options.get('intro') !== '1') || options.get('mode') === 'walk') presentation.skip();
    else if (options.get('mode') === 'film') presentation.beginFilm();
    else presentation.home();
  } else {
    el.viewer.dataset.mode = 'walk';
    el.scene.inert = false;
    el.welcome.hidden = true;
  }
}

function setTier(tier){
  if(graphics.tier!==tier){
    world.applyTier(tier);
    graphics.tier=tier;
    refreshQuality?.();
  }
  resize();
}

function startFrameLoop(diagnostics) {
  const {profile} = graphics;
  const {optics} = world;
  let last = null;
  let lastMotion = 0;
  const gate=frameGate(graphics.target);
  automatic?.reset(performance.now());
  document.addEventListener('visibilitychange', () => { last = null; gate.reset(); automatic?.reset(performance.now()); optics?.reset('visibility'); });
  function frame(now) {
    if(failed)return;
    if(document.hidden || !gate.accept(now)){
      requestAnimationFrame(frame);
      return;
    }
    let drawn = false;
    const milliseconds = last === null ? 0 : Math.max(0, now - last);
    last = now;
    if (!el.welcome.hidden) {
      last=null;
      automatic?.reset(now);
      requestAnimationFrame(frame);
      return;
    }
    const inFilm = presentation?.isFilm();
    world.living = !!world.motion?.motion.procession || !inFilm;
    const sceneTime = playback && !document.hidden && !startingEpisode && !inFilm && !diagnostics?.paused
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
    if (drawn) diagnostics?.sample(milliseconds);
    if(!document.hidden)marks?.update();
    sound?.update(now);
    panel.sample(now,drawn);
    if (drawn && automatic?.observe(now,milliseconds)) {
      const changed=graphics.tier!==automatic.tier;
      setTier(automatic.tier);
      if(changed)storeCalibration(graphics,graphicsStorage);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

async function boot() {
  let driver;
  try {
    driver = await startRenderer({
      canvas: el.scene,
      preferGpu: options.get('renderer') !== 'webgl2' && window.isSecureContext && navigator.gpu?.requestAdapter,
      report: graphicsFailure,
      onAttempt(id, label) {
        el.viewer.dataset.renderer = id;
        el.backend.textContent = label;
        progress(id === 'webgpu' ? .025 : .03, 'Проверяем ' + label);
      },
      replaceCanvas(canvas, error) {
        console.warn('WebGPU → WebGL 2', error);
        el.scene = canvas.cloneNode(false);
        canvas.replaceWith(el.scene);
        return el.scene;
      },
    });
  } catch (error) {
    return graphicsFailure('unavailable', error);
  }
  if (failed) return;
  const gl = driver.id === 'webgl2';
  const config = await readJSON('./project.json?rev=' + import.meta.env.VITE_PROJECT_REV);
  mark('manifest');
  const requestedProfile = options.get('profile') ?? config.defaultProfile;
  const key = requestedProfile === 'b01-compact' && config.profiles.b01?.compactCast ? 'b01' : requestedProfile;
  const sourceProfile = Object.hasOwn(config.profiles, key) ? config.profiles[key] : null;
  if (!sourceProfile) throw new Error(`Профиль «${key}» отсутствует`);
  if(!qa && !clean)try{graphicsStorage=localStorage;}catch{/* optional */}
  const mobile=matchMedia('(pointer: coarse)').matches && Math.min(innerWidth,innerHeight)<1000;
  graphics=devicePlan(sourceProfile,options,driver,{
    memory:navigator.deviceMemory, cores:navigator.hardwareConcurrency, mobile,
    width:innerWidth,height:innerHeight,dpr:window.devicePixelRatio,
    saveData:navigator.connection?.saveData,
  },graphicsStorage);
  const profile = graphics.profile;
  if(graphics.enabled && !(requestedDpr>0)){
    dpr=displayScale(graphics.mode==='auto'&&graphics.tier==='high'?'auto':graphics.tier,
      innerWidth,innerHeight,window.devicePixelRatio);
  }
  const buffers=new Map();
  const soundReady=graphics.enabled && !clean && window.AudioContext
    ? prepareSounds(buffers, options.get('city')!=='0', (done,total)=>{
      audioProgress=done/total;
      audioDetail='Готовим звук · '+done+' из '+total;
      progress(sceneProgress,sceneProgress<.1 ? audioDetail : undefined);
    })
    : null;
  if(!soundReady)audioProgress=1;
  if (key !== 'b01') el.subtitle.textContent = profile.title;
  progress(.04, 'Загружаем улицу');
  let savedLook;
  if (!qa && !clean) try { savedLook = localStorage; } catch { /* optional */ }
  const tools = qa ? await import('./diagnostics.js') : null;
  const scene = await loadScene({
    canvas: el.scene, driver, dpr, key, graphics, options, savedLook, tools, mark, progress,
    cancelled: () => failed,
    onLoad(part) {
      if (typeof part === 'string') progress(Math.min(.9, sceneProgress + .09), part);
      else progress(.1 + .62 * part, part >= 1 ? 'Готовим фасады и витрины' : 'Загружаем улицу');
    },
  });
  if (failed) return;
  world = scene.world;
  playback = scene.playback;
  const {metadata, requestedCamera} = scene;
  const {optics} = world;
  let hourStorage;
  if(!qa&&!clean)try{hourStorage=sessionStorage;}catch{/* optional */}
  if(optics||gl)changeLight(world,readHour(options,hourStorage));
  mark('world');
  const precompile = (qa && options.has('warm') ? options.get('warm') === '1' : profile.warmMaterials)
    ? world.warmMaterials().then(()=>mark('shaders')) : null;
  const initialStop = setupViews(key, scene);
  if (walker) setupWalkControls(key, metadata, buffers);
  const restored = setupGraphics();
  if((optics||gl)&&!clean){
    imageControls=installImageControls({el,state:optics,storage:savedLook,summer:world.summer,hideDrawers(){resetTouch?.(); drawer();},
      initialHour:world.period,setHour(name){
        if(!changeLight(world,name))return;
        try{hourStorage?.setItem('b01:hour',name);}catch{/* session storage may be disabled */}
      },repaint:()=>{
        if(world.renderScale<1 || (automatic?.scale<1&&optics?.active))resize();
        else repaint();
      }});
  }
  registerInput();
  progress(.95, 'Готовим первый кадр');
  if (graphics.enabled) await Promise.all([new Promise(requestAnimationFrame),precompile]);
  mark('controls');
  if(failed)return;
  const prepareEntry = precompile && !clean && key === 'b01' && walker && playback && world.streetLife;
  if (prepareEntry) warmFilmFrame(world);
  world.render(0, navigating, playback?.time);
  if(graphics.canTest && !failed){
    const result=await calibrate(world,scene.cameras,graphics,text=>progress(.97,text));
    if(result){
      graphics.calibration=result;
      setTier(result.tier);
      await world.tonePass?.ready;
      storeCalibration(graphics,graphicsStorage);
      refreshQuality?.();
    }
    if(!qa && !clean && options.has('benchmark')){
      const url=new URL(location.href);
      url.searchParams.delete('benchmark');
      window.history.replaceState(window.history.state,'',url.href);
    }
    mark('calibrated');
    world.render(0,navigating,playback?.time);
  }
  if (graphics.enabled && graphics.mode==='auto' && !(requestedDpr>0)){
    // Recovery may return to the measured quality. A capped 30 or 60 FPS
    // alone cannot prove that a still heavier preset has enough headroom.
    const limit=graphics.calibration?.tested??graphics.tier;
    automatic=new AdaptiveScale(graphics.target,graphics.tier,limit);
  }
  if (prepareEntry && !failed) await waitForEntry(driver);
  if (failed) return;
  if(audioProgress<1)progress(.99,audioDetail);
  await soundReady;
  if(failed)return;
  progress(1,'Улица готова');
  mark('firstRender');
  el.loading.hidden = true;
  openPresentation(key, restored || requestedCamera || initialStop);
  const diagnostics = tools?.installDiagnostics({
    metadata, options, world, walker, sound, playback, history, presentation, imageControls,
    graphics, automatic, bootStages, startedAt:START, readyMilliseconds:performance.now()-START,
    goTo, repaint, currentView: () => ({currentCamera, navigating, currentStop, currentRoute, dpr}),
  });
  el.viewer.dataset.ready = 'true';
  if(qa&&clean&&options.get('manualFrames')==='1')return;

  startFrameLoop(diagnostics);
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
