import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const guard = path.resolve('scripts/audits/check-deployment-traces.mjs');

function auditTrace(t, route) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deployment-traces-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'pages'));
  fs.mkdirSync(path.join(root, 'config'));
  fs.writeFileSync(path.join(root, 'config/pilot-route-aliases.json'), JSON.stringify({ routes: {} }));
  const trace = path.join(root, '.next/server/pages', `${route}.js.nft.json`);
  fs.mkdirSync(path.dirname(trace), { recursive: true });
  return paths => {
    const files = paths.map(file => path.relative(path.dirname(trace), path.join(root, file)));
    fs.writeFileSync(trace, JSON.stringify({ files }));
    return spawnSync(process.execPath, [guard], { cwd: root, encoding: 'utf8' });
  };
}

test('deployment trace audit rejects local records, caches and secrets in development APIs', t => {
  const run = auditTrace(t, 'api/dev/optimizer-results');
  assert.equal(run(['node_modules/next/server.js']).status, 0);
  for (const file of ['data/operators.json', 'public/records.json', '.env.local', '.cache/optimizers/operator.json']) {
    const result = run([file]);
    assert.equal(result.status, 1, file);
    assert.ok(result.stderr.includes(file), result.stderr);
  }
});

test('pages outside the release may trace specific assets without bundling the whole public tree', t => {
  const run = auditTrace(t, 'about');
  const assets = ['public/_ccb/manifest.json', 'public/lyrics/二重奏.json'];
  const other = Array.from({ length: 2000 }, (_, i) => `node_modules/package/${i}.js`);
  assert.equal(run([...assets, ...other]).status, 0);
  const result = run([...assets, ...other.map((_, i) => `public/planner-data/${i}.json`)]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/about includes 2002 public files/);
});
