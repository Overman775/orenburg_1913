export async function readJSON(url) {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`${url} — HTTP ${response.status}`);
  return response.json();
}

// Models and pedestrian tracks travel in independent gzip blocks. URLs include a revision
// so that a subsequent release cannot reuse a block of the previous scene.
async function openCache(folder, rev) {
  try {
    if (!globalThis.caches || new URLSearchParams(location.search).get('cache') === '0') return;
    const storage = await navigator.storage?.estimate?.();
    if (storage && storage.quota - storage.usage < 160 * 1024 * 1024) return;
    const cache = await caches.open('orenburg-1913-gzip-v1');
    for (const request of await cache.keys()) {
      const url = new URL(request.url);
      if (url.href.startsWith(folder) && url.searchParams.get('rev') !== rev) await cache.delete(request);
    }
    return cache;
  } catch { /* Browser storage is optional. */ }
}

async function unpack(response, expected) {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if (bytes.byteLength !== expected) throw new Error('Неполный блок сцены');
  return new Uint8Array(bytes);
}

async function readBlock(url, expected, cache, signal) {
  const hit = await cache?.match(url).catch(() => null);
  if (hit) {
    try { return await unpack(hit, expected); }
    catch { await cache.delete(url).catch(() => {}); }
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        credentials: 'same-origin', signal, cache: attempt ? 'reload' : cache ? 'no-store' : 'default',
      });
      const copy = cache && response.ok && response.clone();
      const block = await unpack(response, expected);
      if (copy) void cache.put(url, copy).catch(() => {});
      return block;
    } catch (error) {
      if (attempt || signal.aborted) throw error;
    }
  }
}

export async function readAsset(path, stream, progress) {
  const {span, size, sha256} = stream;
  if (!Number.isSafeInteger(span) || span < 1 || !Number.isSafeInteger(size) || size < 1 ||
      size > 1024 ** 3 || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Некорректное описание сцены');
  const folder = new URL(path, document.baseURI).href;
  const rev = sha256.slice(0, 24);
  const data = new Uint8Array(size);
  const cache = await openCache(folder, rev);
  const controller = new AbortController();
  let cursor = 0, received = 0;
  async function pump() {
    while (cursor * span < size) {
      const index = cursor++;
      const url = folder + String(index).padStart(2,'0') + '.bin?rev=' + rev;
      const length = Math.min(span, size - index * span);
      const block = await readBlock(url, length, cache, controller.signal);
      data.set(block, index * span);
      received += block.length;
      progress?.({lengthComputable: true, loaded: received, total: size});
    }
  }
  try {
    await Promise.all([pump(), pump(), pump()]);
    return data.buffer;
  } catch (error) {
    controller.abort();
    throw new Error('Не удалось загрузить модель ' + path + ' · ' + error.message, {cause: error});
  }
}
