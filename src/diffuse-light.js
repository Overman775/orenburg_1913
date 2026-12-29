import { ShaderChunk } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { sourceRecord } from './static-meshes.js';

export function replaceDiffuseIrradiance(fragment, maps = ShaderChunk.lights_fragment_maps) {
  const include = '#include <lights_fragment_maps>';
  const lightMapAdd = 'irradiance += lightMapIrradiance;';
  const environmentAdd = 'irradiance += getIBLIrradiance( geometryNormal );';
  if (!fragment.includes(include) || !maps.includes(lightMapAdd) || !maps.includes(environmentAdd)) {
    throw new Error('Изменился контракт рассеянной освещённости Three.js');
  }
  const replacement = maps.replace(lightMapAdd, 'irradiance = lightMapIrradiance;')
    .replace(environmentAdd, '// Diffuse environment is already represented by this light map.');
  return fragment.replace(include, replacement);
}

function bakedMaterial(source, texture, scale) {
  const material = source.clone();
  material.lightMap = texture;
  material.lightMapIntensity = scale;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = replaceDiffuseIrradiance(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => 'orenburg-diffuse-irradiance-v1';
  return material;
}

export async function applyDiffusePages(root, metadata, manager, options) {
  const pages = metadata.lighting?.diffusePages ?? [];
  const ids = new Set();
  const bindings = new Map();
  const loader = new HDRLoader(manager);
  const stats = {};
  for (const page of pages) {
    if (typeof page.id !== 'string' || !page.id || ids.has(page.id) || !Array.isArray(page.nodes) || !page.nodes.length
      || ![0, 1, 2, 3].includes(page.uv) || !Number.isFinite(page.scale ?? 1) || (page.scale ?? 1) < 0
      || !options.files.includes(page.file)) throw new Error(`Некорректная карта рассеянного света ${page.id ?? ''}`);
    ids.add(page.id);
    const scale = options.scale ?? page.scale ?? 1;
    const texture = await loader.loadAsync(page.file);
    texture.channel = page.uv;
    texture.flipY = options.flipY;
    texture.needsUpdate = true;
    const record = { texture, scale, attribute: page.uv === 0 ? 'uv' : `uv${page.uv}`, materials: new Map(),
      stats: { scale, channel: page.uv, flipY: texture.flipY, width: texture.image.width, height: texture.image.height,
        bound: 0, missingUv: 0, skippedMaterials: 0, matchedNodes: [] } };
    stats[page.id] = record.stats;
    for (const id of page.nodes) {
      if (typeof id !== 'string' || !id || bindings.has(id)) throw new Error(`Конфликт карт рассеянного света для ${id}`);
      bindings.set(id, record);
    }
  }
  root.traverseVisible((node) => {
    if (!node.isMesh) return;
    const { stableId } = sourceRecord(node, metadata.byNode ?? {});
    const binding = bindings.get(stableId);
    if (!binding) return;
    const original = node.material;
    if (!original?.isMeshStandardMaterial || original.transparent) {
      binding.stats.skippedMaterials++;
      return;
    }
    if (!node.geometry.hasAttribute(binding.attribute)) {
      binding.stats.missingUv++;
      return;
    }
    if (!binding.materials.has(original)) binding.materials.set(original, bakedMaterial(original, binding.texture, binding.scale));
    node.material = binding.materials.get(original);
    binding.stats.bound++;
    if (!binding.stats.matchedNodes.includes(stableId)) binding.stats.matchedNodes.push(stableId);
  });
  return stats;
}
