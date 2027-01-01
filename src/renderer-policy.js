export function hardwareAvailable(adapter) {
  if (!adapter || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter) return false;
  const { vendor, architecture, description } = adapter.info ?? {};
  return !/swiftshader|llvmpipe|warp\b|software/i.test([vendor,architecture,description].join(' '));
}

export function gpuNotice(code,backend) {
  if(backend==='webgl2'&&code!=='lost'){
    if(code==='render')return ['WebGL 2 прервал показ','Попробуйте перезапустить прогулку с низким качеством графики.'];
    return ['Не удалось запустить 3D-прогулку',
      'Нужен WebGPU или WebGL 2. Включите аппаратное ускорение или попробуйте другой браузер.'];
  }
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
