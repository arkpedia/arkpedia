// Fixed-target adapter for the existing migration pilot. No DNS, D1 SQL,
// secret writes, resource creation, edge/relay or content-pointer operations.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { latestWorkerVersion, providerEnvironment } from './worker-provider-utils.mjs';
import { releaseMessage, releaseReceipt } from './staged-release.mjs';
import { verifyStaticUpload } from './static-asset-integrity.mjs';

export const PILOT = Object.freeze({
  worker: 'arkpedia', origin: 'https://www.arkpedia.net',
  legacyAuthOrigin: 'https://arkpedia-cf.mocchibird.com',
  database: 'f7daff77-8e8f-4ec2-998b-97fb6e4b948f', queue: 'e4eebd64c01f4b36be846adc609deeed',
  legacyVersion: '066ea33d-f48e-4fd3-b4dd-278957420bb4',
  legacySource: 'de829d1eac0e1dc0efc17866e680b447650434df',
  legacyFingerprint: '9706f8b5408400b7a956445c70129773f73aeabe9fd9f8ba3049452100df5f2a',
});
// Observed authorized media-secret transfer, 2026-10-26. Cloudflare's secret-only
// versions replace the release message; its script etag matches checked version
// 56bdbefb-505a-40bb-89e0-5bd01e4e8c3a exactly. This is one immutable exception,
// not permission to accept arbitrary manual/secret-only deployments.
export const MEDIA_SECRET_UPDATE = Object.freeze({
  version: '9bfe3b14-1b5c-47b4-b75b-da94ddc99593',
  baseline: '56bdbefb-505a-40bb-89e0-5bd01e4e8c3a',
  etag: 'bc144f82252d84149fb4373f329c372b0b12e1a654f7806b34c65d3e8a943cfd',
  source: '8ee3f3dc7852991791bec6f3a2717d98d69f0594',
  fingerprint: 'ec5ff11e156fc580c52c60c0c623ee8ab2ee0b71294a091334a0a925fc4baf02',
});
// Public identifiers of the passkey-protected production Access application.
export const DASHBOARD_VARS = Object.freeze({
  ARKPEDIA_DASHBOARD_ORIGIN: 'https://admin.arkpedia.net',
  ARKPEDIA_DASHBOARD_ACCESS_ISSUER: 'https://mocchibird.cloudflareaccess.com',
  ARKPEDIA_DASHBOARD_ACCESS_AUD: 'eed7b63a921dcb0b52565bcd1dabc11e6536e5e6558c6bbd9b4c2417388f2451',
});
const MEDIA_SECRETS = ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'YOUTUBE_API_KEY'];
const PATREON_SECRETS = ['PATREON_CAMPAIGN_ID', 'PATREON_CLIENT_ID', 'PATREON_CLIENT_SECRET', 'PATREON_CREATOR_ACCESS_TOKEN', 'PATREON_CREATOR_REFRESH_TOKEN'];
const CHECKS_APP_SECRET = 'ARKPEDIA_RELEASE_QUEUE_CHECKS_APP';
// Maintainer-authorized dashboard secret setup on 2026-11-13. The serving build
// still reports this checked source/fingerprint. The maintainer activated the corrected
// secret at 11:32 UTC; pin that serving version rather than the earlier saved draft.
// Pin this observed version and
// etag: dashboard updates replace release annotations, and other versions remain
// untrusted. This does not allow arbitrary future secret-only/manual deployments.
export const PATREON_SECRET_UPDATE = Object.freeze({
  version: '714bb157-01e6-4f3b-a948-f8f1e1e441cb',
  baseline: '147c7fa5-055e-4d50-bff8-7ca548f6cc2d',
  etag: '1cf9096c8b3157b622d0b8a17478df5820464086c0927b4926aa2f1cfb88c643',
  source: '1d4b17710faa5003502782a057ba0b1e7218bdc5',
  fingerprint: 'f7fd07d5b70c0b01fa4a5a3fead37357e4db8aa8c0cac6167159fe329ac77014',
});
// Exact serving version observed before the approved public-domain cutover.
export const PRE_CUTOVER_VERSION = 'd2514887-c0c3-4575-997a-45a8eaa8483b';
const SKIN_REFRESH_SECRET_UPDATE = Object.freeze({
  version: '8414bfba-5b86-4f67-b9a4-b5f8a6391e72',
  etag: '62885c771a10b2f376427bd36ec2445926175dc69cce7545a7156919222df0ea',
  source: 'b0aae3ee3a3b1b79ed6cfd5f8f42708d1a7b9ff1',
  fingerprint: '72f9531ae77ec006ad168bcd99979abd51eca0b5d5917b8ccb86c19d03a31420',
  checkRun: 46203739108, previousVersion: 'acc28f86-e89f-489a-9331-07ac3c7bdddc',
});
// Maintainer-authorized dashboard secret setup on 2026-12-07 for Admin →
// Maintenance → Story map refresh (ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN).
// Pin this exact observed version and etag so arbitrary dashboard/secret edits
// remain rejected.
export const CONTENT_REFRESH_SECRET_UPDATE = Object.freeze({
  version: '6986c188-cc3b-4620-8b65-af63743ed6ba',
  baseline: '142c4658-8436-4088-bc89-b02eba246e58',
  etag: '054d651ad47aebdb9525eca15eaa16ff7ed0901b31b1bfd6a9cb57d77f7a1dee',
  source: 'a8e4fb042f857ceff0c375ce226c1f52cb37165e',
  fingerprint: '9c537a7c4d7d64962fb1cbfe3334b87513871688b2901fe30ebf2d9b8296daf3',
  checkRun: 47830427886,
});
// This credential-only version retains the checked #505 module and binding names.
// Cloudflare truncated the credential annotation at 50 characters and replaced
// the release receipt. Retain the last deployed baseline recorded by v534.
export const QUEUE_CREDENTIAL_UPDATE = Object.freeze({
  version: '4322ebef-64e0-4c8e-9d56-3deb3cb67090',
  baseline: '42ae494c-d2dd-4cb8-921b-9d83b124fa08',
  etag: 'b4c98b52891e63c20587afc78f30217e6addca36ff207201441be4f490acb52e',
  source: '211eef29e288cda8f76375bd4d84b4b32832c56d',
  fingerprint: '7805b5f0d7ef25bd20534704402edec7f9cf934f7452abe6ec7c8e70a7d960c8',
  checkRun: 52276548697,
});
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const SHA = /^[a-f0-9]{40}$/;
const HASH = /^[a-f0-9]{64}$/;
const ACTIVATION_POLL_MS = 5_000;
const ACTIVATION_RETRIES = 24;
const requireValue = (value, message) => { if (!value) throw new Error(`Pilot provider refused: ${message}`); };
const config = fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url));
const wrangler = fileURLToPath(new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url));

