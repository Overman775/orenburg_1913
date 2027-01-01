export function hardwareAvailable(adapter) {
  if (!adapter || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) return false;
  const { vendor, architecture, description } = adapter.info ?? {};
  return !/swiftshader|llvmpipe|warp\b|software/i.test([vendor,architecture,description].join(' '));
}

export function gpuNotice(code, backend) {
  if (code === 'lost') return ['Связь с видеокартой прервалась',
    'Закройте другие приложения, которые используют видеокарту, и запустите прогулку снова.'];
  if (code === 'render' && backend === 'webgl2') return ['WebGL 2 прервал показ',
    'Попробуйте перезапустить прогулку с низким качеством графики.'];
  if (code === 'render') return ['WebGPU прервал показ',
    'Запустите прогулку снова. Если ошибка повторится, обновите браузер и драйвер видеокарты.'];
  return ['Не удалось запустить 3D-прогулку',
    'Нужен WebGPU или WebGL 2. Включите аппаратное ускорение или попробуйте другой браузер.'];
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
