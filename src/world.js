import { locateWindows } from './window-field.js';
import { hours } from './light-periods.js';
import { fitHorseSkin } from './horse-skin.js';
import { prepareStreetWind } from './street-wind.js';
import { fitReveals } from './window-rebates.js';
import { repairStreet } from './street-repairs.js';
import {loadArchitecture,makeFront109} from './architecture109.js';
import { fitDukat } from './dukat106.js';
import {clearOldPlanting,loadGarden,plantGarden} from './garden107.js';
import {streetMaps108,streetTrees108,parts108,applyCloth108,displays108} from './street108.js';
import {loadShowcases114,installShowcases114} from './showcases114.js';
import {equip108,readGear108,horseLod108} from './equipage108.js';
import { installGround, loadGround } from './ground.js';
import { fitJoinery,loadFinish } from './joinery.js';
import { fitStone } from './masonry.js';
import {
  AgXToneMapping, AnimationMixer, BasicShadowMap, Box3, Color, DataTexture, DirectionalLight,
  EquirectangularReflectionMapping, FloatType, Group, HemisphereLight, LoadingManager,
  PCFShadowMap, PerspectiveCamera, RGBAFormat, Scene, Sphere, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fromLocal, solarGeometry } from './coordinates.js';
import { blockShadowFit, blockShadowResolution, streetShadowFit } from './shadows.js';
import { batchStaticMeshes, sourceRecord } from './static-meshes.js';
import { animatedSceneRoots, MotionPlayer } from './motion.js';
import { mergeStaticChunks } from './merged-meshes.js';
import { actorShadowFilter, installSplitShadows, selectStaticShadowLayer } from './split-shadows.js';
import { installSkinCulling } from './skin-culling.js';
import { approximateCastOptics, castMaterials, limitV092CastSheen } from './cast-light.js';
import { installDistanceDetail } from './distance-detail.js';
import { readAsset } from './transfer.js';

export async function readJSON(url) {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`${url} — HTTP ${response.status}`);
  return response.json();
}

function skyTexture(sun, backdrop = false, clearDay = false) {
  const width = 256;
  const height = 128;
  const image = new Float32Array(width * height * 4);
  const zenith = new Color(clearDay ? 0x75a8db : 0x7ea9cd).multiplyScalar(1.1);
  const horizon = new Color(clearDay ? 0xe4effb : 0xe2e7e7).multiplyScalar(1.1);
  const ground = backdrop ? new Color(0x14243c) : new Color(clearDay ? 0x8495ad : 0x988677).multiplyScalar(0.52);
  const sunlight = new Color(0xffe7bc);
  const direction = new Vector3();
  const base = new Color();
  for (let y = 0; y < height; y++) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    for (let x = 0; x < width; x++) {
      const az = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      direction.set(Math.cos(az) * Math.cos(elevation), Math.sin(elevation), Math.sin(az) * Math.cos(elevation));
      const above = direction.y >= 0;
      const blend = !above && backdrop ? Math.min(1, Math.abs(direction.y) * 26) : Math.abs(direction.y) ** 0.65;
      base.copy(horizon).lerp(above ? zenith : ground, blend);
      if (clearDay && backdrop && above) base.multiplyScalar(1.62);
      const glow = above ? Math.max(0, sun.dot(direction)) ** 18 : 0;
      const i = (x + y * width) * 4;
      image[i] = base.r + sunlight.r * glow * 0.8;
      image[i + 1] = base.g + sunlight.g * glow * 0.8;
      image[i + 2] = base.b + sunlight.b * glow * 0.8;
      image[i + 3] = 1;
    }
  }
  const texture = new DataTexture(image, width, height, RGBAFormat, FloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}

function configureSun(sun, { center, width, height }, size, mapHeight = size) {
  const radius = Math.max(width, height);
  const camera = sun.shadow.camera;
  camera.left = -width;
  camera.right = width;
  camera.bottom = -height;
  camera.top = height;
  camera.near = 0.2;
  camera.far = radius * 6;
  camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(size, mapHeight);
  sun.shadow.normalBias = 0.014;
  sun.shadow.bias = -0.022 / (camera.far - camera.near);
  sun.shadow.radius = 2;
  sun.target.position.copy(center);
}

