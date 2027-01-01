import { createStreetLife } from './street-life.js';
import { selectQuality } from './quality.js';
import { loadRide } from './ride.js';
import { assembleStreet, loadPeople } from './procession.js';
import { withCastMetadata } from './cast-metadata.js';
import { ScenePlayback } from './playback.js';
import { OpticsState, readLook } from './optics-state.js';
import { readCameras } from './viewpoints.js';
import { readJSON } from './transfer.js';
import { World } from './world.js';
import { diffuseOptions, worldOptions } from './scene-options.js';

async function readGlass(key, profile, options, liveProfile, tier, qa) {
  const glassMode = options.get('glass') ?? profile.glassMode ?? (liveProfile && profile.glassProbes ? 'probe-tuned' : null);
  const experimentalGlass = glassMode === 'probe' || glassMode === 'probe-tuned';
  const useProbeGlass = experimentalGlass || (glassMode !== 'baseline' && profile.enableProbeGlass);
  const glass = glassMode === 'off' && qa ? { hide: true } : useProbeGlass && profile.glassProbes ? {
    url: profile.glassProbes, config: await readJSON(profile.glassProbes), tuned: glassMode === 'probe-tuned',
  } : null;
  if (!glass && experimentalGlass) throw new Error(`Для профиля ${key} не заданы HDR-пробы стекла`);
  const smallReflections = qa && options.has('smallProbes') ? options.get('smallProbes') === '1' : tier === 'low' || tier==='minimal' || profile.lightAssets;
  if (glass) glass.wear = qa && options.has('glassWear') ? Number(options.get('glassWear')) : profile.glassWear;
  if (smallReflections && profile.smallProbes && glass?.config?.probes) {
    for (const probe of glass.config.probes) probe.file = profile.smallProbes[probe.file] ?? probe.file;
  }
  return glass;
}

export async function loadScene({
  canvas, driver, dpr, key, graphics, options, savedLook, tools, mark, progress, onLoad, cancelled,
}) {
  const {profile, tier} = graphics;
  const qa = options.get('qa') === '1';
  if (qa && options.get('bakedSky') === '0') profile.bakedSky = false;
  if (qa && options.get('ktx2') === '0') profile.ktx2 = false;
  if (qa && options.get('streetLod')==='0') profile.streetDetail=null;
  profile.windowBatches=!!profile.lightAssets && !(qa && options.get('windowBatches')==='0');
  profile.combineCast=!!profile.lightAssets && !(qa && options.get('combineCast')==='0');
  profile.pavingInstances=!!profile.lightAssets && !(qa && options.get('pavingInstances')==='0');
  profile.stablePrograms=!!profile.lightAssets && !(qa && options.get('stablePrograms')==='0');
  profile.packedDirections=driver.id==='webgl2' && !!profile.lightAssets && !(qa && options.get('packedDirections')==='0');
  const clean = options.get('clean') === '1';
  const [streetData, castData, take, ride] = await Promise.all([
    readJSON(profile.metadata), profile.castMetadata && readJSON(profile.castMetadata), loadPeople(profile),
    loadRide(),
  ]);
  const motion = assembleStreet(take, ride);
  const metadata = castData ? withCastMetadata(streetData, castData) : streetData;
  mark('metadata');
  progress(.09, 'Загружаем дома и экипажи');
  const liveProfile = Boolean(metadata.playback || profile.playback);
  const glass = await readGlass(key, profile, options, liveProfile, tier, qa);
  const diffuse = diffuseOptions(key, profile, options);
  const requestedCamera = options.get('camera');
  const cameras = readCameras(metadata, motion, requestedCamera);
  let playback;
  const stillView = Boolean(requestedCamera && clean);
  if (motion && liveProfile && (!qa || options.get('liveMotion') === '1') && !stillView) {
    const definition = metadata.playback ?? await readJSON(profile.playback);
    playback = new ScenePlayback(definition, (motion.frameEnd - motion.frameStart) / motion.fps, { continuous:true });
  }
  const settings = worldOptions(key, profile, options, liveProfile);
  const {skinCulling, exposureEV} = settings;
  if (skinCulling && profile.skinBounds && !metadata.skinBounds) metadata.skinBounds = await readJSON(profile.skinBounds);
  const tone = !driver.Display ? 'three-agx' : (qa ? options.get('tone') : null) ?? profile.tone;
  const optics=key==='b01'&&tone==='blender-agx'?new OpticsState({
    ...readLook(options,savedLook,qa||clean?'normal':'art'),tier,
    omit:qa?options.get('omit')?.split(','):undefined,inspect:qa?options.get('inspect'):undefined,
  }):null;
  if (cancelled()) return;
  const world = new World(canvas, profile, { dpr, driver, ...settings });
  mark('renderer');
  world.optics = optics;
  world.liveTier=tier;
  let makeDisplay;
  const loadTone = async () => {
    if (tone !== 'blender-agx') return;
    const { loadAgxLut } = await import('./agx-lut.js');
    const lut=await loadAgxLut();
    makeDisplay=settings=>new driver.Display(world.renderer, lut, exposureEV, {
      optics,
      occlusion: qa && options.has('ao') ? Number(options.get('ao')) : settings.occlusion,
      haze: qa && options.has('haze') ? Number(options.get('haze')) : settings.haze,
      taps: qa && options.has('taps') ? Math.min(40, Math.max(6, Math.round(Number(options.get('taps'))) || 20)) : settings.occlusionTaps,
      samples: qa && options.has('msaa') ? Number(options.get('msaa')) : settings.samples,
      inspect: qa && options.get('aoMap') === '1',
    });
    world.tonePass=makeDisplay(profile);
    mark('color');
  };
  const season=ride&&tone==='blender-agx'?import('./summer111.js').then(async api=>({
    api,forms:await api.loadWings111(world.loader),
  })).catch(()=>null):null;
  const [,summer]=await Promise.all([world.load(metadata, onLoad, motion, glass, diffuse, mark), season, settings.parallel && loadTone()]);
  if (!settings.parallel) await loadTone();
  if (cancelled()) return;
  if (ride) {
    world.poseLod = !(qa && options.get('poseLod')==='0');
    world.streetLife = createStreetLife(world, ride);
    world.living = true;
  }
  if(qa&&world.masonry&&options.get('stoneRelief')==='0')world.masonry.flat=true;
  if (tools && world.streetWind) world.finish = tools.finishStreet(world.model);
  driver.prepare(world);
  if(summer)world.summer=summer.api.makeSummer111(world,summer.forms,options,savedLook);
  // Live changes keep the loaded actors, walk, materials and audio. Three
  // resizes its shadow targets on the next dirty shadow pass. The old HDR
  // history cannot be reused after a sample-count or projection change.
  world.applyTier=next=>{
    if(next===world.liveTier)return;
    const settings=selectQuality(graphics.source??profile,next).profile;
    const refresh=next==='minimal'||world.liveTier==='minimal'||world.blockShadowTier!==settings.blockShadowTier;
    world.liveTier=next;
    if(world.blockShadowTier && refresh && !(qa&&options.has('blockShadow'))){
      world.blockShadowTier=settings.blockShadowTier;
      world.shadowFit=null;
      world.centerLight();
    }
    if(optics && makeDisplay){
      optics.configure(next);
      optics.reset('quality');
      const old=world.tonePass;
      world.tonePass=makeDisplay(settings);
      old.dispose();
      world.tonePass.ready.catch(err=>driver.report('render',err));
    }
    world.requestDynamicShadow();
  };
  return {world, metadata, cameras, requestedCamera, playback};
}
