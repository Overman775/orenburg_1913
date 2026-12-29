import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Texture, Vector3 } from 'three';
import { buildFarSections } from '../src/far-sections.js';
import { makeSectionAtlas, supportsSectionAtlas } from '../src/section-atlas.js';
import { SECTION_SELECTION_LAYER } from '../src/split-shadows.js';
import { sourceRecord } from '../src/static-meshes.js';

function material(name) {
  const map = new Texture({ width: 2, height: 2 });
  map.flipY = false;
  return new MeshStandardMaterial({ name, map, normalMap: map, roughnessMap: map, metalnessMap: map });
}

test('Секции скрывают только цвет исходных мешей и возвращают их после приближения', () => {
  const scene = new Scene();
  const a = material('stone'), b = material('plaster');
  const geometry = new BoxGeometry();
  geometry.clearGroups();
  geometry.setAttribute('uv1', geometry.getAttribute('uv').clone());
  const pieces = [a, b, a].map((mat, index) => {
    const mesh = new Mesh(geometry, mat);
    mesh.position.set(index, 0, -70);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { stableId: `Wall-${index}`, passportId: 'B01', layer: 'Architecture', section: 'West' };
    scene.add(mesh);
    return mesh;
  });
  const camera = new PerspectiveCamera();
  const recipe = { resolution: 512, length: 24, width: 12, distance: 37, groups: [[{ name: a.name }, { name: b.name }]] };
  const sections = buildFarSections(scene, {}, new Set(), recipe, (materials) =>
    makeSectionAtlas(materials, 2, () => new Uint8Array(16).fill(255)));
  const proxy = scene.children.at(-1);
  assert.equal(sections.stats.meshes, 1);
  assert.equal(proxy.visible, false);
  assert.ok(pieces.every((node) => node.layers.isEnabled(0)));
  assert.equal(proxy.geometry.getAttribute('uv1').count, geometry.getAttribute('uv1').count * 3);
  sections.apply(camera);
  assert.ok(proxy.visible && proxy.receiveShadow && !proxy.castShadow);
  assert.equal(sections.stats.savedCalls, 2);
  assert.ok(pieces.every((node) => !node.layers.isEnabled(0) && node.castShadow));
  const ray = new Raycaster(new Vector3(1, 0, 0), new Vector3(0, 0, -1));
  ray.layers.enable(SECTION_SELECTION_LAYER);
  const [hit] = ray.intersectObject(scene, true);
  assert.equal(sourceRecord(hit.object, {}).stableId, 'Wall-1');
  assert.deepEqual(proxy.userData.faceRanges.map(({ record }) => record.stableId), ['Wall-0', 'Wall-1', 'Wall-2']);
  pieces[0].visible = false;
  sections.apply(camera);
  assert.equal(proxy.visible, false);
  pieces[0].visible = true;
  sections.apply(camera);
  assert.equal(proxy.visible, true);
  camera.position.z = -67;
  sections.apply(camera);
  assert.equal(proxy.visible, false);
  assert.ok(pieces.every((node) => node.layers.isEnabled(0)));
});

test('Текстурный массив использует родные UV и сохраняет раздельные потоки PBR', () => {
  const a = material('a'), b = material('b');
  assert.ok(supportsSectionAtlas(a));
  b.alphaTest = 0.3;
  assert.equal(supportsSectionAtlas(b), false);
  b.alphaTest = 0;
  const atlas = makeSectionAtlas([a, b], 2, () => new Uint8Array(16).fill(255));
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: [
    '#include <common>', '#include <map_fragment>', '#include <normal_fragment_maps>',
    '#include <roughnessmap_fragment>', '#include <metalnessmap_fragment>',
  ].join('\n') };
  atlas.onBeforeCompile(shader);
  assert.equal(shader.uniforms.b01SectionBase.value.image.depth, 2);
  assert.notEqual(shader.uniforms.b01SectionBase.value.colorSpace, shader.uniforms.b01SectionOrm.value.colorSpace);
  assert.match(shader.fragmentShader, /sampler2DArray b01SectionBase/);
  assert.match(shader.fragmentShader, /vec3\(vMapUv, vB01SectionLayer\)/);
  assert.match(shader.fragmentShader, /vB01SectionSurface.zw/);
  assert.match(shader.fragmentShader, /roughnessFactor = vB01SectionSurface.x/);
});
