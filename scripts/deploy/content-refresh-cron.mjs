import { readRefreshState, updateRefreshState } from '../../lib/cloudflare/refreshState.mjs';
export { STATE_KEY } from '../../lib/cloudflare/refreshState.mjs';

export const PROPAGATION_WAIT_MS = 290_000;

const DEFAULT_ORIGIN = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data';
const CHANNEL = /^[a-z0-9][a-z0-9-]*$/;
const SHA = /^[a-f0-9]{64}$/;
const endpoint = 'https://www.arkpedia.net/api/release-refresh';

/** The API only accepts server-owned route groups. The caller checks the
 * shared receipt too, since an HTTP success alone says nothing about R2. */
export async function refreshChangedRelease(env, {
  appFetch,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  build = process.env.NEXT_BUILD_ID,
} = {}) {
  if (!env?.ARKPEDIA_RELEASE_REFRESH_SECRET || !env?.NEXT_INC_CACHE_R2_BUCKET) return { action: 'disabled' };
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(build ?? '')) throw Error('Missing refresh build');
  const channel = env.ARKPEDIA_CONTENT_CHANNEL || 'live';
  if (!CHANNEL.test(channel)) throw new Error(`Invalid content channel: ${channel}`);
  const origin = (env.ARKPEDIA_CONTENT_URL || DEFAULT_ORIGIN).replace(/\/$/, '');
  const bucket = env.NEXT_INC_CACHE_R2_BUCKET;
  const { state } = await readRefreshState(bucket);
  const auth = { Authorization: `Bearer ${env.ARKPEDIA_RELEASE_REFRESH_SECRET}` };

  // Recover an interrupted noon or Admin publication independently of the
  // content pointer. A newer approval supersedes this retry by its ID.
  if (state.planner && now() - state.planner.at >= 120_000) {
    try {
      const response = await appFetch(new Request(`${endpoint}?scope=skin-planner`, {
        method: 'POST', headers: { ...auth, 'x-arkpedia-planner-retry': state.planner.id },
      }));
      if (!response.ok) throw Error('Planner refresh incomplete');
    } catch {
      console.warn('Planner refresh pending for the next cron tick');
    }
  }

  const pointerRes = await fetchImpl(`${origin}/${channel}/current.json`, {
    cache: 'no-store', signal: AbortSignal.timeout(15_000),
  });
  if (!pointerRes.ok) throw new Error(`Content pointer HTTP ${pointerRes.status}`);
  const { release } = await pointerRes.json();
  if (!SHA.test(release ?? '')) throw new Error('Content pointer missing valid release SHA');

  if (state.release !== release || state.build !== build || !Number.isSafeInteger(state.seenAt)) {
    await updateRefreshState(bucket, current => {
      // Don't let a delayed pointer read displace a newer observation.
      if (current.seenAt !== state.seenAt || current.release !== state.release || current.build !== state.build) return;
      return { ...current, release, build, seenAt: now(), refreshed: false, refreshedAt: undefined };
    });
    return { action: 'queued', release };
  }
  if (state.refreshed === true) return { action: 'unchanged', release };
  if (now() - state.seenAt < PROPAGATION_WAIT_MS) return { action: 'waiting', release };

  const response = await appFetch(new Request(endpoint, {
    method: 'POST',
    headers: { ...auth, 'x-arkpedia-release': release, 'x-arkpedia-sweep': String(state.seenAt) },
  }));
  if (!response.ok) throw new Error(`Content release cron revalidation failed (${response.status})`);
  const { state: receipt } = await readRefreshState(bucket);
  if (receipt.build !== build || receipt.release !== release || receipt.seenAt !== state.seenAt || receipt.refreshed !== true) {
    throw Error('Missing completed content refresh receipt');
  }
  return { action: 'refreshed', release };
}
