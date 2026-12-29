// Publish an already checked build without switching branches, touching the
// user's index or copying a second working tree. Never force a remote update.
import {execFileSync} from 'node:child_process';
import {existsSync, unlinkSync} from 'node:fs';
import {join, resolve} from 'node:path';
import assert from 'node:assert/strict';

const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const dry = process.argv.includes('--dry-run');
const repo = git('rev-parse','--absolute-git-dir');
const dir = resolve('dist');
assert.ok(existsSync(join(dir,'index.html')) && existsSync(join(dir,'.nojekyll')));
const source = git('rev-parse','HEAD');
if (!dry) {
  assert.equal(git('branch','--show-current'),'main','Publish from main');
  assert.equal(git('status','--porcelain'),'','Commit your changes before publishing');
  const main = git('ls-remote','origin','refs/heads/main').split(/\s+/)[0];
  assert.equal(main,source,'Push main first');
}
const index = join(repo,'pages-' + process.pid + '.index');
assert.ok(!existsSync(index));
function buildGit(...args) {
  return execFileSync('git',['-c','core.autocrlf=false','--git-dir='+repo,'--work-tree='+dir,...args],{
    cwd:dir, encoding:'utf8', env:{...process.env,GIT_INDEX_FILE:index}
  }).trim();
}

let tree;
try {
  buildGit('read-tree','--empty');
  buildGit('add','--force','--','.');
  tree = buildGit('write-tree');
} finally {
  if (existsSync(index)) unlinkSync(index);
}
const listed = git('ls-tree','-r','--name-only',tree).split('\n');
assert.ok(listed.includes('index.html') && listed.includes('.nojekyll') && listed.includes('project.json'));
assert.ok(!listed.some(path=>/^(dist|src|research|node_modules|album|\.env)(\/|$)/.test(path)));
console.log('Pages tree',tree,listed.length,'files');
if (!dry) {
  const ref = 'refs/heads/gh-pages';
  const previous = git('ls-remote','origin',ref).split(/\s+/)[0];
  const parent = [];
  if (previous) {
    git('fetch','--no-tags','origin',ref);
    assert.equal(git('rev-parse','FETCH_HEAD'),previous,'Pages changed. Retry the deployment.');
    if (git('rev-parse',previous+'^{tree}') === tree) {
      console.log('Pages already has this build.');
      process.exit(0);
    }
    parent.push('-p',previous);
  }
  const commit = git('commit-tree',tree,...parent,'-m','Publish Orenburg 1913 from '+source.slice(0,12));
  execFileSync('git',['push','origin',commit+':'+ref],{stdio:'inherit'});
}
