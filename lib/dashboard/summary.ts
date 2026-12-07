import type { D1Database } from '@cloudflare/workers-types';
import { listOfflineEventDrafts, recentOfflineEventChanges } from '@/lib/offline-events/store';
import { readPageVisibility } from '@/lib/page-visibility/store';
import { recentReleaseChanges, releaseStore } from '@/lib/release-queue/store';
import { overtakenReleases } from '@/lib/release-queue/types';
import { listDrafts, recentUpdateChanges } from '@/lib/site-updates/store';
import { shopReviewPending } from '@/lib/skin-shop-review/server';
import { campaignEdits, recentCampaignChanges, recentRotationChanges } from './campaignStore';
import { recentGuideChanges } from './operatorGuideStore';
import { recentVideoChanges } from './videoPlacementStore';

/** The parts of Admin the summary reads. One that could not be read is named in `unavailable`. */
export type SummarySection = 'releases' | 'announcements' | 'offlineEvents' | 'skinPlanner' | 'campaigns' | 'pages';

/**
 * What waits in Admin, as counts: the sidebar's badges and the overview's list. Facts only;
 * the views word them. It reads the account database and nothing else, so it is quick enough
 * to ask again after every save. What GitHub, Cloudflare and the public pages know (a build
 * staged but not queued, the live build, a page serving another version) is not here: the
 * overview asks the release queue and Maintenance for that.
 */
export interface AdminSummary {
  checkedAt: number;
  /** Builds in the queue that no later publication has overtaken. */
  releases?: { queued: number; publishing: number; needsReview: number };
  announcements?: { drafts: number };
  offlineEvents?: { drafts: number };
  /** Whether the review table holds a price update that is not live. */
  skinPlanner?: { pending: boolean; held: boolean; publishAt: number | null };
  campaigns?: { drafts: number };
  /** Pages whose listing changes on a schedule that has not run out. */
  pages?: { scheduled: number };
  unavailable: SummarySection[];
  /** Present when asked for: the latest changes across sections, newest first. */
  feed?: SummaryFeedRow[];
}

export type SummaryFeedKind =
  | 'release-published' | 'release-queued' | 'release-publishing' | 'release-needs-review' | 'release-superseded'
  | 'announcement-published' | 'announcement-draft'
  | 'event-published' | 'event-draft'
  | 'campaign-saved' | 'campaign-removed' | 'rotation-saved'
  | 'guide-edited' | 'guide-restored'
  | 'video-saved' | 'video-removed';

export interface SummaryFeedRow {
  kind: SummaryFeedKind;
  /** Milliseconds since the epoch, whatever the table stores. */
  at: number;
  actor: string;
  /** What changed: a build's title, an announcement's, an event's or an operator's name, a
   *  campaign's id, a rotation slot. Empty when the table names it only by an id nothing
   *  published resolves. */
  subject: string;
  /** More, where the table has it: a pull request number, a guide field, the changed parts. */
  detail?: string;
  /** Set when the subject is an operator: the overview draws the face. */
  operator?: true;
  /** A campaign id, for its banner. */
  campaign?: string;
}

/** Names for the ids the tables store (`operator:char_…`, `event:…`): a video target's label. */
export type TargetNames = ReadonlyMap<string, string>;

const FEED_ROWS = 12;
export const FEED_SIZE = 40;

/** A section's facts, or undefined with the section named in `unavailable`. One table that
 *  cannot be read (a migration not applied on this copy) must not blank the others. */
async function section<T>(name: SummarySection, unavailable: SummarySection[], read: () => Promise<T>): Promise<T | undefined> {
  try { return await read(); }
  catch { unavailable.push(name); return undefined; }
}

export interface SummaryOptions {
  /** Releases and the skin review exist on production only; elsewhere they are unavailable. */
  production: boolean;
  /** Staged releases are on: a queued build without a staged version is one a later build replaced. */
  staged: boolean;
  now?: number;
}

