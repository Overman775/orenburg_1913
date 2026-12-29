import {gunzipSync} from 'node:zlib';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {access, readFile} from 'node:fs/promises';
import {readScene} from './scene.mjs';
import project from '../public/project.json' with {type:'json'};
import photos from '../src/photo-index.json' with {type:'json'};
import {places} from '../src/places.js';
import {shots} from '../src/cinema.js';

const profile = project.profiles.b01;
const pathFor = name => new URL('../public/' + name, import.meta.url);

test('Both GLBs match the uncompressed source models', async () => {
  for (const key of ['model','cast']) checkMetadata(await readScene(key),key);
});

test('All detail levels resolve under the project directory', async () => {
  assert.deepEqual(Object.keys(project.profiles), ['b01']);
  const probes = JSON.parse(await readFile(pathFor(profile.glassProbes), 'utf8')).probes;
  assert.equal(probes.length, 23);
  const paths = [profile.metadata,profile.castMetadata,profile.grounds,profile.skinBounds,
    profile.playback,profile.geometryLod.manifest,profile.geometryLod.binary];
  for (const probe of probes) paths.push(probe.file, profile.smallProbes[probe.file]);
  for (const path of paths) {
    assert.match(path, /^\.\/[\w./-]+$/);
    assert.ok(!path.includes('..'));
    await access(pathFor(path));
  }
});

test('Every stop has a story, a recording and an archived source', async () => {
  assert.equal(places.length, 11);
  assert.deepEqual(new Set(shots.map(s => s.id)), new Set(places.map(p => p.id)));
  for (const place of places) {
    assert.ok(place.lead && place.text && place.photos.length);
    for (const [id, caption] of place.photos) {
      assert.ok(photos[id] && caption);
      if (photos[id].href) assert.match(photos[id].href, /^https:\/\/(pastvu\.com|commons\.wikimedia\.org)\//);
    }
    await access(pathFor('sounds/guide/' + place.id + '.mp3'));
  }
});

function checkMetadata(raw,name) {
  const text = raw.toString('utf8',20,20+raw.readUInt32LE(12));
  assert.ok(!/file:\/\/\/|[a-z]:[\\/]+Users[\\/]|\.codex[\\/]|[\\/]AppData[\\/]|"assets used"|"assets rated"|"file_name"/i.test(text),
    'Remove local authoring metadata from ' + name);
}

test('Published Blender layers contain no local asset-browser history', async () => {
  for (const file of ['front109/architecture.bin','shop114/display.bin','street108/awnings.bin','street108/trim.bin','air111/wings.bin']) {
    const bytes = await readFile(pathFor(file));
    const raw = bytes[0]===31 && bytes[1]===139 ? gunzipSync(bytes) : bytes;
    assert.equal(raw.toString('ascii',0,4),'glTF',file);
    checkMetadata(raw,file);
  }
});
