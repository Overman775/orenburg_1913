import { Raycaster, Vector2, Vector3 } from 'three';
import { localCoordinates } from './coordinates.js';
import { findHistorySigns, historySigns, signKinds, signReference } from './history-signs.js';
import { mergedFaceRecord } from './merged-meshes.js';
import { SECTION_SELECTION_LAYER } from './split-shadows.js';
import { sourceRecord } from './static-meshes.js';

const formatMeters = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const confidenceLabels = { A: 'Подтверждено', B: 'Предпочтительная версия', C: 'Предположение', D: 'Неизвестно' };
const detailFields = { claims: 'Утверждения', views: 'Архивные виды', detail_ids: 'Детали архива' };
const confidenceFields = { geometry: 'Геометрия', read: 'Чтение надписи', summer: 'Лето 1913 года' };

function codes(value) {
  return typeof value === 'string' ? value.trim().split(/\s+/).filter(Boolean) : Array.isArray(value) ? value : [];
}

export function historySelection(record, elements, buildings) {
  const stableId = record?.stableId ?? null;
  const element = stableId && Object.hasOwn(elements, stableId) ? elements[stableId] : null;
  return {
    stableId, passportId: record?.passportId ?? null, element,
    building: buildings.get(record?.passportId) ?? null,
  };
}

function writeSources(parent, entries, sourceIds) {
  const sources = new Map(entries.map((source) => [source.id, source]));
  for (const id of new Set(sourceIds)) {
    const source = sources.get(id);
    const p = document.createElement('p');
    p.className = 'muted building-source';
    const text = source?.label?.startsWith(id) ? source.label : `${id}${source?.label ? ` · ${source.label}` : ''}`;
    if (source?.url && /^https?:\/\//i.test(source.url)) {
      const link = document.createElement('a');
      link.href = source.url;
      link.rel = 'noreferrer';
      link.target = '_blank';
      link.textContent = text;
      p.append(link);
    } else {
      p.textContent = text;
    }
    parent.append(p);
  }
}

function writeSignText(parent, sign) {
  const label = document.createElement('span');
  label.className = 'sign-category';
  label.dataset.kind = sign.kind;
  label.textContent = signKinds[sign.kind];
  const text = document.createElement('span');
  text.className = 'sign-text';
  text.textContent = sign.text;
  parent.append(label, text);
}

function writeSignEvidence(parent, sign) {
  const source = document.createElement('p');
  source.className = 'muted sign-source';
  source.textContent = signReference(sign);
  parent.append(source);
  if (sign.comment || sign.kind === 'period') {
    const note = document.createElement('p');
    note.className = 'sign-note';
    note.textContent = sign.comment || 'Применимость к лету 1913 года не подтверждена.';
    parent.append(note);
  }
}

function writeSelectedSigns(parent, signs) {
  if (!signs?.length) return;
  const heading = document.createElement('h4');
  heading.className = 'sign-heading';
  heading.textContent = signs.length === 1 ? 'Надпись' : 'Надписи';
  const list = document.createElement('ul');
  list.className = 'sign-list';
  for (const sign of signs) {
    const item = document.createElement('li');
    writeSignText(item, sign);
    writeSignEvidence(item, sign);
    list.append(item);
  }
  parent.append(heading, list);
}

function writeBuildingSigns(parent, signs) {
  if (!signs?.length) return;
  const section = document.createElement('details');
  section.className = 'building-signs';
  const heading = document.createElement('summary');
  heading.textContent = 'Вывески здания';

  const field = document.createElement('input');
  field.type = 'search';
  field.placeholder = 'Надпись, источник или номер';
  field.autocomplete = 'off';
  const label = document.createElement('label');
  label.className = 'sign-search';
  label.append('Поиск по вывескам', field);

  const list = document.createElement('ul');
  list.className = 'sign-list';
  const empty = document.createElement('p');
  empty.className = 'muted';
  empty.setAttribute('role', 'status');
  function update() {
    const matches = findHistorySigns(signs, field.value);
    const items = matches.map((sign) => {
      const item = document.createElement('li');
      const details = document.createElement('details');
      const title = document.createElement('summary');
      writeSignText(title, sign);
      details.append(title);
      writeSignEvidence(details, sign);
      const context = document.createElement('p');
      context.className = 'muted sign-context';
      context.textContent = [...sign.elements].join(' · ');
      details.append(context);
      item.append(details);
      return item;
    });
    list.replaceChildren(...items);
    empty.textContent = matches.length ? '' : 'Совпадений нет.';
  }
  field.addEventListener('input', update);
  update();
  section.append(heading, label, list, empty);
  parent.append(section);
}

