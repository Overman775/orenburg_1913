import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import project from '../public/project.json' with {type:'json'};

export async function readScene(key) {
  const profile = project.profiles[project.defaultProfile];
  const path = profile[key];
  const {span, size, sha256} = profile.streams[path];
  const blocks = [];
  for (let offset = 0; offset < size; offset += span) {
    const file = String(blocks.length).padStart(2,'0') + '.bin';
    const block = gunzipSync(await readFile(new URL('../public/' + path + file, import.meta.url)));
    assert.equal(block.length, Math.min(span, size - offset), file);
    blocks.push(block);
  }
  const bytes = Buffer.concat(blocks);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, path);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(8), size);
  return bytes;
}
