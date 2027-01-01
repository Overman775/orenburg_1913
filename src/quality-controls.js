import { tierNames } from './quality.js';

export function bindQuality(el,graphics,gpu,apply){
  const select=el.quality, limit=el['frame-limit'], power=el['power-save'];
  const save=el['apply-quality'],retest=el['retest-quality'];
  const descriptions={
    auto:'На трёх видах улицы измеряем время кадра. Во время прогулки качество подстраивается под нагрузку.',
    ultra:gpu?'Самое высокое разрешение, отражения и мягкие контактные тени. Для мощной видеокарты.':
      'Полная детализация и разрешение до 4К. Эффекты WebGPU здесь недоступны.',
    high:'Полные текстуры и детальные тени.',
    balanced:'До 1920 × 1080 с облегчёнными тенями.',
    low:'Компактные текстуры, меньше деталей вдали. До 1440 × 810.',
    minimal:'Для слабых устройств. Упрощённые тени и разрешение до 960 × 540.',
  };
  el.graphics.hidden=false;
  select.value=graphics.mode;
  limit.value=graphics.fps;
  power.checked=graphics.battery;
  function refresh(){
    const info=graphics.calibration;
    const target='до '+graphics.target+' кадров/с';
    const quality=tierNames[graphics.tier];
    const measured=info?' · замер '+info.cost.toLocaleString('ru-RU',{maximumFractionDigits:1})+' мс':'';
    el['quality-status'].textContent=(graphics.mode==='auto'?'Авто · ':'')+quality+' · '+target+measured;
    const unchanged=select.value===graphics.mode && limit.value===graphics.fps && power.checked===graphics.battery;
    save.disabled=unchanged;
    limit.disabled=power.checked;
    select.disabled=power.checked;
    retest.textContent=select.value==='auto'?'Замерить снова':'Автоподбор';
    const infoText=power.checked?'Автоматическое качество, компактные текстуры и до 30 кадров/с.':descriptions[select.value];
    const resume=el.viewer.dataset.mode==='film'
      ? ' После перезагрузки экскурсия будет на паузе на том же месте.'
      : ' После перезагрузки вы останетесь на том же месте.';
    el['quality-info'].textContent=infoText+(unchanged?'':resume);
  }
  for(const input of [select,limit,power])input.addEventListener('change',refresh);
  function submit(test){
    apply(test||power.checked?'auto':select.value,limit.value,power.checked,test);
  }
  save.addEventListener('click',()=>submit(false));
  retest.addEventListener('click',()=>submit(true));
  refresh();
  return refresh;
}
