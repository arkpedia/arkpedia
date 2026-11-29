import { releaseReceipt, WORKER_VERSION } from '../../scripts/deploy/staged-release.mjs';
import { LIVE_ORIGIN, type ReleaseEntry } from './types';

const worker = 'https://api.cloudflare.com/client/v4/accounts/1ff51c10571eaa9934bc451e1bfdb361/workers/scripts/arkpedia';
interface WorkerVersion { id: string; annotations?: Record<string, string> }
interface Deployment { created_on: string; versions: { version_id: string; percentage: number }[] }

export class ReleaseProviderError extends Error {
  constructor(readonly status: number) { super('Cloudflare did not confirm the release action.'); }
}

export function cloudflareReleases(token: string, request: typeof fetch = fetch) {
  async function provider<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const response = await request(worker + path, {
      method, body: body && JSON.stringify(body), redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12_000),
      headers: { authorization: 'Bearer ' + token, ...(body && { 'content-type': 'application/json' }) },
    });
    if (!response.ok) throw new ReleaseProviderError(response.status);
    const data = await response.json() as { success: boolean; result: T };
    if (!data.success) throw new ReleaseProviderError(response.status);
    return data.result;
  }

  async function active() {
    const { deployments } = await provider<{ deployments: Deployment[] }>('/deployments');
    const [latest, prior] = [...deployments].sort((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on));
    if (!latest || !Number.isFinite(Date.parse(latest.created_on)) || latest.created_on === prior?.created_on
      || latest.versions.length !== 1 || latest.versions[0].percentage !== 100 || !WORKER_VERSION.test(latest.versions[0].version_id)) {
      throw Error('Could not verify the active Cloudflare version.');
    }
    return latest.versions[0].version_id;
  }

  async function receipt(id: string) {
    if (!WORKER_VERSION.test(id)) throw Error('Invalid Cloudflare version.');
    const version = await provider<WorkerVersion>('/versions/' + id);
    if (version.id !== id) throw Error('The uploaded Cloudflare version changed.');
    return releaseReceipt(version.annotations?.['workers/message']);
  }

  async function current(source: string, checkRun: number) {
    const { items } = await provider<{ items: WorkerVersion[] }>('/versions?deployable=true');
    const baseline = await active();
    for (const version of items.toReversed()) {
      if (version.id === baseline || !WORKER_VERSION.test(version.id)) continue;
      const owner = releaseReceipt(version.annotations?.['workers/message']);
      if (owner?.source !== source || owner.checkRun !== checkRun || owner.previousVersion !== baseline || !owner.reviewOrigin) continue;
      return { ...owner, version: version.id, reviewOrigin: owner.reviewOrigin };
    }
    return null;
  }

  async function activate(version: string, previous: string) {
    if (!WORKER_VERSION.test(version) || !WORKER_VERSION.test(previous) || await active() !== previous) {
      throw new ReleaseProviderError(409);
    }
    const result = await provider<Deployment>('/deployments', 'POST', {
      strategy: 'percentage', versions: [{ version_id: version, percentage: 100 }],
    });
    if (result.versions.length !== 1 || result.versions[0].version_id !== version || result.versions[0].percentage !== 100) {
      throw Error('Cloudflare acknowledged a different deployment.');
    }
  }

  async function verify(entry: ReleaseEntry): Promise<'pending' | 'success' | 'failed'> {
    if (!entry.version) return 'failed';
    const owner = await receipt(entry.version);
    if (!owner || owner.source !== entry.source || owner.fingerprint !== entry.fingerprint || owner.reviewOrigin !== entry.reviewOrigin) return 'failed';
    const live = await active();
    const waiting = !entry.updatedAt || Date.now() - entry.updatedAt < 120_000;
    if (live !== entry.version) return live === owner.previousVersion && waiting ? 'pending' : 'failed';
    const read = (path: string) => request(LIVE_ORIGIN + path, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    const identity = await read('/build-info.json');
    const build = await identity.json().catch(() => null) as { version?: number; contentChannel?: string; contentSchema?: number; commit?: string; codeFingerprint?: string; deploymentRole?: string; dirty?: boolean } | null;
    if (build?.commit !== owner.source && waiting) return 'pending';
    const valid = identity.ok && build?.commit === owner.source && build.codeFingerprint === owner.fingerprint
      && build.deploymentRole === 'production' && build.dirty === false && build.version === 1 && build.contentChannel === 'live' && build.contentSchema === 2;
    const publicPages = valid && await Promise.all(['/', '/schedule', '/story', '/base'].map(async path => {
      const response = await read(path);
      await response.body?.cancel();
      return response.status === 200 && !/\bnoindex\b/i.test(response.headers.get('x-robots-tag') ?? '');
    }));
    const privateAccounts = valid && await Promise.all(['/api/auth/get-session', '/api/cloud-account', '/api/account-profile'].map(async (path, index) => {
      const response = await read(path);
      const cache = response.headers.get('cache-control') ?? '';
      const value = await response.json().catch(() => undefined);
      return /\bno-store\b/i.test(cache) && /\bprivate\b/i.test(cache) && (index === 0
        ? response.status === 200 && value === null
        : response.status === 401 && typeof value?.error === 'string');
    }));
    if (!publicPages || publicPages.includes(false) || !privateAccounts || privateAccounts.includes(false)) {
      await activate(owner.previousVersion, entry.version);
      return 'failed';
    }
    return await active() === entry.version ? 'success' : 'failed';
  }

  return { current, active, activate, verify };
}
