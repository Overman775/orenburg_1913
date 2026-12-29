import { Matrix4, Sphere, Vector3 } from 'three';
import { sourceRecord } from './static-meshes.js';

export function installSkinCulling(meshes, motion, definitions = {}, reuseBounds = false) {
  const anchors = new Map(motion?.worldBindings.flatMap(({ node, track }) => {
    const actor = node.userData.actor;
    return actor ? [[actor, node], [track.node, node]] : [[track.node, node]];
  }) ?? []);
  const groups = new Map();
  for (const mesh of meshes) {
    const actor = sourceRecord(mesh, {}).stableId;
    if (!actor) continue;
    const data = definitions[actor] ?? {};
    const anchor = anchors.get(data.anchor ?? actor);
    if (!anchor) continue;
    const { center = [0, 1, 0], radius = 1.5 } = data;
    if (!Array.isArray(center) || center.length !== 3 || !center.every(Number.isFinite) || !Number.isFinite(radius) || radius <= 0) {
      throw new Error(`Некорректная сфера отсечения ${actor}`);
    }
    if (!groups.has(actor)) groups.set(actor, { actor, anchor, sphere: new Sphere(new Vector3(...center), radius), meshes: [] });
    const group = groups.get(actor);
    const worldSphere = new Sphere();
    mesh.frustumCulled = true;
    // The opaque render list requests a sort centre after frustum testing. Let it
    // reuse the same conservative actor envelope instead of CPU-skinning every
    // vertex a second time. Transparent shells retain per-part depth ordering.
    const useEnvelope = reuseBounds && ![].concat(mesh.material).some((m) => m.transparent || m.transmission > 0);
    const localSphere = useEnvelope ? new Sphere() : null;
    const inverse = useEnvelope ? new Matrix4() : null;
    mesh.intersectsFrustum = (frustum) => {
      worldSphere.copy(group.sphere).applyMatrix4(anchor.matrixWorld);
      if (localSphere) {
        // SkinnedMesh.raycast expects mesh-local bounds. Its narrow-phase
        // intersection still uses each deformed triangle of the original mesh.
        inverse.copy(mesh.matrixWorld).invert();
        mesh.boundingSphere = localSphere.copy(worldSphere).applyMatrix4(inverse);
      }
      return frustum.intersectsSphere(worldSphere);
    };
    group.meshes.push(mesh);
  }
  return [...groups.values()];
}
