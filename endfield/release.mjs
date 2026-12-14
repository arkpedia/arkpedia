// The PR job builds and tests public files. A maintainer can then prepare these
// same bytes against the merged tree without giving a PR deployment credentials.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repo = 'arkpedia/arkpedia';
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const write = (dir, info) => writeFileSync(join(dir, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
const exec = (program, ...args) => execFileSync(program, args, { encoding: 'utf8' }).trim();
const tree = commit => exec('git', 'rev-parse', commit + '^{tree}');
const inputs = read('endfield/inputs.json');
for (const key of ['data', 'images']) assert.match(inputs[key], /^[0-9a-f]{40}$/);

function digest(dir) {
  const hash = createHash('sha256');
  const visit = path => {
    for (const item of readdirSync(join(dir, path), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const filename = join(path, item.name);
      assert(!item.name.startsWith('.') && !item.isSymbolicLink(), 'Unexpected release file ' + filename);
      if (item.isDirectory()) visit(filename);
      else if (filename !== 'build-info.json') {
        const bytes = readFileSync(join(dir, filename));
        hash.update(JSON.stringify([filename, bytes.length])).update(bytes);
      }
    }
  };
  visit('');
  return hash.digest('hex');
}

function record() {
  const dir = 'endfield/out';
  const { ENDFIELD_ASSET_ROOT, GITHUB_SHA, GITHUB_RUN_ID } = process.env;
  assert.match(GITHUB_RUN_ID, /^\d+$/);
  assert.equal(exec('git', 'rev-parse', 'HEAD'), GITHUB_SHA);
  assert.equal(read('.cache/data-source.json').revision, inputs.data);
  assert.equal(exec('git', '-C', ENDFIELD_ASSET_ROOT, 'rev-parse', 'HEAD'), inputs.images);
  assert(!existsSync(join(dir, 'build-info.json')), 'Build the site in a clean export first');
  const buildId = readFileSync('endfield/.next/BUILD_ID', 'utf8').trim();
  assert(readFileSync(join(dir, 'index.html'), 'utf8').includes('"buildId":"' + buildId + '"'));
  write(dir, {
    version: 1, edition: 'endfield', buildId, checkedCommit: GITHUB_SHA, tree: tree('HEAD'),
    inputs, run: GITHUB_RUN_ID, sha256: digest(dir),
  });
}

function prepare(run) {
  assert.match(run, /^\d+$/, 'Supply the successful Endfield workflow run ID');
  assert.equal(exec('git', 'status', '--porcelain'), '', 'Use a clean checkout of the checked tree');
  const report = JSON.parse(exec('gh', 'api', 'repos/' + repo + '/actions/runs/' + run));
  assert.equal(report.path, '.github/workflows/endfield.yml');
  assert.equal(report.head_repository?.full_name, repo);
  assert.equal(report.conclusion, 'success');
  mkdirSync('.cache', { recursive: true });
  const dir = mkdtempSync('.cache/endfield-checked-');
  exec('gh', 'run', 'download', run, '--repo', repo, '--name', 'endfield-site', '--dir', dir);
  const info = read(join(dir, 'build-info.json'));
  assert.equal(info.edition, 'endfield');
  assert.equal(info.run, run);
  assert.deepEqual(info.inputs, inputs);
  assert.equal(info.sha256, digest(dir), 'Static files differ from the tested export');
  const commit = exec('gh', 'api', 'repos/' + repo + '/git/ref/heads/main', '--jq', '.object.sha');
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.equal(tree(commit), info.tree, 'Fetch main and verify a matching Endfield check before preparing');
  assert.equal(tree('HEAD'), info.tree, 'Local source differs from the checked tree');
  // Only the receipt changes after the merge. Include the public commit and
  // keep the original synthetic PR merge SHA for traceability.
  write(dir, { ...info, commit });
  const target = '.cache/endfield-release';
  if (existsSync(target)) renameSync(target, target + '-' + Date.now());
  renameSync(dir, target);
  console.log('Prepared Endfield ' + commit + ' from checked run ' + run + ' in ' + target);
}

switch (process.argv[2]) {
  case 'pins':
    console.log('data=' + inputs.data);
    console.log('images=' + inputs.images);
    break;
  case 'record': record(); break;
  case 'prepare': prepare(process.argv[3]); break;
  default: throw new Error('Expected pins, record, or prepare <run ID>');
}
