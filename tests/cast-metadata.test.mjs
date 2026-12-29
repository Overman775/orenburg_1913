import assert from 'node:assert/strict';
import test from 'node:test';
import { withCastMetadata } from '../src/cast-metadata.js';

test('Выпуск новой улицы наследует только карточки актёров и свободные контрольные кадры фильма', () => {
  const street = { version: 'B01_v096', elements: { Kast: { read: 'A' }, Cast_Visitor: { label: 'genuine' } },
    cameras: [{ id: 'K05_N' }, { id: 'Film_1234', time: 30 }] };
  const actorPack = { version: 'B01_v093', elements: { Kast: { read: 'D' }, Shop: { read: 'C' },
    Cast_Driver: { label: 'Возница' }, Cast_Visitor: { label: 'proxy' } },
    cameras: [{ id: 'Clock' }, { id: 'Film_1234', time: 2 }, { id: 'Film_4852', time: 202.125 }] };
  const result = withCastMetadata(street, actorPack);
  assert.equal(result.version, 'B01_v096');
  assert.deepEqual(result.elements, { Cast_Driver: { label: 'Возница' },
    Cast_Visitor: { label: 'genuine' }, Kast: { read: 'A' } });
  assert.deepEqual(result.cameras, [{ id: 'K05_N' }, { id: 'Film_1234', time: 30 }, { id: 'Film_4852', time: 202.125 }]);
});