export const pilotReleaseMessage = releaseMessage;

function releaseOwner(version) {
  if (version.id === QUEUE_CREDENTIAL_UPDATE.version) {
    requireValue(version.resources.script?.etag === QUEUE_CREDENTIAL_UPDATE.etag
      && version.annotations?.['workers/triggered_by'] === 'version_upload'
      && version.annotations?.['workers/message'] === 'Updated secret: ARKPEDIA_RELEASE_QUEUE_GITHUB_T...'
      && version.resources.bindings.some(binding => binding.name === 'ARKPEDIA_RELEASE_QUEUE_GITHUB_TOKEN' && binding.type === 'secret_text'),
    'release queue credential update code/provenance changed');
    return { source: QUEUE_CREDENTIAL_UPDATE.source, fingerprint: QUEUE_CREDENTIAL_UPDATE.fingerprint,
      checkRun: QUEUE_CREDENTIAL_UPDATE.checkRun, previousVersion: QUEUE_CREDENTIAL_UPDATE.baseline };
  }
  if (version.id === CONTENT_REFRESH_SECRET_UPDATE.version) {
    requireValue(version.resources.script?.etag === CONTENT_REFRESH_SECRET_UPDATE.etag
      && version.annotations?.['workers/triggered_by'] === 'version_upload'
      && version.annotations?.['workers/message'] === 'Add secret: ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN',
    'content-refresh secret update code/provenance changed');
    return { source: CONTENT_REFRESH_SECRET_UPDATE.source, fingerprint: CONTENT_REFRESH_SECRET_UPDATE.fingerprint,
      checkRun: CONTENT_REFRESH_SECRET_UPDATE.checkRun, previousVersion: CONTENT_REFRESH_SECRET_UPDATE.baseline };
  }
  if (version.id === SKIN_REFRESH_SECRET_UPDATE.version) {
    requireValue(version.resources.script?.etag === SKIN_REFRESH_SECRET_UPDATE.etag
      && version.annotations?.['workers/triggered_by'] === 'secret'
      && !version.annotations?.['workers/message'], 'Skin Planner refresh secret update code/provenance changed');
    return SKIN_REFRESH_SECRET_UPDATE;
  }
  if (version.id === PATREON_SECRET_UPDATE.version) {
    requireValue(version.resources.script?.etag === PATREON_SECRET_UPDATE.etag
      && version.annotations?.['workers/triggered_by'] === 'version_upload'
      && version.annotations?.['workers/message'] === 'Updated secret: PATREON_CREATOR_REFRESH_TOKEN', 'Patreon-secret update code/provenance changed');
    return { source: PATREON_SECRET_UPDATE.source, fingerprint: PATREON_SECRET_UPDATE.fingerprint,
      checkRun: 43382802217, previousVersion: PATREON_SECRET_UPDATE.baseline };
  }
  if (version.id === MEDIA_SECRET_UPDATE.version) {
    requireValue(version.resources.script?.etag === MEDIA_SECRET_UPDATE.etag
      && version.annotations?.['workers/triggered_by'] === 'secret'
      && !version.annotations?.['workers/message'], 'media-secret update code/provenance changed');
    return { source: MEDIA_SECRET_UPDATE.source, fingerprint: MEDIA_SECRET_UPDATE.fingerprint,
      checkRun: 40208662540, previousVersion: MEDIA_SECRET_UPDATE.baseline };
  }
  const owner = releaseReceipt(version.annotations?.['workers/message']);
  requireValue(owner, 'unrecognized pilot release owner');
  return owner;
}

