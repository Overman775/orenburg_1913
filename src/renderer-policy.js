// The archive contains the previous dual build. A public page never redirects
// to another renderer, including when the OS revokes a running GPU device.
export function hardwareAvailable(adapter) {
  if (!adapter || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) return false;
  const { vendor, architecture, description } = adapter.info ?? {};
  return !/swiftshader|llvmpipe|warp\b|software/i.test([vendor,architecture,description].join(' '));
}

export function gpuNotice(code) {
  if (code==='insecure') return ['Для WebGPU нужен защищённый адрес',
    'Откройте прогулку через локальный ярлык или по ссылке с HTTPS.'];
  if (code==='lost') return ['Связь с видеокартой прервалась',
    'Закройте другие приложения, которые используют видеокарту, и запустите прогулку снова.'];
  if (code==='render') return ['WebGPU прервал показ',
    'Запустите прогулку снова. Если ошибка повторится, обновите браузер и драйвер видеокарты.'];
  return ['WebGPU недоступен',
    'Для прогулки нужен WebGPU. Обновите браузер и включите аппаратное ускорение. Если это не поможет, откройте прогулку на другом устройстве.'];
}

export async function startGpu(load, timeout=25000) {
  let id;
  try {
    const limit = new Promise((_,reject)=>{
      id = setTimeout(()=>reject(new Error('WebGPU initialization timed out')), timeout);
    });
    return await Promise.race([load(),limit]);
  } finally { clearTimeout(id); }
}
