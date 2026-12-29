import { MathUtils, Sphere, Vector3 } from 'three';
import { sourceRecord } from './static-meshes.js';

const rules = new Map([
  ['Display', { minDistance: 35, radiusPixels: 4.5 }],
  ['Props', { minDistance: 45, radiusPixels: 2.2 }],
  ['Lettering', { minDistance: 60, radiusPixels: 1.25 }],
]);
const trim = new Set(['B01.Flashing', 'B01.WoodEdge', 'B01.Shade', 'B01.Shadow']);

export function installDistanceDetail(model, byNode, moving = new Set()) {
  const children = [];
  const forward = new Vector3();
  const relative = new Vector3();
  model.updateWorldMatrix(true, true);
  model.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || !mesh.frustumCulled || !(mesh.layers.mask & 1)
      || Array.isArray(mesh.material) || mesh.material.transparent || mesh.material.alphaTest) return;
    for (let node = mesh; node; node = node.parent) if (moving.has(node) || node.userData.dynamicShadow) return;
    const { layer } = sourceRecord(mesh, byNode);
    const rule = rules.get(layer) ?? (layer === 'Architecture' && trim.has(mesh.material.name)
      ? { minDistance: 60, radiusPixels: 1.45 } : null);
    if (!rule) return;
    let sphere;
    if (mesh.isInstancedMesh) {
      if (!mesh.boundingSphere) mesh.computeBoundingSphere();
      sphere = mesh.boundingSphere;
    } else {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      sphere = mesh.geometry.boundingSphere;
    }
    if (!sphere || !Number.isFinite(sphere.radius) || sphere.radius <= 0) return;
    children.push({ mesh, sphere: new Sphere().copy(sphere).applyMatrix4(mesh.matrixWorld), rule, hidden: false });
  });
  const stats = { candidates: children.length, hidden: 0 };

  return { stats, apply(camera, height) {
    camera.getWorldDirection(forward);
    const halfSlope = Math.tan(MathUtils.degToRad(camera.getEffectiveFOV()) * 0.5);
    const edgeScale = Math.hypot(1, halfSlope, halfSlope * camera.aspect);
    const pixelsPerSlope = edgeScale * height / (2 * halfSlope);
    let hidden = 0;
    for (const entry of children) {
      const { mesh, sphere, rule } = entry;
      const distance = relative.subVectors(sphere.center, camera.position).dot(forward) - sphere.radius;
      const limit = rule.radiusPixels * (entry.hidden ? 1.15 : 1);
      const small = distance >= rule.minDistance && sphere.radius * pixelsPerSlope < limit * distance;
      if (small !== entry.hidden) {
        if (small) mesh.layers.disable(0);
        else mesh.layers.enable(0);
        entry.hidden = small;
      }
      if (small) hidden++;
    }
    stats.hidden = hidden;
  } };
}
