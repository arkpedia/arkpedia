import { announcedFeaturedBanner } from '@/lib/gacha/announcedBanner';
import { getCanonicalSchedule, resolveScheduleBanners } from '@/lib/schedule/canonicalServer';
import eventRewards from '@/data/pull-event-rewards.json';
import clearMedals from '@/data/rerun-clear-medals.json';
import clearOperators from '@/data/rerun-clear-operators.json';
import { getCalendarEvents } from '@/lib/schedule/globalEvidenceServer';
import { readShippedTable } from '@/lib/content/shippedTable';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import type { ReleaseTiming } from '@/lib/time/releaseTiming';
import { eventBudget, type EventRecord, type EventRewardTables } from './eventRewardsServer';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { rerunBacklogEvent, type BacklogSources, type PullEventReward } from './pulls';
import { PREDICTED_GAP_DAYS } from '@/lib/schedule/predictedGap';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { UpcomingBanner } from './pulls';
import { ALL_BANNERS } from './sources';
import { pullArtworkUrl } from './artwork';
import { pullBannerKey, resolvePullSchedule } from './scheduledBanners';
export { pullBannerKey, resolvePullSchedule } from './scheduledBanners';

export function getPullSchedule(banners?: HeadhuntingBanner[], events?: ScheduleEvent[]): UpcomingBanner[] {
  const current = banners ? resolveScheduleBanners(banners, events) : getCanonicalSchedule().banners;
  return resolvePullSchedule(ALL_BANNERS, current.map(announcedFeaturedBanner)).map(banner => ({ ...banner, image: pullArtworkUrl(banner.image) }));
}

type RewardWindow = { name: string; start: Date | number; end: Date | number; releaseTiming?: ReleaseTiming };

/** Use calendar windows, including projections, independently of any
 * headhunting banner. Never borrow a date from an old reward snapshot. */
export function resolvePullEventSchedule(current: readonly (ScheduleEvent & EventRecord)[], backlog: BacklogSources,
  tables?: EventRewardTables, calendar?: readonly RewardWindow[]): PullEventReward[] {
  const windows = calendar && new Map(calendar.map(row => [row.name, row]));
  const legacy = new Map(eventRewards.map(row => [pullBannerKey(row.event), row]));
  const day = (date: Date) => serverCalendarTime(date, 'en').toISOString().slice(0, 10);
  return current.flatMap((record): PullEventReward[] => {
    if (record.bannerName || record.modeId) return [];
    const window = windows ? windows.get(record.name) : eventCalendarWindow(record.global, record.cn, PREDICTED_GAP_DAYS);
    if (!window || !(+window.end > +window.start)) return [];
    const previous = legacy.get(pullBannerKey(record.name));
    const reward = tables ? eventBudget(record, tables, previous) : previous && { ...previous, opSource: 'cn' as const };
    if (!reward || (!reward.op && !reward.shopPermits && !reward.wishOrundum)) return [];
    const { name, global } = record;
    const start = new Date(window.start), end = new Date(window.end);
    const { cnAct, op, opSource, shopPermits, wishActId, wishDays, wishOrundum } = reward;
    return [{
      name, event: name, start: day(start), end: day(end), startAt: start.toISOString(), endAt: end.toISOString(),
      ...(window.releaseTiming ? { releaseTiming: window.releaseTiming } : {}),
      rerun: /rerun/i.test(name), op, opSource, hasShop: shopPermits > 0, shopPermits,
      ...(shopPermits ? { shopSource: tables?.stores.events[name]?.region === 'Global' ? 'global' : 'cn' } : {}),
      inBacklog: rerunBacklogEvent({ name, event: name }, backlog.playable) !== undefined,
      ...(global.shopEndAt ? { shopEndAt: global.shopEndAt } : {}),
      wishActId, wishDays, wishOrundum,
      legacyNames: ALL_BANNERS.filter(b => b.event === name).map(b => b.name),
      ...(cnAct ? { cnAct, clearMedal: rerunClearMedal(cnAct), clearOperator: rerunClearOperator(cnAct) } : {}),
    }];
  }).sort((a,b) => a.start.localeCompare(b.start));
}
/**
 * The medal that marks the event a rerun returns as cleared on an account: its set's "complete
 * all stages with 3-star ratings" medal (data/rerun-clear-medals.json, built from the published
 * medal catalogue by scripts/build/build-rerun-clear-medals.mjs). An import cannot see a closed
 * event's stage clears (the game's save keeps records only for stages still in the client), but
 * it carries the account's medals (AccountProfile.medalCollection), and these stay. A rerun's
 * game id names its event's set: "act42sre" runs act42side, whose set is
 * medalGroupActivity42side. Older reruns (act5sre, of act11d0) name no set and get null.
 * Server-side only: the table reaches the browser on each event (PullEventReward.clearMedal).
 */
