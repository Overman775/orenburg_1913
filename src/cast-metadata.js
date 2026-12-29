export function withCastMetadata(metadata, castMetadata) {
  const people = Object.fromEntries(Object.entries(castMetadata.elements ?? {}).filter(([id]) => id.startsWith('Cast_')));
  const localCameras = new Set((metadata.cameras ?? []).map(({ id }) => id));
  const filmCameras = (castMetadata.cameras ?? []).filter(({ id }) => /^Film_\d+$/.test(id) && !localCameras.has(id));
  return { ...metadata, elements: { ...people, ...metadata.elements },
    cameras: [...(metadata.cameras ?? []), ...filmCameras] };
}
