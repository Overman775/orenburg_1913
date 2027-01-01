import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import project from '../public/project.json' with {type:'json'};

export function readStream(key, compact=false) {
  const profile = project.profiles[project.defaultProfile];
  const path = compact ? profile.compact[key] : profile[key];
  const {span, size, sha256} = profile.streams[path];
  const blocks = [];
  for (let offset = 0; offset < size; offset += span) {
    const file = String(blocks.length).padStart(2,'0') + '.bin';
    const block = gunzipSync(readFileSync(new URL('../public/' + path + file, import.meta.url)));
    assert.equal(block.length, Math.min(span, size - offset), file);
    blocks.push(block);
  }
  const bytes = Buffer.concat(blocks);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, path);
  return bytes;
}

export function readScene(key, compact=false) {
  const bytes = readStream(key,compact);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  return bytes;
}
