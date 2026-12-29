export function auditGeometryAttributes(root) {
  const all = {};
  const surfaces = {};
  root.traverseVisible((node) => {
    if (!node.isMesh) return;
    const factor = node.isInstancedMesh ? node.count : 1;
    const { attributes } = node.geometry;
    for (const [name, attr] of Object.entries(attributes)) {
      const storage = attr.array ?? attr.data.array;
      const key = `${name}:${storage.constructor.name}:${attr.itemSize}:${Boolean(attr.normalized)}`;
      all[key] = (all[key] ?? 0) + attr.count * factor;
    }
    const material = node.material;
    if (!/\b(?:WheelDust|StreetSetts)$/.test(material?.name ?? '')) return;
    const item = surfaces[material.name] ??= {
      instances: 0, normals: 0, colorVertices: 0, missingVertexColorShader: 0,
      maxNormalDeviation: 0, colorMin: 1, colorMax: 0, channels: {},
    };
    item.instances += factor;
    for (const [name, attr] of Object.entries(attributes)) item.channels[name] = (item.channels[name] ?? 0) + attr.count * factor;
    const { color, normal } = attributes;
    if (color) {
      item.colorVertices += color.count * factor;
      if (!material.vertexColors) item.missingVertexColorShader += factor;
      for (let i = 0; i < color.count; i++) {
        item.colorMin = Math.min(item.colorMin, color.getX(i), color.getY(i), color.getZ(i));
        item.colorMax = Math.max(item.colorMax, color.getX(i), color.getY(i), color.getZ(i));
      }
    }
    if (normal) {
      item.normals += normal.count * factor;
      for (let i = 0; i < normal.count; i++) {
        const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        item.maxNormalDeviation = Math.max(item.maxNormalDeviation, Math.abs(1 - length));
      }
    }
  });
  return { all, surfaces };
}
