import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Raycaster } from 'three';
import { HistoryPanel, historySelection } from '../src/history.js';
import { findHistorySigns, historySigns, signKinds, signReference } from '../src/history-signs.js';

test('Карточка использует стабильный ID детали и сохраняет отдельные оценки чтения и лета', () => {
  const building = { id: 'B01-H04', title: 'Здание', summary: 'Краткая справка', features: [{ confidence: 'A' }] };
  const details = {
    Clock_1: { label: 'Циферблат', geometry: 'B', read: 'A', summer: 'C', claims: 'E1', sources: 'S1', views: 'V1', detail_ids: 'D1', assumption: 'Цвет условен.' },
    Clock_2: { label: 'Стрелки', geometry: 'C', read: 'C', summer: 'D' },
  };
  const buildings = new Map([[building.id, building]]);
  const first = historySelection({ passportId: building.id, stableId: 'Clock_1', nodeName: 'Batched chunk 5' }, details, buildings);
  const second = historySelection({ passportId: building.id, stableId: 'Clock_2', nodeName: 'Batched chunk 5' }, details, buildings);
  assert.deepEqual([first.element.label, first.element.read, first.element.summer], ['Циферблат', 'A', 'C']);
  assert.deepEqual([second.element.label, second.element.read, second.element.summer], ['Стрелки', 'C', 'D']);
  assert.equal(first.building, building);
  assert.equal(historySelection({ passportId: building.id, stableId: 'no-evidence' }, details, buildings).element, null);
});

test('Вывески прикрепляются к точной детали и к паспорту здания после инстансинга или слияния', () => {
  const root = new Group();
  const facade = new Group();
  facade.name = 'Facade';
  const sign = new Group();
  sign.userData.stableId = 'sign_native';
  facade.add(sign);
  const merged = new Group();
  merged.userData.faceRanges = [{ record: { stableId: 'sign_merged', passportId: 'B01-H04' } }];
  const batch = new Group();
  batch.userData.instanceRecords = [
    { stableId: 'sign_instance', passportId: 'B01-H04' },
    { stableId: 'sign_other', passportId: 'B01-H05' },
  ];
  root.add(facade, merged, batch);
  const photo = { id: 'D46', kind: 'photo', text: 'Чай, кофе', source: 'V523 · S0497 · D47', comment: 'Читается на фасаде.' };
  const period = { id: 'D47', kind: 'period', text: 'Аптека', source: 'V551', comment: 'Снимок более позднего года.' };
  const art = { id: 'A101', kind: 'art', text: 'Парфюмерія' };
  const { byElement, byBuilding } = historySigns({
    sign_native: { label: 'Левый край', signs: [photo] },
    sign_merged: { label: 'Аптечная вывеска', signs: [period, null, { ...art, kind: 'bad' }] },
    sign_instance: { label: 'Правый край', signs: [photo] },
    sign_other: { label: 'Другая лавка', signs: [art] },
    legacy_facade_sign: { signs: [{ ...art, id: 'A102', text: 'Табакъ' }] },
  }, root, { Facade: 'B01-H04', legacy_facade_sign: 'B01-H05' });

  assert.deepEqual([...byBuilding.keys()].sort(), ['B01-H04', 'B01-H05']);
  const h04 = byBuilding.get('B01-H04');
  assert.deepEqual(h04.map(({ id, kind }) => [id, signKinds[kind]]), [
    ['D47', 'Из соседних лет'], ['D46', 'Читается на снимке'],
  ]);
  assert.deepEqual([...h04[1].elements], ['Левый край', 'Правый край']);
  assert.deepEqual(byElement.get('sign_merged'), [{ ...period, elementLabel: 'Аптечная вывеска' }]);
  assert.equal(byElement.get('sign_other')[0].source, '');
  assert.equal(signReference({ id: 'D46', source: 'V523 · S0497 · D46' }), 'D46 · V523 · S0497');
  assert.equal(signReference({ id: 'A101', source: '' }), 'A101');
  const h05 = byBuilding.get('B01-H05');
  assert.deepEqual(findHistorySigns(h04, 'S0497 чай').map(({ id }) => id), ['D46']);
  assert.deepEqual(findHistorySigns(h04, 'ПАРФЮМЕРИЯ'), []);
  assert.deepEqual(findHistorySigns(h05, 'ПАРФЮМЕРИЯ художественная').map(({ id }) => id), ['A101']);
  assert.deepEqual(findHistorySigns(h05, 'табак').map(({ id }) => id), ['A102']);
});

test('При конфликте паспортов данные остаются у детали без переноса в карточку другого здания', () => {
  const root = new Group();
  root.userData.instanceRecords = [
    { stableId: 'Sign', passportId: 'B01-H01' },
    { stableId: 'Sign', passportId: 'B01-H02' },
  ];
  const entries = { Sign: { signs: [{ id: 'A101', text: 'Табакъ', kind: 'art' }] } };
  const result = historySigns(entries, root, { Sign: 'B01-H04' });
  assert.equal(result.byElement.get('Sign').length, 1);
  assert.equal(result.byBuilding.size, 0);
  assert.equal(historySigns({}, null, {}).byBuilding.size, 0);
});

test('Выбор находит вывеску на стекле и за витриной, сохраняя границу выбора соседних предметов', () => {
  const model = new Group();
  const camera = new PerspectiveCamera(45, 1, 0.05, 20);
  const geometry = new PlaneGeometry(2, 2);
  const glass = new Mesh(geometry, new MeshBasicMaterial({ name: 'B01.Glass' }));
  glass.position.z = -1;
  glass.userData.stableId = 'glass';
  const sign = new Mesh(geometry, new MeshBasicMaterial());
  sign.position.z = -2;
  sign.userData.stableId = 'sign';
  model.add(glass, sign);
  model.updateMatrixWorld(true);
  const panel = {
    world: { camera, model }, ray: new Raycaster(), byNode: {}, hasElements: true,
    signs: { byElement: new Map([['glass', []], ['sign', []]]) },
  };
  const pick = () => HistoryPanel.prototype.pick.call(panel)?.stableId;
  assert.equal(pick(), 'glass');
  panel.signs.byElement.delete('glass');
  assert.equal(pick(), 'sign');
  sign.position.z = -5;
  model.updateMatrixWorld(true);
  assert.equal(pick(), 'glass');
});