function modelShape(model, bakedDirect) {
  model.traverse((node) => {
    if (!node.isMesh) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const transparent = materials.every((material) => material.transparent
      || material.transmission > 0 || material.opacity < 0.95);
    const moving = node.isSkinnedMesh || node.userData.dynamicShadow === true;
    node.castShadow = node.userData.castShadow ?? (!transparent && (!bakedDirect || moving));
    node.receiveShadow = node.userData.receiveShadow ?? !transparent;
  });
}

function invalidateSkinBounds(meshes) {
  for (const mesh of meshes ?? []) {
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
  }
}

export class World {
  constructor(canvas, profile, options) {
    this.canvas = canvas;
    this.streetWind = options.streetWind;
    this.showGarden107 = options.showGarden107!==false;
    this.showGroves107 = options.showGroves107!==false;
    this.profile = profile;
    this.lightPreset = options.lightPreset ?? profile.lightPreset;
    this.cloudCover = options.cloudCover;
    this.freezeStatic = options.freezeStatic;
    this.contactShadows = options.contactShadows;
    this.filterCasters = options.filterCasters;
    this.textureQuality = options.anisotropy || 1;
    this.optimize = options.optimize;
    this.mergeChunks = options.mergeChunks ?? profile.mergeChunks ?? false;
    this.useSplitShadows = options.splitShadows === true;
    this.useSkinCulling = options.skinCulling === true;
    this.reuseSkinBounds = options.reuseSkinBounds === true;
    this.rawCastSheen = options.rawCastSheen === true;
    this.useCastOptics = options.castOptics === 'fresnel';
    this.useDistanceDetail = options.distanceDetail === true;
    this.useGeometryLod = options.geometryLod === true;
    this.useFlatGroups = options.flatGroups === true;
    this.useFarSections = options.farSections === true;
    this.useStreetBatches = options.streetBatches === true;
    this.streetBudget = options.streetBudget;
    this.streetOptions = options.streetOptions ?? {};
    this.batchShadows = options.batchShadows === true;
    this.blockShadowTier = !profile.probe && options.blockShadowTier;
    this.exposureEV = options.exposureEV;
    this.shadowUpdates = { static: 0, dynamic: 0 };
    this.parallel = options.parallel;
    this.probeWorkers = options.probeWorkers;
    this.gpu = options.gpu;
    this.renderer = this.gpu.renderer;
    this.renderer.setPixelRatio(options.dpr);
    this.renderer.toneMapping = AgXToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = options.shadow === 'basic' ? BasicShadowMap : PCFShadowMap;
    this.scene = new Scene();
    this.scene.background = new Color(0x93a4ab);
    this.camera = new PerspectiveCamera(55, 1, options.near ?? 0.04, 650);
    this.model = new Group();
    this.scene.add(this.model);
    this.mixers = [];
    this.skinnedMeshes = [];
    this.animationTime = 0;
    this.staticBatches = { batches: 0, instances: 0, retainedPassports: 0, alphaTestInstances: 0,
      chunks: 0, mergedMeshes: 0, mergedPassports: 0 };
    this.lastShadowEye = new Vector3(Infinity, Infinity, Infinity);
    this.lastShadowDirection = new Vector3();
    const manager = new LoadingManager();
    manager.setURLModifier((uri) => {
      const url = new URL(uri, location.href);
      if (['data:', 'blob:'].includes(url.protocol) || url.origin === location.origin) return uri;
      throw new Error(`Внешний ресурс в glTF ${url.hostname}`);
    });
    this.loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
    this.manager = manager;
  }