function hitRecord(hit, byNode) {
  const { object } = hit;
  return object.userData.instanceRecords?.[hit.instanceId]
    ?? mergedFaceRecord(object.userData.faceRanges, hit.faceIndex)
    ?? sourceRecord(object, byNode);
}

export class HistoryPanel {
  constructor({ map, position, title, detail }, metadata, world, stops) {
    this.map = map;
    this.context = map.getContext('2d');
    this.position = position;
    this.title = title;
    this.detail = detail;
    this.world = world;
    this.ray = new Raycaster();
    if (world.farSections || world.streetBatches) this.ray.layers.enable(SECTION_SELECTION_LAYER);
    this.records = new Map((metadata.buildings ?? []).map((entry) => [entry.id, entry]));
    this.elements = metadata.elements ?? {};
    this.hasElements = Object.keys(this.elements).length > 0;
    this.selected = null;
    this.bounds = metadata.bounds ?? [];
    this.byNode = metadata.byNode ?? {};
    this.signs = historySigns(this.elements, world.model, this.byNode);
    this.stops = stops.map((stop) => localCoordinates(stop.feet.x, -stop.feet.z));
    this.lastLocation = null;
    this.limits = metadata.limits;
    if (!this.limits) {
      const coordinates = [world.bounds.min.x, world.bounds.max.x].flatMap((x) =>
        [world.bounds.min.z, world.bounds.max.z].map((z) => localCoordinates(x, -z)));
      this.limits = {
        s0: Math.min(...coordinates.map((point) => point.s)), s1: Math.max(...coordinates.map((point) => point.s)),
        t0: Math.min(...coordinates.map((point) => point.t)), t1: Math.max(...coordinates.map((point) => point.t)),
      };
    }
  }

  pick(x = 0, y = 0, layer = null) {
    this.world.camera.updateMatrixWorld();
    this.ray.setFromCamera(new Vector2(x, y), this.world.camera);
    let pane = null;
    for (const hit of this.ray.intersectObject(this.world.model, true)) {
      if (!hit.object.visible) continue;
      const record = hitRecord(hit, this.byNode);
      // Do not let speculative dressing intercept the documented shop,
      // a historical sign or the original merchandise behind the glass.
      if(record.sceneryOnly)continue;
      const isSign = this.signs.byElement.has(record.stableId);
      if (layer) {
        if (record.layer === layer) return record;
      } else if (this.hasElements && !isSign && hit.object.material?.name?.startsWith('B01.Glass')) {
        pane ??= { record, distance: hit.distance };
      } else if (!pane || ((isSign || record.layer === 'Display') && hit.distance - pane.distance < 3)) {
        return record;
      } else {
        return pane.record;
      }
    }
    return pane?.record ?? null;
  }

  select(x = 0, y = 0) {
    const hit = this.pick(x, y);
    this.show(hit);
    return hit;
  }

  show(record) {
    this.detail.replaceChildren();
    const drawer = this.detail.closest('.drawer');
    if (drawer) drawer.scrollTop = 0;
    const selection = historySelection(record, this.elements, this.records);
    this.selected = selection;
    const { passportId: id, stableId, element, building: entry } = selection;
    if (element) {
      this.showElement(element, stableId, id, entry);
      return;
    }
    if (!id) {
      this.title.textContent = 'Выберите предмет или фасад';
      return;
    }
    this.title.textContent = entry?.title ?? id;
    if (entry?.title) {
      const identifier = document.createElement('p');
      identifier.className = 'muted';
      identifier.textContent = id;
      this.detail.append(identifier);
    }
    const features = entry?.features ?? [];
    if (entry?.summary) {
      const summary = document.createElement('p');
      summary.textContent = entry.summary;
      this.detail.append(summary);
    }
    writeBuildingSigns(this.detail, this.signs.byBuilding.get(id));
    if (features.length) {
      const list = document.createElement('ul');
      for (const item of features) {
        const li = document.createElement('li');
        const status = document.createElement('strong');
        status.textContent = confidenceLabels[item.confidence] ?? item.confidence ?? '';
        li.append(status, ` · ${item.text}`);
        if (item.sourceIds?.length) li.append(` (${item.sourceIds.join(', ')})`);
        list.append(li);
      }
      this.detail.append(list);
    }
    writeSources(this.detail, entry?.sources ?? [], [
      ...(entry?.sources ?? []).map((source) => source.id),
      ...features.flatMap((item) => item.sourceIds ?? []),
    ]);
  }

