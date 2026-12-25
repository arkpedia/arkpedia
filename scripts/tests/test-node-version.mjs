import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

test('package manifests, lockfiles, and .nvmrc standardize on Node 26 LTS', () => {
  assert.equal(fs.readFileSync('.nvmrc', 'utf8').trim(), '26');

  const pkg = readJson('package.json');
  const lock = readJson('package-lock.json');
  assert.equal(pkg.engines?.node, '>=26');
  assert.equal(lock.packages?.['']?.engines?.node, '>=26');
  assert.match(pkg.devDependencies?.['@types/node'] ?? '', /^\^26\./);

  const edgePkg = readJson('workers/edge/package.json');
  const edgeLock = readJson('workers/edge/package-lock.json');
  assert.equal(edgePkg.engines?.node, '>=26');
  assert.equal(edgeLock.packages?.['']?.engines?.node, '>=26');
});

test('all GitHub workflows pin actions/setup-node and cache keys to Node 26', () => {
  const workflowDir = '.github/workflows';
  const files = fs.readdirSync(workflowDir).filter(file => /\.ya?ml$/.test(file)).sort();
  assert.ok(files.length > 0, 'workflows exist');

  let setupNodeCount = 0;
  for (const file of files) {
    const raw = fs.readFileSync(path.join(workflowDir, file), 'utf8');
    assert.doesNotMatch(raw, /-node(?:20|22|24)-/, `${file} must not retain pre-Node-26 cache keys`);
    const doc = yaml.load(raw);
    for (const [jobName, job] of Object.entries(doc?.jobs ?? {})) {
      for (const step of job?.steps ?? []) {
        if (step?.uses?.startsWith('actions/setup-node@')) {
          setupNodeCount += 1;
          assert.equal(String(step.with?.['node-version']), '26', `${file} job ${jobName} must use Node 26`);
        }
      }
    }
  }
  assert.ok(setupNodeCount >= 20, `expected all workflow setup-node steps checked, got ${setupNodeCount}`);
});