export async function adminSummary(db: D1Database, { production, staged, now = Date.now() }: SummaryOptions): Promise<AdminSummary> {
  const unavailable: SummarySection[] = [];
  const offProduction = async (): Promise<never> => { throw Error('production only'); };
  const [releases, announcements, offlineEvents, skinPlanner, campaigns, pages] = await Promise.all([
    section('releases', unavailable, production ? async () => {
      const entries = await releaseStore(db).list();
      const overtaken = overtakenReleases(entries, undefined, staged);
      const waiting = entries.filter(row => !overtaken.has(row.source));
      const count = (state: string) => waiting.filter(row => row.state === state).length;
      return { queued: count('queued'), publishing: count('publishing'), needsReview: count('needs_review') };
    } : offProduction),
    section('announcements', unavailable, async () => ({ drafts: (await listDrafts(db)).filter(row => row.publishedAt === null).length })),
    section('offlineEvents', unavailable, async () => ({ drafts: (await listOfflineEventDrafts(db)).filter(row => row.publishedAt === null).length })),
    section('skinPlanner', unavailable, production ? () => shopReviewPending(db) : offProduction),
    section('campaigns', unavailable, async () => ({ drafts: (await campaignEdits(db)).filter(edit => edit.campaign?.status === 'draft').length })),
    section('pages', unavailable, async () => ({
      scheduled: (await readPageVisibility(db)).filter(row => row.mode === 'scheduled' && Math.max(row.showAt ?? 0, row.hideAt ?? 0) > now).length,
    })),
  ]);
  return { checkedAt: now, releases, announcements, offlineEvents, skinPlanner, campaigns, pages, unavailable };
}

const RELEASE_KIND: Record<string, SummaryFeedKind> = {
  published: 'release-published', queued: 'release-queued', publishing: 'release-publishing',
  needs_review: 'release-needs-review', superseded: 'release-superseded',
};

/** A table that cannot be read contributes no rows; the others still do. */
async function rows<T>(read: () => Promise<T[]>): Promise<T[]> {
  try { return await read(); } catch { return []; }
}

/**
 * The latest changes across sections, newest first. Only tables that record when and by whom
 * are here: the release queue, announcements, offline events, campaigns, rotations, operator
 * guides and video placements. Poll settings, page visibility and the menu layout store no
 * time, so their saves cannot be placed in the feed.
 *
 * Four tables store ISO text and three store milliseconds; every row leaves as milliseconds.
 */
export async function adminFeed(db: D1Database, names: TargetNames, production: boolean): Promise<SummaryFeedRow[]> {
  const [releases, updates, events, campaigns, rotations, guides, videos] = await Promise.all([
    production ? rows(() => recentReleaseChanges(db, FEED_ROWS)) : [],
    rows(() => recentUpdateChanges(db, FEED_ROWS)),
    rows(() => recentOfflineEventChanges(db, FEED_ROWS)),
    rows(() => recentCampaignChanges(db)),
    rows(() => recentRotationChanges(db)),
    rows(() => recentGuideChanges(db, FEED_ROWS)),
    rows(() => recentVideoChanges(db, FEED_ROWS)),
  ]);
  const feed: SummaryFeedRow[] = [
    ...releases.map(row => ({ kind: RELEASE_KIND[row.state] ?? 'release-queued', at: row.updatedAt, actor: row.actor, subject: row.title, detail: '#' + row.pullRequest })),
    ...updates.map(row => ({ kind: row.publishedAt === null ? 'announcement-draft' as const : 'announcement-published' as const,
      at: row.updatedAt, actor: row.actor, subject: row.title ?? '' })),
    ...events.map(row => ({ kind: row.publishedAt === null ? 'event-draft' as const : 'event-published' as const,
      at: row.updatedAt, actor: row.actor, subject: row.name ?? '' })),
    ...campaigns.slice(0, FEED_ROWS).map(row => ({ kind: row.cleared ? 'campaign-removed' as const : 'campaign-saved' as const,
      at: Date.parse(row.updatedAt), actor: row.actor, subject: row.id, campaign: row.id,
      ...(row.changes.length && { detail: row.changes.join(', ') }) })),
    ...rotations.map(row => ({ kind: 'rotation-saved' as const, at: Date.parse(row.updatedAt), actor: row.actor, subject: row.slot })),
    ...guides.map(row => {
      const name = names.get('operator:' + row.operatorId);
      return { kind: row.customized ? 'guide-edited' as const : 'guide-restored' as const, at: Date.parse(row.updatedAt), actor: row.actor,
        subject: name ?? '', detail: row.field, ...(name && { operator: true as const }) };
    }),
    ...videos.map(row => {
      const name = names.get(row.target);
      return { kind: row.removed ? 'video-removed' as const : 'video-saved' as const, at: Date.parse(row.updatedAt), actor: row.actor,
        subject: name ?? '', ...(row.title && { detail: row.title }), ...(name && row.target.startsWith('operator:') && { operator: true as const }) };
    }),
  ];
  return feed.filter(row => Number.isFinite(row.at)).sort((a, b) => b.at - a.at).slice(0, FEED_SIZE);
}
