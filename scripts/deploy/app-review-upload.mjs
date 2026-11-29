import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { providerEnvironment } from './worker-provider-utils.mjs';
import { releaseReviewOrigin, WORKER_VERSION } from './staged-release.mjs';
import { REVIEW_COOKIE, reviewKey, signReview } from './app-review-session.mjs';

const REVIEW_WORKER = 'release-review-arkpedia';

export function appReviewConfig() {
  const config = JSON.parse(readFileSync('wrangler.preview.jsonc', 'utf8').replace(/^\/\/.*$/gm, ''));
  return {
    ...config,
    name: REVIEW_WORKER,
    workers_dev: false,
    preview_urls: true,
    main: resolve('scripts/deploy/app-review-worker.mjs'),
    assets: { ...config.assets, directory: resolve(config.assets.directory), run_worker_first: true },
    // Deliberately omit DBs, service bindings, secrets and account enablement.
    previews: {
      vars: { ARKPEDIA_CONTENT_CHANNEL: 'live', ARKPEDIA_DEPLOYMENT_ROLE: 'staging' },
      r2_buckets: config.previews.r2_buckets,
      durable_objects: config.previews.durable_objects,
    },
  };
}

export async function uploadAppReview(source, { environment = process.env, run = execFileSync, request = fetch } = {}) {
  if (!environment.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN) throw Error('Private review requires the scoped release token in the checked build owner.');
  const directory = mkdtempSync(join(tmpdir(), 'arkpedia-release-review-'));
  try {
    const file = join(directory, 'wrangler.json');
    writeFileSync(file, JSON.stringify(appReviewConfig()));
    const secrets = join(directory, 'review-secrets.json');
    const key = reviewKey(environment.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN, source);
    writeFileSync(secrets, JSON.stringify({ ARKPEDIA_APP_REVIEW_KEY: key }), { mode: 0o600 });
    const name = 'release-' + source.slice(0, 12);
    const output = join(directory, 'wrangler-output.jsonl');
    // Wrangler can log asset progress on stdout even with --json.
    run(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), 'preview',
      '--config', file, '--worker-name', REVIEW_WORKER, '--name', name, '--ignore-base-config', '--secrets-file', secrets, '--json'], {
      encoding: 'utf8', env: { ...providerEnvironment(environment), WRANGLER_OUTPUT_FILE_PATH: output },
      timeout: 300_000, maxBuffer: 8_000_000,
    });
    const receipts = readFileSync(output, 'utf8').trim().split('\n').map(line => JSON.parse(line))
      .filter(entry => entry.type === 'preview' && entry.version === 1);
    const [receipt] = receipts;
    const origin = receipt?.deployment_urls?.find(releaseReviewOrigin);
    if (receipts.length !== 1 || receipt.worker_name !== REVIEW_WORKER || receipt.preview_name !== name
      || !WORKER_VERSION.test(receipt.deployment_id) || !origin || receipt.preview_urls?.includes(origin)) {
      throw Error('Cloudflare did not return an immutable review deployment.');
    }
    const anonymous = await request(origin + '/build-info.json', { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    await anonymous.body?.cancel();
    if (anonymous.status !== 403) throw Error('The immutable review URL did not block anonymous access.');
    const session = await signReview(key, origin, 'session', '/', 60);
    const authenticated = await request(origin + '/build-info.json', { redirect: 'manual',
      signal: AbortSignal.timeout(10_000), headers: { cookie: `${REVIEW_COOKIE}=${session}` } });
    const build = await authenticated.json().catch(() => null);
    if (!authenticated.ok || build?.commit !== source || build.dirty !== false) {
      throw Error('The authenticated review could not serve the checked build assets.');
    }
    return origin;
  } finally { rmSync(directory, { recursive: true, force: true }); }
}
