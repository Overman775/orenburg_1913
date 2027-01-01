import { cameraSettings } from './coordinates.js';

const detailLabels = {
  Lyra: 'Музыкальный магазин «Лира»', Kodak: 'Вывеска «Кодакъ»', FruitView: 'Фруктовая лавка',
  Shanin: 'Магазин Шанина', GD_South: 'Лавки Гостиного двора', GD_Books: 'Книжный магазин',
  Tea: 'Чайная лавка', Pottery: 'Фарфор и стекло', InnSide: 'Гостиница с улицы',
  Altar: 'Алтарный выступ', Mezzanine: 'Мезонин', K06_Diagonal: 'Диагональ на Гостинодворской',
  Clock: 'Часы', D24: 'Ступени у витрины', D24_Top: 'Ступени сверху', ShopGlass: 'Стекло витрины', Boardwalk: 'Мосток',
  Pharmacy: 'Аптека', Hotel: 'Гостиница', UnderCanopy: 'Под навесом', Overview: 'Общий вид',
  H05_Street: 'С улицы', H05_Entry: 'Витрина и ступени', H05_Roof: 'Кровля',
  H05_Front: 'Прямой вид', H05_Drain: 'Водосток', H05_Light: 'Контроль тени',
};

function cameraDescription(description, stopTitles, animationFps, frameStart) {
  const { id, label, frame } = description;
  const station = stopTitles.get(id.replace(/_S$/, '_N'));
  const direction = id.endsWith('_S') ? 'к Орской' : 'к Гостинодворской';
  const title = label ?? (station ? `${station} · ${direction}` : detailLabels[id] ?? id);
  const time = description.time ?? (Number.isFinite(frame) && Number.isFinite(animationFps) && animationFps > 0
    ? Math.max(0, frame - frameStart) / animationFps : 0);
  return { ...cameraSettings({ ...description, label: title, time }),
    category: station ? 'Остановки' : /^V\d+$/.test(id) ? 'Архивные виды' : 'Контрольные ракурсы' };
}

export function readCameras(metadata, motion, requestedCamera) {
  const cameras = new Map();
  const stopTitles = new Map((metadata.stops ?? []).map(({ id, title }) => [id, title]));
  for (const description of metadata.cameras ?? []) {
    const settings = cameraDescription(description, stopTitles, motion?.fps ?? metadata.fps, motion?.frameStart ?? metadata.frameStart ?? 1);
    if (cameras.has(settings.id)) throw new Error(`Повтор ID контрольной камеры ${settings.id}`);
    cameras.set(settings.id, settings);
  }
  if (!cameras.size) throw new Error('Не заданы контрольные камеры');
  if (requestedCamera && !cameras.has(requestedCamera)) throw new Error(`Камера «${requestedCamera}» отсутствует`);

  return cameras;
}

export function fillCameraMenu(select, cameras, publicViews) {
  const loose = document.createElement('option');
  loose.value = '';
  loose.textContent = 'Свободный взгляд';
  loose.disabled = true;
  select.append(loose);
  const groups = new Map();
  const highlights = new Set(['GD_South','Tea','Pottery','Clock','Lyra','ShopGlass','FruitView',
    'Kodak','Shanin','GD_Books','Pharmacy','Hotel','UnderCanopy']);
  for (const settings of cameras.values()) {
    if (publicViews && settings.category !== 'Остановки' && !highlights.has(settings.id)) continue;
    const category = publicViews && highlights.has(settings.id) ? 'Вывески и фасады' : settings.category;
    if (!groups.has(category)) {
      const group = document.createElement('optgroup');
      group.label = category;
      select.append(group);
      groups.set(category, group);
    }
    const option = document.createElement('option');
    option.value = settings.id;
    option.textContent = settings.label;
    groups.get(category).append(option);
  }
}
