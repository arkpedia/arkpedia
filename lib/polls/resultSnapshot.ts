import type { D1Database } from '@cloudflare/workers-types';
import { ApiMetrics } from '@/lib/server/apiMetrics';
import { SKIN_RATING_POLL_ID } from './skin-ratings';
import { ENDFIELD_BALLOT_ID } from './endfield';

export const FRESH_MS = 300_000;
export const LEASE_MS = 20_000;
export const MAX_AGE_MS = 900_000;
type Snapshot = { payload: string | null; refreshedAt: number; leaseUntil: number };

/** Share the public projection across Worker isolates. Keep the lease on failure
 * so an unavailable database does not receive a new aggregate scan per request. */
export async function pollResultSnapshot<T>(db: D1Database, poll: string, compute: () => Promise<T>, now = Date.now): Promise<T> {
  const read = () => db.prepare('SELECT payload,refreshedAt,leaseUntil FROM poll_result_snapshot WHERE poll=?').bind(poll).first<Snapshot>();
  const time = now();
  const snapshot = await read();
  const previous = snapshot?.payload && snapshot.refreshedAt > time - MAX_AGE_MS ? JSON.parse(snapshot.payload) as T : undefined;
  if (previous !== undefined && snapshot && snapshot.refreshedAt > time - FRESH_MS) return previous;

  const deadline = time + LEASE_MS;
  if ((!snapshot || snapshot.leaseUntil <= time) && await db.prepare(`INSERT INTO poll_result_snapshot(poll,leaseUntil) VALUES(?,?)
    ON CONFLICT(poll) DO UPDATE SET leaseUntil=excluded.leaseUntil
    WHERE leaseUntil<=? AND refreshedAt<=? RETURNING leaseUntil`)
    .bind(poll, deadline, time, time - FRESH_MS).first()) {
    // Measure how often a fresh scan changes the public projection before
    // considering longer reuse. Never log the poll key or payload.
    const metric = new ApiMetrics(poll === SKIN_RATING_POLL_ID ? 'skin-results'
      : poll === ENDFIELD_BALLOT_ID ? 'endfield-results' : 'pull-results', 'GET');
    let status = 200;
    try {
      metric.phase('d1.aggregate');
      const result = await compute();
      const payload = JSON.stringify(result);
      metric.phase('d1.write');
      await db.prepare('UPDATE poll_result_snapshot SET payload=?,refreshedAt=?,leaseUntil=0 WHERE poll=? AND leaseUntil=?')
        .bind(payload, time, poll, deadline).run();
      metric.outcome = !snapshot?.payload ? 'initial' : snapshot.payload === payload ? 'unchanged' : 'changed';
      return result;
    } catch (error) {
      metric.failed(error);
      if (previous === undefined) { status = 503; throw error; }
      metric.outcome = 'fallback';
    } finally { metric.finish(status); }
  }
  if (previous !== undefined) return previous;

  // Concurrent readers of the first snapshot briefly wait for its publisher.
  for (const delay of [100, 250, 500]) {
    await new Promise(resolve => setTimeout(resolve, delay));
    const published = await read();
    if (published?.payload && published.refreshedAt > now() - MAX_AGE_MS) return JSON.parse(published.payload) as T;
  }
  throw Error('Poll results are temporarily unavailable.');
}
