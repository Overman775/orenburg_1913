import { sourceRecord } from './static-meshes.js';

export const signKinds = {
  photo: 'Читается на снимке',
  period: 'Из соседних лет',
  art: 'Художественная надпись',
};

export function signReference({ id, source }) {
  return [...new Set([id, ...source.split('·').map((part) => part.trim()).filter(Boolean)])].join(' · ');
}

function field(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeSearch(value) {
  return value.toLocaleLowerCase('ru').normalize('NFKC')
    .replaceAll('ё', 'е').replaceAll('ѣ', 'е').replaceAll('і', 'и')
    .replaceAll('ѳ', 'ф').replaceAll('ѵ', 'и')
    .replace(/ъ(?!\p{L})/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function historySigns(elements, root, byNode) {
  const byElement = new Map();
  const passports = new Map();
  for (const [stableId, element] of Object.entries(elements)) {
    if (!Array.isArray(element?.signs)) continue;
    const readings = element.signs.flatMap((sign) => {
      const id = field(sign?.id);
      const kind = field(sign?.kind);
      const text = field(sign?.text);
      if (!id || !Object.hasOwn(signKinds, kind) || !text) return [];
      return [{
        id, kind, text, source: field(sign.source), comment: field(sign.comment),
        elementLabel: field(element.label) || stableId,
      }];
    });
    if (readings.length) byElement.set(stableId, readings);
  }

  const byBuilding = new Map();
  if (byElement.size === 0) return { byElement, byBuilding };
  function register({ stableId, passportId }) {
    if (!byElement.has(stableId) || !passportId) return;
    if (!passports.has(stableId)) passports.set(stableId, passportId);
    else if (passports.get(stableId) !== passportId) passports.set(stableId, null);
  }
  root.traverse((node) => {
    const entries = node.userData.instanceRecords;
    const ranges = node.userData.faceRanges;
    if (entries) entries.forEach(register);
    else if (ranges) ranges.forEach(({ record }) => register(record));
    else if (Object.hasOwn(node.userData, 'stableId') && byElement.has(node.userData.stableId)) {
      register(sourceRecord(node, byNode));
    }
  });
  for (const [stableId, entries] of byElement) {
    const passportId = passports.has(stableId) ? passports.get(stableId)
      : Object.hasOwn(byNode, stableId) ? byNode[stableId] : null;
    if (!passportId) continue;
    if (!byBuilding.has(passportId)) byBuilding.set(passportId, new Map());
    const building = byBuilding.get(passportId);
    for (const entry of entries) {
      const { id, kind, text, source, comment } = entry;
      const key = JSON.stringify([id, kind, text, source, comment]);
      if (!building.has(key)) building.set(key, { ...entry, elements: new Set() });
      building.get(key).elements.add(entry.elementLabel);
    }
  }
  const sortedBuildings = new Map([...byBuilding].map(([id, building]) => [
    id, [...building.values()].sort((a, b) =>
      a.text.localeCompare(b.text, 'ru') || a.id.localeCompare(b.id, 'ru', { numeric: true })),
  ]));
  return { byElement, byBuilding: sortedBuildings };
}

export function findHistorySigns(entries, query) {
  const search = normalizeSearch(query);
  if (!search) return entries;
  const words = search.split(' ');
  return entries.filter(({ id, kind, text, source, comment, elements }) => {
    const searchable = normalizeSearch([id, signKinds[kind], text, source, comment, ...elements].join(' '));
    return words.every((word) => searchable.includes(word));
  });
}