export function rerunClearMedal(cnAct: string | null | undefined): string | null {
  if (!cnAct || !/^act.+sre$/.test(cnAct)) return null;
  return (clearMedals as Record<string, string>)[cnAct.replace(/^act/, '').replace(/sre$/, 'side')] ?? null;
}
/**
 * The operator whose ownership marks the event a rerun returns as cleared, for an event with no
 * all-stages medal (data/rerun-clear-operators.json, kept by hand): A Flurry to the Flame has no
 * medal set, and a reader who cleared it holds Rathalos S Noir Corne. Taking ownership for a clear
 * can only understate the pulls ahead, never count a cleared rerun's Originite twice. Server-side
 * only, like rerunClearMedal: it reaches the browser on each event (PullEventReward.clearOperator).
 */
export function rerunClearOperator(cnAct: string | null | undefined): string | null {
  if (!cnAct || !/^act.+sre$/.test(cnAct)) return null;
  const key = cnAct.replace(/^act/, '').replace(/sre$/, 'side');
  return key === 'about' ? null : (clearOperators as Record<string, string>)[key] ?? null;
}
/** The release's events with each one's game activity id (`cnAct`), clear medal and clear operator filled from
 *  the deployment's own tables where the release has none: a release exported before they were
 *  kept, so the planner can tick a cleared event's rerun (rerunsClearedByTicks) from the first
 *  deploy. */
export function fillRerunActivities(events: readonly PullEventReward[]): PullEventReward[] {
  const byEvent = new Map(eventRewards.map(reward => [pullBannerKey(reward.event), reward.cnAct]));
  // Shop deadlines are already in the yearly records. Resolving outfits for every event is expensive during ISR.
  const localEvents = getCalendarEvents();
  const shopEnds = new Map(localEvents.map(event => [pullBannerKey(event.name), event.global.shopEndAt]));
  return events.map(original => {
    const shopEndAt = original.shopEndAt ?? shopEnds.get(pullBannerKey(original.event ?? original.name));
    const event = shopEndAt && shopEndAt !== original.shopEndAt ? { ...original, shopEndAt } : original;
    const cnAct = event.cnAct ?? byEvent.get(pullBannerKey(event.event ?? event.name)) ?? null;
    if (!cnAct) return event;
    const clearMedal = event.clearMedal === undefined ? rerunClearMedal(cnAct) : event.clearMedal;
    const clearOperator = event.clearOperator === undefined ? rerunClearOperator(cnAct) : event.clearOperator;
    return event.cnAct === cnAct && event.clearMedal === clearMedal && event.clearOperator === clearOperator ? event : { ...event, cnAct, clearMedal, clearOperator };
  });
}
export async function getPullEventSchedule(backlog: BacklogSources): Promise<PullEventReward[]> {
  const [rewards, stores] = await Promise.all([
    readShippedTable<EventRewardTables['rewards']>('event-rewards.json'),
    readShippedTable<EventRewardTables['stores']>('event-stores.json'),
  ]);
  const { events, calendar } = getCanonicalSchedule();
  return resolvePullEventSchedule(events, backlog, { rewards, stores }, calendar);
}
