import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expectedBuildIdentity, validateBuildIdentity } from './check-build-identity.mjs';

export function sharedPreviewConfig() {
  const source = JSON.parse(readFileSync('wrangler.preview.jsonc', 'utf8').replace(/^\/\/.*$/gm, ''));
  const preview = source.previews;
  assert.equal(source.account_id, '1ff51c10571eaa9934bc451e1bfdb361');
  assert.deepEqual(preview.vars, { ARKPEDIA_AUTH_URL: 'https://preview.arkpedia.net',
    ARKPEDIA_CONTENT_CHANNEL: 'live', ARKPEDIA_DEPLOYMENT_ROLE: 'staging' });
  assert.deepEqual(preview.d1_databases, [{ binding: 'ARKPEDIA_ACCOUNTS_DB', database_name: 'arkpedia-preview-accounts',
    database_id: '7d9cdfb2-2203-4708-bad5-f357d2c105b2', migrations_dir: 'migrations/accounts' }]);
  assert.deepEqual(preview.r2_buckets, [{ binding: 'NEXT_INC_CACHE_R2_BUCKET', bucket_name: 'arkpedia-preview-cache' }]);
  return {
    name: 'arkpedia-shared-preview',
    account_id: source.account_id,
    main: resolve('scripts/deploy/preview-worker.mjs'),
    compatibility_date: source.compatibility_date,
    compatibility_flags: source.compatibility_flags,
    workers_dev: false,
    preview_urls: false,
    assets: { binding: 'ASSETS', directory: resolve('.open-next/assets') },
    vars: preview.vars,
    d1_databases: preview.d1_databases,
    ratelimits: preview.ratelimits,
    r2_buckets: preview.r2_buckets,
    durable_objects: preview.durable_objects,
    migrations: source.migrations,
    observability: preview.observability,
  };
}

function publish(source) {
  assert.match(source ?? '', /^[a-f0-9]{40}$/, 'Supply the exact checked source');
  const expected = { ...expectedBuildIdentity({ ref: source }), deploymentRole: 'staging' };
  const identity = JSON.parse(readFileSync('.open-next/assets/build-info.json', 'utf8'));
  validateBuildIdentity(identity, expected, { role: 'staging' });

  const directory = mkdtempSync(join(tmpdir(), 'arkpedia-shared-preview-config-'));
  try {
    const config = join(directory, 'wrangler.json');
    writeFileSync(config, JSON.stringify(sharedPreviewConfig()), { mode: 0o600 });
    execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), 'deploy',
      '--config', config, '--keep-vars', '--message', `Shared Preview ${source}`], { stdio: 'inherit' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) publish(process.env.SOURCE);