export function assertPilotBindings(version, { requireDashboard = false } = {}) {
  requireValue(UUID.test(version?.id ?? '') && Array.isArray(version?.resources?.bindings), 'invalid version metadata');
  const bindings = version.resources.bindings;
  const legacy = version.id === PILOT.legacyVersion;
  const accounts = bindings.some(b => b.name === 'ARKPEDIA_ACCOUNTS_ENABLED');
  const patreon = bindings.some(b => PATREON_SECRETS.includes(b.name));
  const dashboard = requireDashboard || bindings.some(b => Object.hasOwn(DASHBOARD_VARS, b.name));
  const releaseQueue = dashboard && bindings.some(b => b.name === 'ARKPEDIA_RELEASE_QUEUE_GITHUB_TOKEN');
  const releaseSecrets = ['ARKPEDIA_RELEASE_REFRESH_SECRET', 'ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN', CHECKS_APP_SECRET, 'ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN']
    .filter(name => dashboard && bindings.some(binding => binding.name === name));
  const names = ['ARKPEDIA_ACCOUNTS_DB', 'ARKPEDIA_AUTH_URL', 'ASSETS', 'BETTER_AUTH_SECRET',
    'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET',
    'NEXT_CACHE_DO_QUEUE', 'NEXT_INC_CACHE_R2_BUCKET', 'WORKER_SELF_REFERENCE',
    ...(legacy || version.id === MEDIA_SECRET_UPDATE.baseline ? [] : MEDIA_SECRETS),
    ...(dashboard ? Object.keys(DASHBOARD_VARS) : []),
    ...(releaseQueue ? ['ARKPEDIA_RELEASE_QUEUE_GITHUB_TOKEN'] : []),
    ...releaseSecrets,
    ...(patreon && !legacy ? PATREON_SECRETS : []),
    ...(legacy ? [] : ['ARKPEDIA_CONTENT_CHANNEL', 'ARKPEDIA_DEPLOYMENT_ROLE']),
    ...(accounts ? ['ARKPEDIA_ACCOUNTS_ENABLED', 'ACCOUNT_TRAFFIC_LIMIT', 'ACCOUNT_IP_LIMIT'] : [])];
  requireValue(bindings.length === names.length && new Set(bindings.map(b => b.name)).size === names.length
    && bindings.every(b => names.includes(b.name)), 'unexpected pilot bindings');
  const binding = (name, type) => {
    const found = bindings.find(b => b.name === name);
    requireValue(found?.type === type, `missing preserved ${name} binding`);
    return found;
  };
  requireValue(binding('ARKPEDIA_ACCOUNTS_DB', 'd1').database_id === PILOT.database, 'account database changed');
  if (accounts) {
    requireValue(!legacy && binding('ARKPEDIA_ACCOUNTS_ENABLED', 'plain_text').text === '1', 'invalid account enablement');
    for (const [name, namespace, limit] of [['ACCOUNT_TRAFFIC_LIMIT', '2026110201', 6000], ['ACCOUNT_IP_LIMIT', '2026110202', 300]]) {
      const rate = binding(name, 'ratelimit');
      requireValue(String(rate.namespace_id) === namespace && rate.simple?.limit === limit && rate.simple?.period === 60, 'account request limits changed');
    }
  }
  if (dashboard) {
    for (const [name, value] of Object.entries(DASHBOARD_VARS)) {
      requireValue(binding(name, 'plain_text').text === value, `invalid dashboard configuration for ${name}`);
    }
  }
  const previousOrigin = [PILOT.legacyVersion, MEDIA_SECRET_UPDATE.baseline, MEDIA_SECRET_UPDATE.version, PRE_CUTOVER_VERSION].includes(version.id);
  requireValue(binding('ARKPEDIA_AUTH_URL', 'plain_text').text === (previousOrigin ? PILOT.legacyAuthOrigin : PILOT.origin), 'auth origin changed');
  for (const name of ['BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET']) {
    binding(name, 'secret_text');
  }
  if (!legacy && version.id !== MEDIA_SECRET_UPDATE.baseline) {
    for (const name of MEDIA_SECRETS) binding(name, 'secret_text');
  }
  if (patreon) for (const name of PATREON_SECRETS) binding(name, 'secret_text');
  if (releaseQueue) binding('ARKPEDIA_RELEASE_QUEUE_GITHUB_TOKEN', 'secret_text');
  for (const name of releaseSecrets) binding(name, 'secret_text');
  binding('ASSETS', 'assets');
  const queue = binding('NEXT_CACHE_DO_QUEUE', 'durable_object_namespace');
  requireValue(queue.namespace_id === PILOT.queue && queue.class_name === 'DOQueueHandler', 'queue changed');
  requireValue(binding('NEXT_INC_CACHE_R2_BUCKET', 'r2_bucket').bucket_name === 'arkpedia-opennext-cache', 'ISR cache changed');
  const self = binding('WORKER_SELF_REFERENCE', 'service');
  requireValue(self.service === PILOT.worker && self.environment === 'production', 'self-reference changed');
  requireValue(version.resources.script_runtime?.migration_tag === 'v1', 'queue migration history changed');
  if (!legacy) {
    requireValue(binding('ARKPEDIA_CONTENT_CHANNEL', 'plain_text').text === 'live'
      && binding('ARKPEDIA_DEPLOYMENT_ROLE', 'plain_text').text === 'production', 'main content/role changed');
    releaseOwner(version);
  }
  return version;
}

