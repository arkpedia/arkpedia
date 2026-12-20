import { ApiMetrics, errorClass } from '@/lib/server/apiMetrics';
import type { CommunityRankings, CommunityRosterRankings } from './rankings';

interface ObjectBody { etag: string; text(): Promise<string> }
interface Condition { etagMatches?: string; etagDoesNotMatch?: string }
export interface RankingBucket {
  get(key: string): Promise<ObjectBody | null>;
  put(key: string, value: string, options?: { onlyIf: Condition }): Promise<{etag: string} | null>;
}
type Roster = CommunityRosterRankings & { rosterProgressReady?: true };
interface Kept<T> { stamp: string; builtAt: number; expires: number; result: T; rosterRetryAt?: number }
interface Envelope<T> {
  kept?: Kept<T>;
  lease?: { expires: number; nonce: string; stamp: string };
  retry?: { stamp: string; until: number };
}
interface Options<T> {
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  forceRefresh?: boolean;
  background?: (work: Promise<unknown>) => void;
  upgradeRoster?: (previous: T, metric?: ApiMetrics) => Promise<T>;
  verifyConsent?: () => Promise<void>;
  metric?: ApiMetrics;
}
type Load<T> = (metric?: ApiMetrics) => Promise<T>;
export const RANKING_SNAPSHOT_DAY = 86_400_000;
const MAX_AGE = 2 * RANKING_SNAPSHOT_DAY, LEASE = 120_000, RETRY = 30_000;

export class RankingBusy extends Error {
  constructor(readonly retryAfter: number, overloaded = false) {
    super(overloaded ? 'D1 overloaded. Ranking refresh deferred.' : 'Community ranking refresh is busy. Please retry shortly.');
  }
}

export class RankingConsentChanged extends Error {
  readonly code = 'COMMUNITY_CONSENT_CHANGED';
  constructor() { super('Community statistics consent changed during refresh.'); }
}

const objectKey = (key: string) => `community-rankings/v2/${key}`;

async function read<T>(bucket: RankingBucket, key: string, stamp: string, metric?: ApiMetrics) {
  metric?.phase('r2.snapshot');
  const object = await bucket.get(objectKey(key));
  const envelope: Envelope<T> = object ? JSON.parse(await object.text()) : {};
  // The D1 removal revision only increases. Even an expired lease or retry
  // proves a captured revision is obsolete. Check before selecting a result
  // or moving to another slot where an old roster may still look fresh.
  if ([envelope.kept, envelope.lease, envelope.retry].some(row => Number(row?.stamp) > Number(stamp))) {
    if (metric) metric.reason = 'consent';
    throw new RankingConsentChanged();
  }
  return { object, envelope };
}

function recent<T>(kept: Kept<T> | undefined, stamp: string, now: number) {
  return kept?.stamp === stamp && now - kept.builtAt < MAX_AGE ? kept : undefined;
}

/** Prefer the daily job's complete result. On a miss keep the roster lease and
 * result separate. Even stale fallback data in that slot contains no replays. */
export async function sharedRosterResult(bucket: RankingBucket, key: string, stamp: string, load: Load<Roster>, options: Options<Roster>) {
  const { envelope } = await read<CommunityRankings>(bucket, key, stamp, options.metric);
  const now = (options.now ?? Date.now)();
  const full = recent(envelope.kept, stamp, now);
  const prior = full && { ...full, result: {
    contributors: full.result.contributors, roster: full.result.roster, rosterProgressReady: full.result.rosterProgressReady,
  } };
  if (prior?.result.rosterProgressReady && prior.expires > now) {
    if (options.metric) options.metric.outcome = 'hit';
    return prior.result;
  }
  return sharedSnapshot<Roster>(bucket, 'roster-' + key, stamp, load, { ...options, upgradeRoster: (_, metric) => load(metric) }, prior);
}

export function sharedRankingResult(bucket: RankingBucket, key: string, stamp: string, load: Load<CommunityRankings>, options: Options<CommunityRankings> = {}) {
  return sharedSnapshot(bucket, key, stamp, load, options);
}

/** The consent epoch, lease and anonymous result share a conditional R2 object.
 * A new epoch supersedes any older lease, including its retry window. */
