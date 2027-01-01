import { readSkyField } from './baked-sky.js';
import { loadArchitecture } from './architecture109.js';
import { loadGarden } from './garden107.js';
import { streetMaps108, parts108 } from './street108.js';
import { loadShowcases114 } from './showcases114.js';
import { readGear108 } from './equipage108.js';
import { loadGround } from './ground.js';
import { loadFinish } from './joinery.js';
import { readAsset } from './transfer.js';

async function loadModels({profile, loader, manager}, models, progress, mark) {
  const loaded = new Map();
  const results = await Promise.all(models.map(async url => {
    const onProgress = event => {
      if (!event.lengthComputable) return;
      loaded.set(url, event.loaded / event.total);
      progress([...loaded.values()].reduce((a, b) => a + b, 0) / models.length);
    };
    const stream = profile.streams?.[url];
    if (!stream) return loader.loadAsync(url, onProgress);
    const bytes = await readAsset(manager.resolveURL(url), stream, onProgress);
    return loader.parseAsync(bytes, url.slice(0, url.lastIndexOf('/') + 1));
  }));
  mark('models');
  return results;
}

async function loadReflections({manager, probeWorkers}, glass, mark) {
  const {loadGlassTextures} = await import('./glass-probes.js');
  const textures = await loadGlassTextures(manager, glass.url, glass.config.probes, probeWorkers);
  mark('reflections');
  return textures;
}

async function loadTeamLevels(world, version, lodModule) {
  const tools = await import('./geometry-lod.js');
  const usePeople = world.optimize && world.useSkinCulling && world.useSplitShadows;
  const [definitions, people, scenery] = await Promise.all([
    tools.readGeometryLod({
      manifest: './street108/equip-lod.json', binary: './street108/equip-lod.bin',
    }, version),
    usePeople && tools.readGeometryLod({
      manifest: './life/people113.json?v=116', binary: './life/people113.bin?v=116', gzip: true,
    }, version).catch(error => {
      // The complete cast remains available in the GLB without these indices.
      console.warn('Прохожие в полной детализации', error.message);
      return null;
    }),
    lodModule && tools.readGeometryLod(world.profile.geometryLod, version),
  ]);
  // The old street index also contains outlines for retired actors. The
  // people and horse streams must match the *current* rest mesh exactly.
  if (scenery && scenery.has('street')) definitions.set('street', scenery.get('street'));
  if (people) for (const [id, part] of people.get('cast')) definitions.get('cast').set(id, part);
  return {tools, definitions};
}

// Keep optional assets named so adding a pack cannot shift another pack's
// result. Only the model list is ordered, for matching GLB roots to URLs.
export async function loadWorldAssets(world, metadata, motion, glass, lodModule, progress, mark) {
  const {profile, manager, loader, parallel} = world;
  const models = [...new Set([
    profile.model, ...Object.values(profile.sections ?? {}).map(section => section.model), profile.cast,
  ].filter(Boolean))];
  if (!models.length) throw new Error('В профиле отсутствуют файлы GLB');

  const low = world.blockShadowTier === 'low';
  const decor = profile.grounds && world.showGarden107 && metadata.version === 'B01_v096';
  const ride108 = Boolean(decor && profile.cast && motion?.tracks.length);
  const tasks = {
    skyField: profile.bakedSky && readSkyField(manager, low).catch(()=>{
      console.warn('Не загрузилась карта рассеянного света. Используем освещение сцены.');
      return null;
    }),
    detail: profile.streetDetail && world.useStreetBatches && import('./street-detail.js').then(async module=>({
      module,bank:await module.readStreetDetail(profile.streetDetail),
    })).catch(error=>{
      console.warn('Фасады в полной детализации',error.message);
      return null;
    }),
    results: loadModels(world, models, progress, mark),
    glassTextures: parallel && glass && !glass.hide && loadReflections(world, glass, mark),
    batchesModule: parallel && world.useStreetBatches && import('./street-batches.js'),
    ground: profile.grounds && loadGround(profile.grounds),
    finishTiles: profile.grounds && loadFinish(manager, low, profile.lightAssets, world.ktx2),
    planting: decor && loadGarden(manager, low),
    streetMaps: decor && streetMaps108(manager, low, ride108),
    linen: decor && parts108(loader, 'awnings'),
    gear: ride108 && readGear108(),
    trim: ride108 && parts108(loader, 'trim'),
    architecture: decor && loadArchitecture(loader),
    showcases: decor && loadShowcases114(loader),
    teamLevels: ride108 && loadTeamLevels(world, metadata.version, lodModule),
  };
  const entries = await Promise.all(Object.entries(tasks).map(async ([key, task]) => [key, await task]));
  return {models, ride108, ...Object.fromEntries(entries)};
}