export async function readPilotIdentity(request = fetch) {
  const response = await request(`${PILOT.origin}/build-info.json`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000) });
  requireValue(response.status === 200 && response.body, 'pilot identity unavailable');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      requireValue(bytes <= 65_536, 'oversized pilot identity');
      chunks.push(chunk.value);
    }
  } finally { await reader.cancel(); }
  const build = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  requireValue(build.version === 1 && SHA.test(build.commit ?? '') && HASH.test(build.codeFingerprint ?? '')
    && build.dirty === false && build.contentSchema === 2 && build.deploymentRole === 'production'
    && ['live', 'dev-live'].includes(build.contentChannel), 'untrusted pilot identity');
  return build;
}

export function assertPilotIdentity(build, version) {
  const legacy = version.id === PILOT.legacyVersion;
  const owner = legacy ? { source: PILOT.legacySource, fingerprint: PILOT.legacyFingerprint }
    : releaseOwner(version);
  if (build.commit !== owner.source || build.codeFingerprint !== owner.fingerprint
    || build.contentChannel !== (legacy ? 'dev-live' : 'live')) {
    throw Object.assign(new Error('Pilot provider refused: public identity differs from provider owner'), { code: 'PILOT_IDENTITY_MISMATCH' });
  }
  return build;
}

export function createPilotProvider({ run = execFileSync, request = fetch, environment = process.env, allowLocalRecovery = false,
  verifyAssets = verifyStaticUpload, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const invoke = (args, { json = false, timeout = 120_000, captureStderr = false } = {}) => {
    const output = run(process.execPath, [wrangler, ...args, '--name', PILOT.worker, '--config', config,
      ...(json ? ['--json'] : [])], { encoding: 'utf8', env: providerEnvironment(environment), timeout, maxBuffer: 16_000_000,
      ...(captureStderr ? { stdio: ['ignore', 'pipe', 'pipe'] } : {}) });
    return json ? JSON.parse(output) : output;
  };
  const invokeWithSecrets = (args, secrets, message) => {
    const directory = mkdtempSync(join(tmpdir(), 'arkpedia-release-secret-'));
    try {
      const file = join(directory, 'secrets.json');
      writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
      return invoke([...args, '--secrets-file', file], { timeout: 300_000, captureStderr: true });
    } catch {
      throw Error(message);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  };
  const assertNoPublicVersionUrls = async () => {
    const response = await request('https://api.cloudflare.com/client/v4/accounts/1ff51c10571eaa9934bc451e1bfdb361/workers/scripts/arkpedia/subdomain', {
      headers: { Authorization: `Bearer ${environment.CLOUDFLARE_API_TOKEN}` }, redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    const { success, result } = await response.json();
    requireValue(response.ok && success && result?.previews_enabled === false, 'public production Version URLs must be disabled before staging');
  };
  const activeVersionId = () => latestWorkerVersion(invoke(['deployments', 'list'], { json: true }));
  const readVersion = id => {
    const version = invoke(['versions', 'view', id], { json: true });
    requireValue(version.id === id, 'provider returned another pilot version');
    return version;
  };
  const rawObserve = () => readVersion(activeVersionId());
  const observe = () => assertPilotBindings(rawObserve());
  const identity = version => readPilotIdentity(request).then(build => assertPilotIdentity(build, version));
  const health = async version => {
    assertPilotBindings(version);
    const build = await identity(version);
    for (const path of ['/', '/story', '/schedule', '/operators/Amiya', '/base']) {
      const response = await request(`${PILOT.origin}${path}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000) });
      await response.body?.cancel();
      requireValue(response.status === 200 && !/\bnoindex\b/i.test(response.headers.get('x-robots-tag') ?? ''), `unhealthy or noncanonical live route ${path}`);
    }
    const accounts = version.resources.bindings.some(b => b.name === 'ARKPEDIA_ACCOUNTS_ENABLED' && b.text === '1');
    const paths = ['/api/auth/get-session', '/api/cloud-account', '/api/account-profile',
      ...(accounts ? ['/api/community/sharing', '/api/community/supports?server=en', '/api/community/stats?server=en&operator=Amiya'] : [])];
    for (const path of paths) {
      const response = await request(`${PILOT.origin}${path}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000) });
      const body = await response.json().catch(() => undefined);
      const cache = response.headers.get('cache-control') ?? '';
      const privateCache = /\bno-store\b/i.test(cache) && /\bprivate\b/i.test(cache);
      if (!accounts) {
        requireValue(response.status === 503 && typeof body?.error === 'string' && privateCache, `exposed or cacheable live account route ${path}`);
      } else {
        const session = path === '/api/auth/get-session';
        const publicCommunity = path.startsWith('/api/community/supports?') || path.startsWith('/api/community/stats?');
        requireValue(response.status === (session || publicCommunity ? 200 : 401) && privateCache
          && (session ? body === null : body && typeof body === 'object'), `unhealthy or cacheable live account route ${path}`);
        if (path === '/api/cloud-account') requireValue(body.providers?.includes('google') && body.providers?.includes('discord'), 'production login providers unavailable');
      }
    }
    return { healthy: true, build };
  };
  const deploy = async owner => {
    const message = pilotReleaseMessage(owner);
    requireValue(environment.CLOUDFLARE_API_TOKEN, 'explicit Worker-scoped deployment credential required');
    requireValue(observe().id === owner.previousVersion, 'pilot changed before upload');
    verifyAssets(owner.source);
    const command = ['deploy', '--tag', `main-${owner.source.slice(0, 12)}`, '--message', message];
    const credential = environment.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN;
    const output = credential ? invokeWithSecrets(command, { ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN: credential },
      'Could not deploy the Worker with its Admin promotion binding.') : invoke(command, { timeout: 300_000 });
    const ids = [...output.matchAll(/^Current Version ID: ([a-f0-9-]+)\s*$/gm)].map(match => match[1]);
    requireValue(ids.length === 1 && UUID.test(ids[0]), 'deploy returned no unique provider version');
    const [expectedVersion] = ids;
    // The deployment list and the version-details endpoint can catch up at
    // different times. Only the baseline and the acknowledged version may appear.
    for (let attempt = 0; ; attempt++) {
      const activeId = activeVersionId();
      requireValue(activeId === owner.previousVersion || activeId === expectedVersion,
        `unexpected deployed pilot version ${activeId}; expected ${expectedVersion}`);
      if (activeId === expectedVersion) {
        let actual;
        try { actual = readVersion(expectedVersion); }
        catch (error) {
          // Wrangler reports Cloudflare's numeric API code on stderr. Only a
          // missing record for this exact just-deployed version can be delayed.
          if (!/\[code: 100146\]/.test(String(error.stderr ?? ''))) throw error;
        }
        if (actual) {
          assertPilotBindings(actual, { requireDashboard: true });
          requireValue(actual.annotations?.['workers/message'] === message, 'deployed pilot version/owner differs');
          requireValue(!credential || actual.resources.bindings.some(binding => binding.name === 'ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN'), 'release credential binding was not installed');
          return actual;
        }
      }
      if (attempt === ACTIVATION_RETRIES) {
        const detail = activeId === expectedVersion ? 'version metadata still unavailable' : `still observing ${activeId}`;
        throw Object.assign(new Error(`Cloudflare activation verification timed out for ${expectedVersion}; ${detail}`), {
          code: 'PILOT_ACTIVATION_UNCONFIRMED',
        });
      }
      await sleep(ACTIVATION_POLL_MS);
    }
  };
  const stage = async owner => {
    const message = pilotReleaseMessage(owner);
    requireValue(owner.reviewOrigin, 'missing private review deployment');
    requireValue(environment.CLOUDFLARE_API_TOKEN, 'explicit Worker-scoped deployment credential required');
    const previous = observe();
    requireValue(previous.id === owner.previousVersion, 'production changed before upload');
    await assertNoPublicVersionUrls();
    requireValue(previous.resources.bindings.some(binding => binding.name === 'ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN'), 'Admin promotion credential is missing from the deployed Worker');
    verifyAssets(owner.source);
    const upload = ['versions', 'upload', '--tag', `main-${owner.source.slice(0, 12)}`, '--message', message];
    const checksApp = environment[CHECKS_APP_SECRET];
    const output = checksApp ? invokeWithSecrets(upload, { [CHECKS_APP_SECRET]: checksApp },
      'Could not stage the Worker with its release Checks binding.') : invoke(upload, { timeout: 300_000 });
    const ids = [...output.matchAll(/^(?:Worker|Current) Version ID: ([a-f0-9-]+)\s*$/gm)].map(match => match[1]);
    requireValue(ids.length === 1 && UUID.test(ids[0]), 'upload returned no unique provider version');
    const version = assertPilotBindings(readVersion(ids[0]), { requireDashboard: true });
    requireValue(version.annotations?.['workers/message'] === message, 'uploaded version owner differs');
    const secretNames = version => version.resources.bindings.filter(binding => binding.type === 'secret_text').map(binding => binding.name).sort();
    const expectedSecrets = secretNames(previous);
    if (checksApp && !expectedSecrets.includes(CHECKS_APP_SECRET)) expectedSecrets.push(CHECKS_APP_SECRET);
    requireValue(JSON.stringify(expectedSecrets.sort()) === JSON.stringify(secretNames(version)), 'staged version would change production secrets');
    requireValue(activeVersionId() === owner.previousVersion, 'production changed during staging');
    return version;
  };
  // Recover even when upload succeeded but the deploy response was lost. Read raw
  // identity first: never roll back somebody else's change or guess its version.
  const recover = async (owner, expectedVersion) => {
    const message = pilotReleaseMessage(owner);
    requireValue(expectedVersion === undefined || UUID.test(expectedVersion), 'invalid expected recovery version');
    const current = rawObserve();
    requireValue(expectedVersion === undefined || current.id === expectedVersion, 'pilot changed before manual recovery');
    if (current.id === owner.previousVersion) return { action: 'unchanged' };
    requireValue(environment.CLOUDFLARE_API_TOKEN || allowLocalRecovery === true, 'explicit recovery credential required');
    requireValue(current.annotations?.['workers/message'] === message, 'pilot changed; automatic recovery would overwrite another owner');
    invoke(['rollback', owner.previousVersion, '--yes', '--message', 'Restore previous Arkpedia pilot after failed owned release']);
    const restored = observe();
    requireValue(restored.id === owner.previousVersion, 'previous pilot version was not restored');
    await health(restored);
    return { action: 'rolled-back', version: restored.id };
  };
  const owner = version => {
    assertPilotBindings(version);
    return version.id === PILOT.legacyVersion ? null : releaseOwner(version);
  };
  return { observe, activeVersionId, identity, health, deploy, stage, recover, owner };
}
