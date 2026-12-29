import { InstancedMesh, Vector3 } from 'three';
import { localCoordinates } from './coordinates.js';

const CHUNK_LENGTH = 18;
const CHUNK_WIDTH = 9;
const TRIANGLES_PER_INSTANCE = 1700;

export function sourceRecord(node, byNode) {
  const record = { passportId: null, stableId: null, nodeName: node.name, grade: null, label: null, refs: null, layer: null };
  for (let current = node; current; current = current.parent) {
    record.passportId ??= current.userData.passportId ?? byNode[current.name] ?? null;
    record.stableId ??= current.userData.stableId ?? null;
    record.grade ??= current.userData.grade ?? null;
    record.label ??= current.userData.label ?? null;
    record.refs ??= current.userData.refs ?? null;
    record.layer ??= current.userData.layer ?? null;
    // Persist the same selection rule after grouping and instancing.
    if(current.userData.draft114)record.sceneryOnly=true;
  }
  return record;
}

function allowsInstancing(node) {
  if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.morphTargetInfluences
      || node.children.length || Array.isArray(node.material) || node.material.transparent
      || node.customDepthMaterial || node.customDistanceMaterial || node.userData.dynamicShadow === true
      || node.matrixWorld.determinant() <= 0) return false;
  // Large crowns benefit more from individual frustum culling than from fewer draw calls.
  const vertexCount = node.geometry.index?.count ?? node.geometry.getAttribute('position')?.count ?? 0;
  if (!vertexCount || vertexCount / 3 > TRIANGLES_PER_INSTANCE) return false;
  const matrix = node.matrixWorld;
  const x = new Vector3().setFromMatrixColumn(matrix, 0).normalize();
  const y = new Vector3().setFromMatrixColumn(matrix, 1).normalize();
  const z = new Vector3().setFromMatrixColumn(matrix, 2).normalize();
  return Math.max(Math.abs(x.dot(y)), Math.abs(x.dot(z)), Math.abs(y.dot(z))) < 1e-5;
}

export function batchStaticMeshes(root, byNode = {}, moving = new Set()) {
  const groups = new Map();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((node) => {
    if (!allowsInstancing(node)) return;
    for (let current = node; current; current = current.parent) {
      if (moving.has(current)) return;
    }
    const e = node.matrixWorld.elements;
    const { s, t } = localCoordinates(e[12], -e[14]);
    const flags = [node.castShadow, node.receiveShadow, node.renderOrder, node.layers.mask, node.frustumCulled];
    const record = sourceRecord(node, byNode);
    const key = [record.layer, node.geometry.uuid, node.material.uuid, Math.floor(s / CHUNK_LENGTH), Math.floor(t / CHUNK_WIDTH), ...flags].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(node);
  });

  const transform = root.matrixWorld.clone().invert();
  const totals = { batches: 0, instances: 0, retainedPassports: 0, alphaTestInstances: 0 };
  for (const nodes of groups.values()) {
    if (nodes.length < 2) continue;
    const first = nodes[0];
    const batch = new InstancedMesh(first.geometry, first.material, nodes.length);
    batch.name = `Static instances ${totals.batches + 1}`;
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    batch.renderOrder = first.renderOrder;
    batch.layers.mask = first.layers.mask;
    batch.frustumCulled = first.frustumCulled;
    const records = nodes.map((node) => sourceRecord(node, byNode));
    batch.userData.layer = records[0].layer;
    batch.userData.instanceRecords = records;
    batch.userData.instanceIds = records.map((record) => record.passportId);
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      batch.setMatrixAt(index, transform.clone().multiply(node.matrixWorld));
      node.removeFromParent();
    }
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingBox();
    batch.computeBoundingSphere();
    root.add(batch);
    totals.batches++;
    totals.instances += nodes.length;
    totals.retainedPassports += records.filter(({ passportId }) => passportId).length;
    if (batch.material.alphaTest > 0) totals.alphaTestInstances += nodes.length;
  }
  return totals;
}
