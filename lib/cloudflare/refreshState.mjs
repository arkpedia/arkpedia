// One R2 object per site. Older edge versions understand release/refreshed.
// The cron, Zurich noon task and Admin requests can all finish concurrently.
export const STATE_KEY = 'release-refresh/state.json';

export async function readRefreshState(bucket) {
  const object = await bucket.get(STATE_KEY);
  if (!object) return { state: {}, etag: null };
  const text = await object.text();
  let state;
  try { state = JSON.parse(text); } catch { /* A broken legacy record can be replaced by ETag. */ }
  if (state?.version && state.version !== 2) throw Error('Unknown refresh record version');
  return { state: state && typeof state === 'object' && !Array.isArray(state) ? state : {}, etag: object.etag };
}

/** Reapply only this job's changes after a competing writer wins. A cancelled
 * or failed write leaves the previous receipt intact for the next tick. */
export async function updateRefreshState(bucket, change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { state, etag } = await readRefreshState(bucket);
    const next = change(state);
    if (!next) return state;
    try {
      const result = await bucket.put(STATE_KEY, JSON.stringify({ ...next, version: 2 }), {
        onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' },
        httpMetadata: { contentType: 'application/json' },
      });
      if (result) return next;
    } catch (error) {
      // R2 limits writes to the same key. Wait out its one-second window,
      // then merge again against a fresh ETag rather than replaying bytes.
      if (attempt === 4 || !/429|too many requests|rate limit/i.test(String(error))) throw error;
      await new Promise(resolve => setTimeout(resolve, 1100 + Math.random() * 400));
    }
  }
  throw Error('Concurrent refresh record updates');
}
