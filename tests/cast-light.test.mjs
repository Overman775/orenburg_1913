import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshPhysicalMaterial, MeshStandardMaterial, Texture } from 'three';
import { castMaterials, createCastLightAudit, limitV092CastSheen } from '../src/cast-light.js';

test('Калибровка v092 меняет только дефектный единичный sheen тканей и шерсти', () => {
  const cloth = new MeshPhysicalMaterial({ name: 'ACT.Canvas', sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.64 });
  const horse = new MeshPhysicalMaterial({ name: 'ACT.Bay', sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.519 });
  const other = new MeshPhysicalMaterial({ name: 'ACT.Boot', sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.85 });
  const building = new MeshPhysicalMaterial({ name: 'B01.Canvas', sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.64 });
  const materials = castMaterials([{ material: [cloth, horse, other, building] }, { material: horse }]);

  assert.deepEqual(limitV092CastSheen(materials).map(({ name, factor }) => [name, factor]), [
    ['ACT.Canvas', 0.046], ['ACT.Bay', 0.031],
  ]);
  assert.deepEqual(cloth.sheenColor.toArray(), [0.046, 0.046, 0.046]);
  assert.deepEqual(horse.sheenColor.toArray(), [0.031, 0.031, 0.031]);
  assert.deepEqual(other.sheenColor.toArray(), [1, 1, 1]);
  assert.deepEqual(building.sheenColor.toArray(), [1, 1, 1]);
  assert.deepEqual(limitV092CastSheen(materials), []);
});

test('Каждый режим сравнения возвращает исходные настройки перед единственным изменением', () => {
  const map = new Texture();
  const environment = new Texture();
  const cloth = new MeshPhysicalMaterial({ name: 'ACT.Canvas', map, sheen: 1,
    sheenColor: 0xffffff, sheenRoughness: 0.64, specularIntensity: 0.4 });
  const standard = new MeshStandardMaterial({ name: 'ACT.Metal' });
  const audit = createCastLightAudit([cloth, standard], environment);

  audit('base-map-off');
  assert.equal(cloth.map, null);
  audit('environment-off');
  assert.equal(cloth.map, map);
  assert.equal(cloth.envMap, environment);
  assert.equal(cloth.envMapIntensity, 0);
  audit('specular-off');
  assert.equal(cloth.envMap, null);
  assert.equal(cloth.specularIntensity, 0);
  assert.equal(Object.hasOwn(standard, 'specularIntensity'), false);
  audit('calibrated');
  assert.equal(cloth.specularIntensity, 0.4);
  assert.equal(cloth.sheenColor.r, 0.046);
  audit('baseline');
  assert.equal(cloth.sheenColor.r, 1);
});
