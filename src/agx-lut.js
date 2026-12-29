const LUT_PATH = './scene/agx';
const HALF_ONE = 0x3c00;

export function readAgxLut(description, bytes) {
  const { size, log2Min, log2Max, floor, exposureEV, exposureBaked } = description;
  if (!Number.isInteger(size) || size < 2 || size > 128
    || ![log2Min, log2Max, floor, exposureEV].every(Number.isFinite)
    || log2Max <= log2Min || floor <= 0 || Math.abs(Math.log2(floor) - log2Min) > 0.001
    || typeof exposureBaked !== 'boolean' || bytes.byteLength !== size ** 3 * 6) {
    throw new Error('Некорректная логарифмическая сетка AgX LUT');
  }
  const data = new Uint16Array(size ** 3 * 4);
  const buffer = new DataView(bytes);
  for (let i = 0; i < size ** 3; i++) {
    for (let channel = 0; channel < 3; channel++) {
      const component = buffer.getUint16(6 * i + 2 * channel, true);
      if ((component & 0x7c00) === 0x7c00) throw new Error('AgX LUT содержит нечисловой или бесконечный цвет');
      data[4 * i + channel] = component;
    }
    data[4 * i + 3] = HALF_ONE;
  }
  return { size, log2Min, log2Max, floor, exposureEV, exposureBaked, data };
}

export function lutExposure(lut, override) {
  return 2 ** ((override ?? lut.exposureEV) - (lut.exposureBaked ? lut.exposureEV : 0));
}

export async function loadAgxLut() {
  const [metadata, binary] = await Promise.all([
    fetch(`${LUT_PATH}.json`, { credentials: 'same-origin' }),
    fetch(`${LUT_PATH}.bin`, { credentials: 'same-origin' }),
  ]);
  if (!metadata.ok || !binary.ok) throw new Error(`Не удалось загрузить AgX LUT · HTTP ${metadata.status}/${binary.status}`);
  return readAgxLut(await metadata.json(), await binary.arrayBuffer());
}