  showElement(element, stableId, id, building) {
    this.title.textContent = element.label ?? stableId;
    const provenance = document.createElement('p');
    provenance.className = 'muted';
    provenance.textContent = building?.title || '';
    if (building?.title) this.detail.append(provenance);
    writeSelectedSigns(this.detail, this.signs.byElement.get(stableId));
    writeBuildingSigns(this.detail, this.signs.byBuilding.get(id));

    const data = document.createElement('dl');
    data.className = 'element-evidence';
    for (const [key, label] of Object.entries({ ...confidenceFields, ...detailFields })) {
      const value = element[key];
      if (!value || (typeof value === 'string' && !value.trim())) continue;
      const title = document.createElement('dt');
      title.textContent = label;
      const text = document.createElement('dd');
      text.dataset.evidence = key;
      if (Object.hasOwn(confidenceFields, key)) {
        const code = String(value).trim();
        text.dataset.grade = code;
        text.textContent = [...new Set(codes(code))].map((grade) => confidenceLabels[grade]
          ? `${grade} · ${confidenceLabels[grade]}` : grade).join(' / ');
      } else {
        text.textContent = codes(value).join(' · ');
      }
      data.append(title, text);
    }
    if (element.assumption || element.evidence_role === 'context') {
      const note = document.createElement('p');
      note.className = 'element-assumption';
      note.textContent = element.assumption || 'Источники описывают окружение. Деталь показана условно.';
      this.detail.append(note);
    }
    if (building?.summary) {
      const summary = document.createElement('p');
      summary.className = 'muted building-summary';
      summary.textContent = building.summary;
      this.detail.append(summary);
    }
    const evidence = document.createElement('details');
    const heading = document.createElement('summary');
    heading.textContent = 'Источники и достоверность';
    const ids = document.createElement('p');
    ids.className = 'muted';
    ids.textContent = [id,stableId].filter(Boolean).join(' · ');
    evidence.className = 'source-detail';
    evidence.append(heading,ids);
    if (data.children.length) evidence.append(data);
    writeSources(evidence,building?.sources ?? [],codes(element.sources));
    this.detail.append(evidence);
  }

  draw() {
    const { camera } = this.world;
    const { s, t } = localCoordinates(camera.position.x, -camera.position.z);
    const direction = camera.getWorldDirection(new Vector3());
    const orientation = localCoordinates(direction.x, -direction.z);
    const last = this.lastLocation;
    if (last && Math.abs(s - last.s) < 0.04 && Math.abs(t - last.t) < 0.04
        && Math.abs(orientation.s - last.orientation.s) < 0.01 && Math.abs(orientation.t - last.orientation.t) < 0.01) return;
    this.lastLocation = { s, t, orientation };
    this.position.textContent = 'Николаевская улица · ' + (s < 0 ? 'у Орской' : formatMeters.format(s) + ' м от Орской');

    const { width, height } = this.map;
    const ctx = this.context;
    const { s0, s1, t0, t1 } = this.limits;
    const sx = value => 22 + (value - s0) * (width - 44) / Math.max(s1 - s0, 1);
    const ty = value => 24 + (value - t0) * (height - 48) / Math.max(t1 - t0, 1);
    ctx.fillStyle = '#302d29';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#595146';
    for (const { kind, s0, s1, t0, t1 } of this.bounds) {
      if (kind === 'wall') ctx.fillRect(sx(s0), ty(t0), sx(s1) - sx(s0), ty(t1) - ty(t0));
    }
    if (t0 <= 0 && t1 >= 0) {
      ctx.strokeStyle = '#b39f82';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(sx(s0), ty(0));
      ctx.lineTo(sx(s1), ty(0));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const stop of this.stops) {
      ctx.beginPath();
      ctx.arc(sx(stop.s), ty(stop.t), 5, 0, 2 * Math.PI);
      ctx.fillStyle = '#f2dbb6';
      ctx.fill();
    }
    const x = Math.min(width - 6, Math.max(6, sx(s)));
    const y = Math.min(height - 6, Math.max(6, ty(t)));
    ctx.font = '23px Georgia, serif';
    ctx.fillStyle = '#ffedcd';
    ctx.textAlign = 'left';
    ctx.fillText('Орская', 22, height-29);
    ctx.textAlign = 'right';
    ctx.fillText('Гостинодворская', width-22, height-29);
    ctx.strokeStyle = '#ffcb74';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 28 * orientation.s, y + 28 * orientation.t);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#261b14';
    ctx.fillStyle = '#ffcb74';
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fill();
  }
}
