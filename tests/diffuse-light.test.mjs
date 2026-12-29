import assert from 'node:assert/strict';
import test from 'node:test';
import { ShaderLib } from 'three';
import { replaceDiffuseIrradiance } from '../src/diffuse-light.js';

test('Атлас заменяет рассеянную освещённость и сохраняет прямые источники и отражения', () => {
  const result = replaceDiffuseIrradiance(ShaderLib.physical.fragmentShader);
  assert.ok(result.includes('irradiance = lightMapIrradiance;'));
  assert.ok(!result.includes('irradiance += lightMapIrradiance;'));
  assert.ok(!result.includes('irradiance += getIBLIrradiance( geometryNormal );'));
  assert.ok(result.includes('#include <lights_fragment_begin>'));
  assert.ok(result.includes('#include <lights_fragment_end>'));
  assert.ok(result.includes('radiance += iblRadiance;'));
  assert.ok(result.includes('clearcoatRadiance += getIBLRadiance('));
  assert.throws(() => replaceDiffuseIrradiance('unexpected fragment'), /контракт/);
});
