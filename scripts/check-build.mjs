import assert from 'node:assert/strict';
import {readFile, readdir, stat} from 'node:fs/promises';
import {join, relative, sep} from 'node:path';

const root = 'dist';
const files = (await readdir(root, {recursive:true, withFileTypes:true})).filter(f=>f.isFile());
const paths = files.map(f => relative(root, join(f.parentPath, f.name)).split(sep).join('/'));
for (const required of ['index.html','.nojekyll','project.json','licenses/credits.txt']) {
  assert.ok(paths.includes(required), 'Missing ' + required);
}
let bytes = 0;
for (const path of paths) {
  assert.doesNotMatch(path, /(^|\/)(album|research|logs|\.git|\.env[^/]*|node_modules|qa|exports|preview)(\/|$)|\.(log|blend\d*|mp4|zip|map|jpg|psd)$/i);
  const file = join(root, path);
  const {size} = await stat(file);
  assert.ok(size < 100 * 1024 ** 2, path);
  bytes += size;
  if (/\.(html|css|js|json|svg|txt)$/.test(path)) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /[a-z]:[\\/]+Users[\\/]|file:\/\/\/|\.codex[\\/]/i, path);
    if (path === 'index.html') assert.doesNotMatch(text, /(?:src|href|srcset)="\//);
  }
}
assert.ok(bytes < 10 ** 9, 'Site is too large');
console.log('Static site verified · ' + files.length + ' files · ' + (bytes/1e6).toFixed(1) + ' MB');
