// Resolve profile defaults and QA overrides once, before loading any geometry.
// Public links may still select chunks and diffuse maps without enabling QA.
export function worldOptions(key, profile, options, liveProfile) {
  const qa = options.get('qa') === '1';
  const flag = (key, fallback) => qa && options.has(key) ? options.get(key) === '1' : fallback;
  const number = (key, fallback) => qa && options.has(key) ? Number(options.get(key)) : fallback;
  const exposureEV = number('exposureEV');
  if (exposureEV !== undefined && (!Number.isFinite(exposureEV) || Math.abs(exposureEV) > 12)) {
    throw new Error('Ожидалась экспозиция между −12 и +12 EV');
  }
  const skinCulling = qa ? options.get('skinCull') === '1' : Boolean(liveProfile && profile.skinBounds);
  const farSections = flag('farSections', profile.useFarSections === true);

  return {
    shadow: qa ? options.get('shadow') : null,
    showGarden107: !(qa&&options.get('garden107')==='0'),
    showGroves107: !(qa&&options.get('groves107')==='0'),
    streetWind:(key === 'b01' || key === 'b01-static') && !(qa && options.get('finish') === '0'),
    parallel: flag('parallel', profile.parallelAssets),
    probeWorkers: number('workers', profile.probeWorkers),
    lightPreset: qa ? options.get('light') : profile.lightPreset ?? (liveProfile ? 'clear-day-fill' : null),
    cloudCover: qa && options.has('sky') ? Math.max(0,Math.min(1,Number(options.get('sky')))) : profile.cloudCover,
    freezeStatic: flag('freeze', profile.freezeStatic),
    contactShadows: flag('contact', profile.contactShadows),
    filterCasters: flag('casters', profile.filterCasters),
    near: qa && options.has('near') ? Math.max(0.02,Math.min(0.2,Number(options.get('near'))||0.04)) : profile.near,
    streetOptions: qa && (options.has('origin') || options.has('tie')) ? {
      ...profile.streetOptions,
      depthTieBreak: options.has('tie') ? options.get('tie') === '1' : profile.streetOptions?.depthTieBreak,
      localOrigin: options.get('origin') !== '0',
      originSpan: Number(options.get('origin')) > 1 ? Number(options.get('origin')) : undefined,
      preserveLayers: options.get('keep')?.split(','),
    } : profile.streetOptions,
    anisotropy: number('af', profile.anisotropy),
    optimize: !qa || options.get('optimize') !== '0',
    splitShadows: farSections || (qa ? options.get('splitShadow') === '1' : liveProfile || profile.batchShadows),
    skinCulling,
    reuseSkinBounds: flag('reuseBounds', Boolean(profile.reuseSkinBounds)),
    rawCastSheen: qa && options.get('castSheen') === 'raw', exposureEV,
    castOptics: qa ? options.get('actorOptics') : liveProfile ? 'fresnel' : null,
    distanceDetail: flag('distanceDetail',profile.useDistanceDetail === true && skinCulling),
    geometryLod: flag('geometryLod', profile.useGeometryLod && skinCulling),
    flatGroups: qa && options.get('flatGroups') === '1',
    farSections,
    streetBatches: flag('street', Boolean(profile.streetBatches)),
    streetBudget: number('streetMB', profile.streetBudget),
    batchShadows: flag('batchShadows', Boolean(profile.batchShadows)),
    blockShadowTier: qa && options.has('blockShadow') ? (options.get('blockShadow') === '0' ? null : options.get('blockShadow')) : profile.blockShadowTier,
    mergeChunks: options.has('chunks') ? options.get('chunks') !== '0' : liveProfile ? true : undefined,
  };
}

export function diffuseOptions(key, profile, options) {
  const diffuseEnabled = options.get('diffuse') === '1' || (options.get('diffuse') !== '0' && profile.useDiffusePages);
  const requestedScale = options.get('diffuseScale');
  const diffuseScale = requestedScale === null ? undefined : Number(requestedScale);
  if (diffuseScale !== undefined && (!Number.isFinite(diffuseScale) || diffuseScale < 0)) throw new Error('Недопустимый масштаб атласа');
  const diffuse = diffuseEnabled ? { files: profile.diffuseFiles ?? [], scale: diffuseScale, flipY: options.get('diffuseFlip') === '1' } : null;
  if (diffuse && !diffuse.files.length) throw new Error(`Для профиля ${key} не заданы атласы рассеянного света`);
  return diffuse;
}
