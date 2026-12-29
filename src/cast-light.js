const sheenFactors = [
  { roughness: 0.64, factor: 0.046 },
  { roughness: 0.519, factor: 0.031 },
];

export function castMaterials(meshes) {
  const materials = new Set();
  for (const mesh of meshes) {
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (material?.isMeshStandardMaterial && material.name.startsWith('ACT.')) materials.add(material);
    }
  }
  return [...materials];
}

export function limitV092CastSheen(materials) {
  const corrections = [];
  for (const material of materials) {
    const color = material.sheenColor;
    if (material.sheen !== 1 || color?.r !== 1 || color.g !== 1 || color.b !== 1) continue;
    const match = sheenFactors.find(({ roughness }) => Math.abs(roughness - material.sheenRoughness) < 0.001);
    if (!match) continue;
    color.setScalar(match.factor);
    corrections.push({ name: material.name, roughness: material.sheenRoughness, factor: match.factor });
  }
  return corrections;
}

export function approximateCastOptics(materials) {
  const profiles = new Map([
    ['ACT.Cornea', { alpha: 0.035, edge: 0.18 }],
    ['ACT.Spectacle', { alpha: 0.055, edge: 0.30 }],
  ]);
  const changed = [];
  for (const material of materials) {
    const profile = profiles.get(material.name);
    if (!profile || !material.isMeshPhysicalMaterial || material.transmission <= 0) continue;
    material.transmission = 0;
    material.transparent = true;
    material.depthWrite = false;
    material.forceSinglePass = true;
    material.opacity = profile.alpha;
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float eyeFacing = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
        float eyeFresnel = pow(1.0 - eyeFacing, 5.0);
        diffuseColor.a += ${(profile.edge - profile.alpha).toFixed(3)} * eyeFresnel;
        #include <opaque_fragment>
      `);
    };
    material.customProgramCacheKey = () => `${key}:actor-optics:${material.name}`;
    material.needsUpdate = true;
    changed.push(material.name);
  }
  return changed;
}

export function createCastLightAudit(materials, environment) {
  const alternateModes = {
    'sheen-off': (material) => material.sheenColor?.setScalar(0),
    'specular-off': (material) => { if (material.isMeshPhysicalMaterial) material.specularIntensity = 0; },
    'environment-off': (material) => {
      material.envMap = material.envMap ?? environment;
      material.envMapIntensity = 0;
    },
    'base-map-off': (material) => { material.map = null; },
    'normal-map-off': (material) => { material.normalMap = null; },
    'roughness-map-off': (material) => { material.roughnessMap = null; },
  };
  const source = materials.map((material) => ({
    material, sheenColor: material.sheenColor?.clone(), specularIntensity: material.specularIntensity,
    envMap: material.envMap, envMapIntensity: material.envMapIntensity, map: material.map,
    normalMap: material.normalMap, roughnessMap: material.roughnessMap,
  }));
  return (mode) => {
    if (!['baseline', 'calibrated'].includes(mode) && !Object.hasOwn(alternateModes, mode)) {
      throw new Error(`Неизвестный режим проверки материала: ${mode}`);
    }
    for (const { material, sheenColor, specularIntensity, ...properties } of source) {
      const previous = [material.envMap, material.map, material.normalMap, material.roughnessMap];
      Object.assign(material, properties);
      if (sheenColor) material.sheenColor.copy(sheenColor);
      if (material.isMeshPhysicalMaterial) material.specularIntensity = specularIntensity;
      alternateModes[mode]?.(material);
      const current = [material.envMap, material.map, material.normalMap, material.roughnessMap];
      if (current.some((texture, i) => previous[i] !== texture)) material.needsUpdate = true;
    }
    return mode === 'calibrated' ? limitV092CastSheen(materials) : [];
  };
}
