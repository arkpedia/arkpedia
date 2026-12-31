import type { D1Database } from '@cloudflare/workers-types';
import { observedPage, pageReadContext } from '@/lib/cloudflare/pageRoutes';
import { dashboardEnv } from '@/lib/dashboard/access';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { publishedEvents } from '@/lib/events/releasedEventWindows';
import type { Skin } from '@/lib/skins/skinTypes';
import type { PlannedSkin } from '@/lib/pulls/skins';
import { projectedCnShops } from './compile';
import { nextZurichNoon, reviewStatus, type ShopReviewAction, type ShopReviewCandidate } from './model';

interface ReviewRow {
  candidate_id: string | null;
  publish_at: number | null;
  held: number;
  live_id: string | null;
  live_payload: string | null;
}

export async function candidateForReview() {
  const release = await loadRelease();
  if (!release) return { candidate: null, readyAt: 0 };
  const props = await readPageProps(release, '/skin-planner');
  return {
    candidate: (props?.cnShopReview as ShopReviewCandidate | undefined) ?? null,
    readyAt: Date.parse(release.manifest.generatedAt),
  };
}

async function state(db: D1Database) {
  const row = await db.prepare('SELECT candidate_id, publish_at, held, live_id, live_payload FROM skin_shop_review WHERE singleton = 1').first<ReviewRow>();
  if (!row) throw Error('Skin Planner review storage is unavailable.');
  return row;
}

/**
 * What the review table holds, read without touching it: Admin's overview. The row can
 * name a candidate a later content release no longer carries; only shopReviewSnapshot,
 * which loads the release, can tell.
 */
export async function shopReviewPending(db: D1Database) {
  const row = await state(db);
  return { pending: !!row.candidate_id && row.candidate_id !== row.live_id, held: Boolean(row.held), publishAt: row.publish_at };
}

export async function observeShopReview(db: D1Database, candidate: ShopReviewCandidate | null, readyAt: number, now: number) {
  if (!candidate) return state(db);
  const preparedAt = Date.parse(candidate.preparedAt);
  // Older cached releases cannot replace a newer candidate or move its deadline.
  // Count from the first observed finished release so a late content pointer
  // always gives the editor a chance to hold it before the next noon.
  await db.prepare(`UPDATE skin_shop_review SET candidate_id = ?, prepared_at = ?, publish_at = ?
    WHERE singleton = 1 AND prepared_at < ?`)
    .bind(candidate.id, preparedAt, nextZurichNoon(Math.max(preparedAt, readyAt || 0, now)), preparedAt).run();
  // This condition also arbitrates a concurrent Hold and automatic publication.
  await db.prepare(`UPDATE skin_shop_review SET live_id = ?, live_payload = ?
    WHERE singleton = 1 AND candidate_id = ? AND live_id IS NOT ? AND held = 0 AND publish_at <= ?`)
    .bind(candidate.id, JSON.stringify(candidate), candidate.id, candidate.id, now).run();
  return state(db);
}

export async function shopReviewSnapshot(db: D1Database, now = Date.now()) {
  const { candidate, readyAt } = await candidateForReview();
  const row = await observeShopReview(db, candidate, readyAt, now);
  return reviewStatus(row.candidate_id === candidate?.id ? candidate : null, row.live_id, row.publish_at, Boolean(row.held));
}

export async function updateShopReview(db: D1Database, action: ShopReviewAction, id: string, now = Date.now(), readCandidate = candidateForReview) {
  const { candidate, readyAt } = await readCandidate();
  if (id !== candidate?.id) return null;
  await observeShopReview(db, candidate, readyAt, now);
  const where = ' WHERE singleton = 1 AND candidate_id = ? AND live_id IS NOT ?';
  const result = action === 'publish'
    ? await db.prepare('UPDATE skin_shop_review SET live_id = ?, live_payload = ?, held = 0' + where)
      .bind(id, JSON.stringify(candidate), id, id).run()
    : action === 'hold'
      ? await db.prepare('UPDATE skin_shop_review SET held = 1' + where).bind(id, id).run()
      : await db.prepare('UPDATE skin_shop_review SET held = 0, publish_at = ?' + where)
        .bind(nextZurichNoon(now), id, id).run();
  if (!result.meta.changes) return null;
  const row = await state(db);
  return reviewStatus(candidate, row.live_id, row.publish_at, Boolean(row.held));
}

async function withShopDates(candidate: ShopReviewCandidate | null, base: PlannedSkin[], release: Awaited<ReturnType<typeof loadRelease>>) {
  // An approved older data release still has the original CN inventory and dates.
  // Reuse the canonical event and outfit records from that same release until its
  // next export supplies projections. The approval itself is untouched.
  if (!release || !candidate || candidate.collections.length || !candidate.entries.length) return candidate;
  try {
    const schedule = await readPageProps(release, '/schedule');
    if (!Array.isArray(schedule?.events) || !Array.isArray(schedule.skins)) return candidate;
    const events = await publishedEvents(schedule, release);
    if (!events) return candidate;
    const collections = projectedCnShops(events, schedule.skins as Skin[], [...base, ...candidate.catalogue], new Set(), candidate.entries);
    return { ...candidate, collections };
  } catch { return candidate; }
}

export async function liveShopReview(candidate: ShopReviewCandidate | null, base: PlannedSkin[], reason?: string) {
  const env = dashboardEnv();
  if (env.ARKPEDIA_DEPLOYMENT_ROLE === 'staging' || process.env.ARKPEDIA_PREVIEW === '1') {
    return withShopDates(candidate, base, await loadRelease());
  }
  const db = env.ARKPEDIA_ACCOUNTS_DB;
  if (env.ARKPEDIA_DEPLOYMENT_ROLE !== 'production') return null;
  try {
    if (!db) throw Error('Missing review database');
    const release = await loadRelease();
    const row = await observeShopReview(db, candidate, Date.parse(release?.manifest.generatedAt ?? ''), Date.now());
    const live = candidate && row.live_id === candidate.id ? candidate
      : row.live_payload ? JSON.parse(row.live_payload) as ShopReviewCandidate : null;
    return withShopDates(live, base, release);
  } catch {
    // A first visit can still show the base catalogue. A failed regeneration
    // must not overwrite the last approved version or acknowledge publication.
    const prior = reason === 'stale' && observedPage(pageReadContext());
    if (reason === 'on-demand' || (prior && prior.lastModified && !prior.absent)) {
      throw Error('Approved shop snapshot unavailable');
    }
    return null;
  }
}