async function sharedSnapshot<T extends Roster>(bucket: RankingBucket, key: string, stamp: string, load: Load<T>, {
  now = Date.now, wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
  forceRefresh = false, background, upgradeRoster, verifyConsent, metric,
}: Options<T>, prior?: Kept<T>): Promise<T> {
  const deadline = now() + 35_000;
  async function verify(trace?: ApiMetrics) {
    if (!verifyConsent) return;
    trace?.phase('d1.consent');
    await verifyConsent();
  }
  const write = async (value: Envelope<T>, onlyIf: Condition, trace?: ApiMetrics, releasing = false) => {
    const body = JSON.stringify(value);
    for (let attempt = 0; ; attempt++) {
      // A removal can also happen during a per-key write throttle. Never
      // publish or return an old aggregate after waiting for the retry.
      if (attempt && !releasing) await verify(trace);
      trace?.phase(value.lease ? 'r2.lease' : 'r2.publish');
      try { return await bucket.put(objectKey(key), body, { onlyIf }); }
      catch (error) {
        if (/\b(412|10031)\b|PreconditionFailed/i.test(String(error))) return null;
        if (attempt >= 3 || errorClass(error) !== 'throttled') throw error;
        // R2 throttles back-to-back writes. Retry the conditional write only.
        if (trace) trace.retries++;
        await wait(1_100);
      }
    }
  };
  let waits = 0;
  function checkDeadline() {
    if (now() < deadline && waits < 32) return;
    if (metric) metric.outcome = 'busy';
    throw new RankingBusy(5);
  }
  async function pause() {
    checkDeadline();
    if (metric) metric.reason = 'leased';
    metric?.phase('r2.wait');
    const cap = Math.min(2_500, 200 * 2 ** waits++);
    await wait(Math.min(deadline - now(), Math.round(cap * (0.75 + Math.random() * 0.25))));
  }
  for (;;) {
    const { object, envelope } = await read<T>(bucket, key, stamp, metric);
    const { kept, lease, retry } = envelope;
    const valid = recent(kept, stamp, now()) ?? recent(prior, stamp, now());
    const upgrade = valid && !forceRefresh && upgradeRoster && !valid.result.rosterProgressReady;
    const active = lease?.stamp === stamp && lease.expires > now();
    if (valid && !forceRefresh && (upgrade ? (valid.rosterRetryAt ?? 0) > now() : valid.expires > now() || active)) {
      if (waits) await verify(metric);
      if (metric) {
        metric.outcome = valid.expires > now() ? 'hit' : 'stale';
        if (active) metric.reason = 'leased';
      }
      return valid.result;
    }
    if (!valid && !forceRefresh && retry?.stamp === stamp && retry.until > now()) {
      if (metric) { metric.outcome = 'deferred'; metric.reason = 'overload'; }
      throw new RankingBusy(Math.max(1, Math.min(30, Math.ceil((retry.until - now()) / 1000))), true);
    }
    if (active) { await pause(); continue; }
    checkDeadline();
    if (metric) metric.reason = forceRefresh ? 'force' : upgrade ? 'legacy' : valid ? 'expired'
      : kept ? (kept.stamp === stamp ? 'expired' : 'consent') : 'empty';
    // A waiter may have been overtaken by a withdrawal while the owner worked.
    if (waits) await verify(metric);
    const owner = await write({ ...envelope, lease: { expires: now() + LEASE, nonce: crypto.randomUUID(), stamp } },
      object ? { etagMatches: object.etag } : { etagDoesNotMatch: '*' }, metric);
    if (!owner) { await pause(); continue; }
    const condition = { etagMatches: owner.etag };
    const refresh = async (foreground: boolean) => {
      const trace = metric && new ApiMetrics('ranking-refresh', 'GET');
      if (trace) { trace.scope = metric?.scope; trace.reason = metric?.reason; }
      let settled = false, status = 503;
      async function publish(next: Kept<T>) {
        const written = await write({ kept: next }, condition, trace);
        settled = true;
        // A successor can supersede this lease during the conditional write,
        // including when we were keeping a fallback after a failed refresh.
        if (!written) {
          await verify(trace);
          await read<T>(bucket, key, stamp, trace);
        }
      }
      try {
        let result: T;
        try {
          result = upgrade ? await upgradeRoster(valid.result, trace) : await load(trace);
        } catch (error) {
          if (valid || errorClass(error) !== 'd1-overload') throw error;
          // Hold the same lease for a single retry after D1's resource window.
          if (trace) { trace.retries++; trace.phase('d1.backoff'); }
          await wait(10_100);
          await verify(trace);
          try { result = await load(trace); }
          catch (second) {
            if (errorClass(second) !== 'd1-overload') throw second;
            trace?.failed(second);
            await write({ retry: { stamp, until: now() + RETRY } }, condition, trace);
            settled = true;
            throw new RankingBusy(RETRY / 1000, true);
          }
        }
        await verify(trace);
        const builtAt = now();
        // Upgrading legacy roster fields never extends the age of replay data.
        const next = upgrade && valid === kept ? { stamp, builtAt: valid.builtAt, expires: valid.expires, result }
          : { stamp, builtAt, expires: builtAt + RANKING_SNAPSHOT_DAY, result };
        await publish(next);
        status = 200;
        return result;
      } catch (error) {
        trace?.failed(error);
        if (settled || errorClass(error) === 'consent-changed' || !valid || now() - valid.builtAt >= MAX_AGE) throw error;
        // Do not return stale data on an unverified or withdrawn consent epoch.
        await verify(trace);
        const fallback = upgrade ? { ...valid, rosterRetryAt: now() + 300_000 }
          : { ...valid, expires: Math.min(now() + 300_000, valid.builtAt + MAX_AGE) };
        await publish(fallback);
        if (forceRefresh) throw error;
        if (trace) trace.outcome = 'fallback';
        status = 200;
        return valid.result;
      } finally {
        // An expired owner must not release a successor's lease.
        try { if (!settled) await write({ kept }, condition, trace, true); }
        finally {
          if (foreground && trace) metric?.includeRefresh(trace);
          trace?.finish(status);
        }
      }
    };
    if (valid && background && !forceRefresh && !upgrade) {
      if (metric) metric.outcome = 'stale';
      background(refresh(false).catch(() => undefined));
      return valid.result;
    }
    if (metric) metric.outcome = forceRefresh ? 'forced' : 'miss';
    metric?.phase('app.refresh');
    return refresh(true);
  }
}