  async load(metadata, progress, motion, glass, diffuse, mark = () => {}) {
    const lodModule = this.useGeometryLod ? await import('./geometry-lod.js') : null;
    if (lodModule && (!this.profile.geometryLod || !this.useSplitShadows || !this.useSkinCulling)) {
      throw new Error('Для геометрического LOD нужны пакет индексов, раздельные тени и отсечение ригов');
    }
    if (this.profile.ktx2) {
      const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
      this.ktx2 = new KTX2Loader(this.manager).detectSupport(this.renderer);
      this.loader.setKTX2Loader(this.ktx2);
    }
    const models = [...new Set([
      this.profile.model, ...Object.values(this.profile.sections ?? {}).map((section) => section.model), this.profile.cast,
    ].filter(Boolean))];
    if (!models.length) throw new Error('В профиле отсутствуют файлы GLB');
    const loaded = new Map();
    const loadModels = Promise.all(models.map(async (url) => {
      const onProgress = (event) => {
        if (!event.lengthComputable) return;
        loaded.set(url, event.loaded / event.total);
        progress([...loaded.values()].reduce((a, b) => a + b, 0) / models.length);
      };
      const stream = this.profile.streams?.[url];
      if (!stream) return this.loader.loadAsync(url,onProgress);
      const bytes = await readAsset(this.manager.resolveURL(url),stream,onProgress);
      return this.loader.parseAsync(bytes, url.slice(0,url.lastIndexOf('/')+1));
    })).then((models) => { mark('models'); return models; });
    const decor108=this.profile.grounds && this.showGarden107 && metadata.version==='B01_v096';
    const ride108=decor108&&this.profile.cast&&motion?.tracks.length;
    const [results, glassTextures, batchesModule,ground,finishTiles,planting,streetMaps,linen,gear,trim,architecture,showcases,teamLevels] = await Promise.all([
      loadModels,
      this.parallel && glass && !glass.hide && import('./glass-probes.js').then(async ({ loadGlassTextures }) => {
        const textures = await loadGlassTextures(this.manager, glass.url, glass.config.probes, this.probeWorkers);
        mark('reflections');
        return textures;
      }),
      this.parallel && this.useStreetBatches && import('./street-batches.js'),
      this.profile.grounds && loadGround(this.profile.grounds),
      this.profile.grounds && loadFinish(this.manager,this.blockShadowTier==='low'),
      decor108 && loadGarden(this.manager,this.blockShadowTier==='low'),
      decor108 && streetMaps108(this.manager,this.blockShadowTier==='low',!!ride108),
      decor108 && parts108(this.loader,'awnings'),
      ride108 && readGear108(),
      ride108 && parts108(this.loader,'trim'),
      decor108 && loadArchitecture(this.loader),
      decor108 && loadShowcases114(this.loader),
      ride108 && !lodModule && import('./geometry-lod.js').then(async tools=>{
        const [definitions,people] = await Promise.all([
          tools.readGeometryLod({
            manifest:'./street108/equip-lod.json',binary:'./street108/equip-lod.bin'
          },metadata.version),
          this.optimize && this.useSkinCulling && this.useSplitShadows && tools.readGeometryLod({
            manifest:'./life/people113.json?v=115',binary:'./life/people113.bin?v=115',gzip:true
          },metadata.version).catch(error=>{
            // The complete cast is in the GLB. A missing optional index
            // file should not keep a visitor on the loading screen.
            console.warn('Прохожие в полной детализации',error.message);
            return null;
          })
        ]);
        if(people)for(const [id,part] of people.get('cast'))definitions.get('cast').set(id,part);
        return {tools,definitions};
      }),
    ]);
    mark('assets');
    // Keep the source identities before render batching consumes the meshes.
    // A passport by itself must never pin a marker on a missing facade.
    this.placeNodes=new Set();
    const animatedByScene = new Map();
    const nativeNodes = new Set();
    for (const result of results) {
      modelShape(result.scene, metadata.lighting?.directBaked === true);
      this.model.add(result.scene);
      const clips = this.profile.animate === false ? [] : result.animations;
      const animated = animatedSceneRoots(result.scene, clips);
      animatedByScene.set(result.scene, animated);
      for (const node of animated) nativeNodes.add(node);
      result.scene.traverse((node) => {
        if(node.userData.stableId && metadata.byNode?.[node.userData.stableId])
          this.placeNodes.add(node.userData.stableId);
        if (!node.isSkinnedMesh) return;
        // The exported bind bounds may not enclose the posed mesh.
        node.frustumCulled = false;
        this.skinnedMeshes.push(node);
      });
      if (clips.length) {
        const mixer = new AnimationMixer(result.scene);
        for (const clip of clips) mixer.clipAction(clip).play();
        this.mixers.push(mixer);
      }
    }
    this.model.updateMatrixWorld(true);
    if (metadata.version === 'B01_v096') {
      this.streetRepairs=repairStreet(this.model);
      this.rebates=fitReveals(this.model);
      this.dukat=fitDukat(this.model);
      if(planting)clearOldPlanting(this.model,planting.meta);
    }
    if(ground){
      this.ground=installGround(results[models.indexOf(this.profile.model)].scene,ground);
      mark('ground');
      let front;
      if(planting&&streetMaps){
        this.street108={...streetTrees108(this.model,planting,streetMaps,finishTiles.dressed),...applyCloth108(this.model,linen,streetMaps)};
        if(architecture)front=makeFront109(results[models.indexOf(this.profile.model)].scene,architecture,planting);
      }
      this.joinery=fitJoinery(results[models.indexOf(this.profile.model)].scene,finishTiles);
      this.joinery.relief=Object.values(finishTiles.relief).map(t=>[t.name,t.image.width,t.image.height]);
      this.masonry=fitStone(results[models.indexOf(this.profile.model)].scene,finishTiles);
      if(planting&&streetMaps){
        this.front109=front?.finish();
        this.street108={...this.street108,
          displays:displays108(this.model,streetMaps)};
        if(showcases)this.shop114=installShowcases114(results[models.indexOf(this.profile.model)].scene,showcases);
      }
      mark('joinery');
    }
    if (this.textureQuality > 1) {
      const strength = Math.min(this.renderer.capabilities?.getMaxAnisotropy?.() ?? this.renderer.getMaxAnisotropy(), this.textureQuality);
      for(const field of Object.values(finishTiles?.relief??{}))field.anisotropy=strength;
      this.model.traverse((node) => {
        if (!node.isMesh) return;
        for (const m of [].concat(node.material)) {
          for (const texture of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.alphaMap]) {
            if (texture?.isTexture) texture.anisotropy = strength;
          }
        }
      });
    }
    if(this.optics || this.renderer.isWebGLRenderer)this.openings=locateWindows(results[models.indexOf(this.profile.model)].scene);
    if (glass?.hide) {
      this.model.traverse((node) => {
        if (node.isMesh && node.material?.name === 'B01.Glass') node.visible = false;
      });
    } else if (glass) {
      const { applyGlassProbes } = await import('./glass-probes.js');
      this.glassProbeStats = await applyGlassProbes(this.model, metadata, this.manager, glass.url, glass.config, glass.tuned, glassTextures, glass.wear);
    }
    if (diffuse) {
      const { applyDiffusePages } = await import('./diffuse-light.js');
      this.diffusePageStats = await applyDiffusePages(this.model, metadata, this.manager, diffuse);
    }
    mark('materials');
    if (this.streetWind) this.windStats = prepareStreetWind(this.model);
    progress('Сборка улицы и витрин');
    if (motion?.tracks.length) this.motion = new MotionPlayer(this.model, motion, nativeNodes);
    if (gear) {
      this.equipage108=equip108(this.skinnedMeshes,this.motion,gear,trim,streetMaps);
      this.street108.equipage=this.equipage108.stat;
    }
    if (metadata.version === 'B01_v096') this.horseFitted = fitHorseSkin(this.skinnedMeshes, this.motion);
    if (metadata.version === 'B01_v092' && !this.rawCastSheen) {
      this.castSheen = limitV092CastSheen(castMaterials(this.skinnedMeshes));
    }
    if (this.useCastOptics) this.castOptics = approximateCastOptics(castMaterials(this.skinnedMeshes));
    this.shadowMovers = new Set([...nativeNodes, ...(this.motion?.nodes ?? [])]);
    if (lodModule || teamLevels) {
      const definitions = teamLevels?.definitions??await lodModule.readGeometryLod(this.profile.geometryLod, metadata.version);
      const tools=teamLevels?.tools??lodModule;
      this.geometryLod = new tools.GeometryLod();
      for (const [i, result] of results.entries()) {
        const source = models[i] === this.profile.cast ? 'cast' : models[i] === this.profile.model ? 'street' : null;
        const entries = definitions.get(source);
        if (!entries) continue;
        result.scene.traverse((mesh) => {
          if (!mesh.isMesh) return;
          if(mesh.geometry.userData.streetShape)return;
          const association = result.parser.associations.get(mesh);
          const entry = entries.get(`${association?.meshes}/${association?.primitives ?? 0}`);
          if (!entry) return;
          const actor = mesh.isSkinnedMesh ? sourceRecord(mesh, metadata.byNode ?? {}).stableId : null;
          if(teamLevels&&actor==='Cast_Equipage'&&entry.material==='ACT.Bay'){
            // The first stream is a protected near mesh. The following two
            // are the original progressively coarser views with matching UVs.
            const level=entry.levels.shift();
            mesh.geometry.setIndex(level.index);
            entry.originalIndexCount=level.index.count;
          }
          const person = Boolean(ride108 && this.optimize && actor && actor !== 'Cast_Equipage');
          if (person && (actor !== entry.node || entry.material !== mesh.material.name)) return;
          if (!mesh.isSkinnedMesh || actor) this.geometryLod.add(mesh, gear&&actor==='Cast_Equipage'?horseLod108(entry):entry, actor, person);
        });
      }
      if (!this.geometryLod.stats.registered) throw new Error('Индексы дальних мешей не связаны с моделью');
    }
    if (this.optimize && !this.profile.probe) {
      for (const [index, result] of results.entries()) {
        const moving = animatedByScene.get(result.scene);
        for (const node of this.motion?.nodes ?? []) moving.add(node);
        for (const node of this.geometryLod?.protectedMeshes ?? []) moving.add(node);
        let street;
        if (this.useStreetBatches && !this.useFarSections && models[index] === this.profile.model) {
          const { buildStreetBatches } = batchesModule || await import('./street-batches.js');
          street = this.streetBatches = await buildStreetBatches(result.scene, metadata.byNode, {
            exclude: moving,
            batchShadows: this.batchShadows,
            ...this.streetOptions,
            maxAttributeBytes: this.streetBudget ? this.streetBudget * 1048576 : Infinity,
          });
          for (const source of street.originals) moving.add(source);
          mark('street');
        }
        const batch = batchStaticMeshes(result.scene, metadata.byNode, moving);
        for (const [key, value] of Object.entries(batch)) this.staticBatches[key] += value;
        if (this.mergeChunks) {
          const merged = mergeStaticChunks(result.scene, metadata.byNode, moving, this.useFlatGroups);
          for (const [key, value] of Object.entries(merged)) this.staticBatches[key] += value;
        }
        if (street) result.scene.add(street.group);
      }
    }
    if (this.useDistanceDetail && this.useSplitShadows) {
      this.distanceDetail = installDistanceDetail(this.model, metadata.byNode ?? {}, this.shadowMovers);
    }
    if (this.useFarSections) {
      if (!this.profile.farSections || !this.useSplitShadows) throw new Error('Для дальних секций нужен профиль и раздельные тени');
      const { buildFarSections, readFarSections } = await import('./far-sections.js');
      const recipe = await readFarSections(this.profile.farSections, metadata.version);
      this.farSections = [];
      const excluded = new Set([...this.shadowMovers, ...(this.geometryLod?.protectedMeshes ?? [])]);
      for (const [index, result] of results.entries()) {
        if (models[index] === this.profile.cast) continue;
        const sections = buildFarSections(result.scene, metadata.byNode ?? {}, excluded, recipe);
        this.farSections.push(sections);
      }
    }
    if(planting){
      this.garden107=plantGarden(planting,this.blockShadowTier==='low',this.showGroves107);
      this.model.add(this.garden107.root);
      this.garden107.update(this.camera);
    }
    mark('batched');
    progress('Расчёт освещения');
    if (this.motion || this.mixers.length) this.setAnimationTime(0);
    if (this.useSkinCulling) {
      this.skinBounds = installSkinCulling(this.skinnedMeshes, this.motion, metadata.skinBounds, this.reuseSkinBounds);
    }
    this.lodActorBounds = new Map(this.skinBounds?.map((entry) => [entry.actor, entry]));
    this.bounds = new Box3().setFromObject(this.model);
    if (this.bounds.isEmpty()) throw new Error('В GLB нет видимой геометрии');
    mark('bounds');
    this.setupLight(metadata);
    if(this.useSplitShadows)this.geometryLod?.preserveShadows();
    if (this.filterCasters && this.dynamicSun && this.skinBounds?.length) {
      this.shadowFilter = actorShadowFilter(this.skinBounds,this.geometryLod?.shadowMeshes,Math.min(-2,this.bounds.min.y));
    }
    if (this.freezeStatic) {
      // Only the immutable street export can opt in. Camera, lights, skeletons
      // and props on tracks continue to update through Three's normal path.
      this.scene.updateMatrixWorld(true);
      this.scene.matrixAutoUpdate = false;
      this.model.matrixAutoUpdate = false;
      const street = results[models.indexOf(this.profile.model)]?.scene;
      const fixed = (node) => {
        if (node.isSkinnedMesh || node.isBone || this.shadowMovers.has(node) || node.userData.dynamicShadow) return;
        node.matrixAutoUpdate = false;
        for (const child of node.children) fixed(child);
      };
      if (street) fixed(street);
      if (this.batchShadows && this.streetBatches) this.drawOnly = this.streetBatches.frozenDrawList();
    }
  }

  setupLight(metadata) {
    const lighting = metadata.lighting ?? {};
    const daylight = this.lightPreset === 'block-day';
    const clearFill = daylight || this.lightPreset === 'clear-day-fill';
    const clearDay = clearFill || this.lightPreset === 'clear-day';
    this.solar = solarGeometry(metadata.sun ?? { azimuth: 241, elevation: 39 });
    this.renderer.toneMappingExposure = this.exposureEV === undefined ? (lighting.exposure ?? 1) : 2 ** this.exposureEV;
    const indirect = lighting.indirectBaked === true;
    if (this.cloudCover > 0) {
      this.sky = this.gpu.sky(this.renderer, this.solar.direction, this.cloudCover);
      this.scene.background = null;
      this.scene.add(this.sky.mesh);
    } else this.scene.background = skyTexture(this.solar.direction, true, clearDay);
    this.scene.backgroundIntensity = lighting.sky ?? 1.22;
    this.scene.environment = skyTexture(this.solar.direction, false, clearDay);
    this.scene.environmentIntensity = lighting.environment ?? (indirect ? 0.16 : 0.30);
    const skyColor = daylight ? 0xb8ddff : clearFill ? 0x87bbff : clearDay ? 0x96caff : 0xd1e7fa;
    const groundColor = daylight ? 0xcac1b6 : clearDay ? 0x8ba2ba : 0xb6a080;
    const ambient = daylight ? 2.22 : clearFill ? 1.20 : clearDay ? 0.80 : 0.85;
    this.fillLight=new HemisphereLight(skyColor, groundColor, lighting.ambient ?? (indirect ? 0.06 : ambient));
    this.scene.add(this.fillLight);
    this.sun = new DirectionalLight(lighting.sunColor ?? 0xffefe1, lighting.sunIntensity ?? 2.2);
    this.period='day';
    this.lightProfile=hours.day;
    this.daySource={angles:metadata.sun??{azimuth:241,elevation:39},sun:this.sun.color.clone(),key:this.sun.intensity,
      zenith:this.fillLight.color.clone(),earth:this.fillLight.groundColor.clone(),fill:this.fillLight.intensity,
      env:this.scene.environmentIntensity};
    this.sun.castShadow = true;
    this.scene.add(this.sun, this.sun.target);
    if (this.useSplitShadows && this.shadowMovers.size) {
      this.dynamicSun = installSplitShadows(this.scene, this.model, this.sun, this.shadowMovers, this.renderer.isWebGPURenderer);
    } else if (this.useSplitShadows) selectStaticShadowLayer(this.model, this.sun);
    this.shadowRadius = lighting.shadowRadius ?? (this.profile.probe ? Math.max(5, this.bounds.getBoundingSphere(new Sphere()).radius * 1.35) : 40);
    this.shadowLimits = metadata.limits;
    this.shadowSize = this.profile.probe ? 2048 : 4096;
    this.renderer.shadowMap.autoUpdate = !this.dynamicSun && (this.mixers.length > 0 || Boolean(this.motion));
    const limits = metadata.limits;
    const center = this.profile.probe && limits
      ? fromLocal((limits.s0 + limits.s1) / 2, (limits.t0 + limits.t1) / 2, 2)
      : this.bounds.getCenter(new Vector3());
    this.centerLight({ center, width: this.shadowRadius, height: this.shadowRadius });
  }

  centerLight(fit) {
    if (this.blockShadowTier && this.shadowLimits) {
      if (this.shadowFit && this.shadowLightDirection?.distanceToSquared(this.solar.direction) < 1e-12) return;
      for (const light of [this.sun, this.dynamicSun].filter(Boolean)) {
        const moving = light === this.dynamicSun;
        const volume = blockShadowFit(this.solar.direction, this.shadowLimits, moving);
        const size = blockShadowResolution(this.gpu.maximumTexture, this.blockShadowTier, moving);
        configureSun(light, volume, size.width, size.height);
        const pixel = Math.max(2*volume.width / size.width, 2*volume.height / size.height);
        const depth = light.shadow.camera.far - light.shadow.camera.near;
        light.shadow.radius = moving ? 1.15 : 1.1;
        // Adapt the contact offset to the physical size of a PCF sample.
        light.shadow.normalBias = Math.max(0.014, pixel * 0.62);
        light.shadow.bias = -Math.max(0.022, pixel * 0.94) / depth;
        if (this.contactShadows) {
          light.shadow.radius = moving ? .54 : .86;
          if (moving) {
            light.shadow.normalBias = .012;
            light.shadow.bias = -.017 / depth;
          }
        }
        light.position.copy(volume.center).addScaledVector(this.solar.direction, Math.max(volume.width, volume.height) * 2.2);
        light.shadow.needsUpdate = true;
        if (!moving) this.shadowFit = volume;
      }
      this.shadowLightDirection = this.solar.direction.clone();
      this.renderer.shadowMap.needsUpdate = true;
      return;
    }
    const { center, width, height } = fit;
    if (this.shadowFit && width === this.shadowFit.width && height === this.shadowFit.height
      && center.distanceToSquared(this.shadowFit.center) < 1e-10
      && this.shadowLightDirection?.distanceToSquared(this.solar.direction) < 1e-12) return;
    for (const light of [this.sun, this.dynamicSun].filter(Boolean)) {
      configureSun(light, fit, this.shadowSize);
      light.position.copy(center).addScaledVector(this.solar.direction, Math.max(width, height) * 2.2);
      light.shadow.needsUpdate = true;
    }
    this.shadowLightDirection = this.solar.direction.clone();
    this.shadowFit = fit;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setSunAngles(angles) {
    this.solar = solarGeometry(angles);
    if (this.profile.probe) this.centerLight(this.shadowFit);
    else this.centerLight(streetShadowFit(this.camera, this.solar.direction, this.shadowLimits, this.bounds, this.shadowSize,
      this.shadowCoverage ?? 115, this.shadowRadius));
  }

  frameShadows(settings = null) {
    if (this.profile.probe) return;
    if (this.blockShadowTier && this.shadowLimits) return;
    const direction = this.camera.getWorldDirection(new Vector3()).setY(0).normalize();
    if (!settings && this.lastShadowEye.distanceToSquared(this.camera.position) < 64
      && this.lastShadowDirection.dot(direction) > 0.95) return;
    this.lastShadowEye.copy(this.camera.position);
    this.lastShadowDirection.copy(direction);
    const coverage = settings ? Math.min(290, Math.max(155, settings.position.distanceTo(settings.aim) * 2.8)) : 115;
    this.shadowCoverage = coverage;
    this.centerLight(streetShadowFit(this.camera, this.solar.direction, this.shadowLimits, this.bounds, this.shadowSize,
      coverage, this.shadowRadius));
  }

  resize(stage, aspect = null, dpr) {
    const availableWidth = stage.clientWidth;
    const availableHeight = stage.clientHeight;
    if (!availableWidth || !availableHeight) return;
    let width = availableWidth;
    let height = availableHeight;
    if (aspect) {
      width = Math.min(width, height * aspect);
      height = width / aspect;
    }
    if (dpr && this.renderer.getPixelRatio() !== dpr) this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(Math.round(width), Math.round(height), false);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.camera.aspect = aspect ?? width / height;
    this.camera.updateProjectionMatrix();
  }

  setAnimationTime(time) {
    const moved = time !== this.animationTime || (this.streetLife && this.streetLife.active !== this.living);
    this.animationTime = time;
    for (const mixer of this.mixers) mixer.setTime(time);
    if (this.streetLife) this.streetLife.sample(time, this.living);
    else this.motion?.setTime(time);
    invalidateSkinBounds(this.skinnedMeshes);
    if (moved) this.requestDynamicShadow?.();
  }

  warmMaterials() {
    return this.gpu.warm(this);
  }

  requestDynamicShadow() {
    if (!this.dynamicSun) return;
    this.dynamicSun.shadow.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  render(dt, walking, sceneTime) {
    this.renderer.updateFrame?.();
    if (sceneTime !== undefined) {
      if (sceneTime !== this.animationTime || (this.streetLife && this.streetLife.active !== this.living)) {
        this.setAnimationTime(sceneTime);
      }
    } else if (walking) {
      this.animationTime += dt;
      for (const mixer of this.mixers) mixer.update(dt);
      this.motion?.setTime(this.animationTime);
      invalidateSkinBounds(this.skinnedMeshes);
      if (dt > 0) this.requestDynamicShadow?.();
    }
    if (walking) this.frameShadows();
    if (this.shadowFilter) {
      this.camera.updateMatrixWorld();
      if (this.shadowFilter.update(this.camera,this.solar.direction)) this.requestDynamicShadow();
    }
    const shadowMap = this.renderer.shadowMap;
    if (shadowMap?.autoUpdate || shadowMap?.needsUpdate) {
      if (this.sun.shadow.autoUpdate || this.sun.shadow.needsUpdate) this.shadowUpdates.static++;
      if (this.dynamicSun?.shadow.needsUpdate) this.shadowUpdates.dynamic++;
    }
    this.distanceDetail?.apply(this.camera, this.canvas.height);
    this.garden107?.update(this.camera);
    if(this.geometryLod?.apply(this.camera, this.canvas.height, this.lodActorBounds))this.requestDynamicShadow();
    this.equipage108?.update(this.camera);
    for (const sections of this.farSections ?? []) sections.apply(this.camera);
    if (this.streetBatches) {
      this.camera.updateMatrixWorld();
      this.streetBatches.update(this.camera);
    }
    this.sky?.update(this.animationTime, this.solar.direction);
    this.summer?.update(this.camera,this.animationTime,this.period,this.solar.direction,this.living);
    this.gpu.advance?.(this.animationTime);
    try{
      this.drawOnly?.(true);
      if(this.tonePass)this.tonePass.render(this.scene,this.camera,this);
      else this.renderer.render(this.scene,this.camera);
    }catch(error){this.gpu.report('render',error);}
    finally{this.drawOnly?.(false);}
  }
}
