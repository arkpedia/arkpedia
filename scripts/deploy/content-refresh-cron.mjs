export const PROPAGATION_WAIT_MS = 290_000;
export const STATE_KEY = 'release-refresh/state.json';

const DEFAULT_ORIGIN = 'https://raw.githubusercontent.com/arkpedia/arkpedia-data';
const CHANNEL = /^[a-z0-9][a-z0-9-]*$/;
const SHA = /^[a-f0-9]{64}$/;

/**
 * Checks whether the published content release pointer has moved since the last
 * refresh recorded in R2, waits out raw.githubusercontent's CDN cache + server
 * REFRESH_MS (~5 min) on a 5-minute cron, and triggers `/api/release-refresh`.
 */
export async function refreshChangedRelease(env, {
  appFetch,
  fetchImpl = globalThis.fetch,
  now = Date.now,
} = {}) {
  if (!env?.ARKPEDIA_RELEASE_REFRESH_SECRET || !env?.NEXT_INC_CACHE_R2_BUCKET) {
    return { action: 'disabled' };
  }

  const channel = env.ARKPEDIA_CONTENT_CHANNEL || 'live';
  if (!CHANNEL.test(channel)) throw new Error(`Invalid content channel: ${channel}`);
  const origin = (env.ARKPEDIA_CONTENT_URL || DEFAULT_ORIGIN).replace(/\/$/, '');
  const pointerUrl = `${origin}/${channel}/current.json`;

  const pointerRes = await fetchImpl(pointerUrl, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!pointerRes.ok) throw new Error(`Content pointer HTTP ${pointerRes.status}`);

  const pointer = await pointerRes.json();
  if (!SHA.test(pointer?.release ?? '')) {
    throw new Error('Content pointer missing valid release SHA');
  }

  const bucket = env.NEXT_INC_CACHE_R2_BUCKET;
  let state = null;
  const existing = await bucket.get(STATE_KEY);
  if (existing) {
    try {
      state = JSON.parse(await existing.text());
    } catch {
      state = null;
    }
  }

  if (state?.release === pointer.release && state.refreshed === true) {
    return { action: 'unchanged', release: pointer.release };
  }

  if (state?.release !== pointer.release) {
    await bucket.put(
      STATE_KEY,
      JSON.stringify({ release: pointer.release, seenAt: now(), refreshed: false }),
      { httpMetadata: { contentType: 'application/json' } },
    );
    return { action: 'queued', release: pointer.release };
  }

  if (now() - Number(state.seenAt) < PROPAGATION_WAIT_MS) {
    return { action: 'waiting', release: pointer.release };
  }

  const response = await appFetch(new Request('https://www.arkpedia.net/api/release-refresh', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.ARKPEDIA_RELEASE_REFRESH_SECRET}` },
  }));
  if (!response.ok) {
    throw new Error(`Content release cron revalidation failed (${response.status})`);
  }

  await bucket.put(
    STATE_KEY,
    JSON.stringify({
      release: pointer.release,
      seenAt: state.seenAt,
      refreshed: true,
      refreshedAt: now(),
    }),
    { httpMetadata: { contentType: 'application/json' } },
  );
  return { action: 'refreshed', release: pointer.release };
}
