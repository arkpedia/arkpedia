import { eventShopEnd, parseGameRangeDays, parseGameWindow, type GameWindowTimes } from '@/lib/schedule/gameWindow';
import { loadAllEventYears } from '../events/loadEventsData';
import { PREDICTED_GAP_DAYS } from '../schedule/predictedGap';
import type { HeadhuntingBanner } from '../gacha/headhuntingBanners';
import { getBannersSortedByDate } from '../gacha/headhuntingBannerData';
import { parseBannerWindow } from '../gacha/realGachaBanners';
import { bannerSeriesFromName } from '../operators/operatorSeries';
import { getAllSkins } from '../skins/skins';
import { Skin } from '../skins/skinTypes';
import { getSkinsForEvent } from '../schedule/scheduleSkinMatch';
import { publishedArt } from '@/lib/art/publishedArt';
import { eventReleaseTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
export { PREDICTED_GAP_DAYS } from '../schedule/predictedGap';

export interface GameEvent extends GameWindowTimes {
  name: string;
  /** null while the image repository has not published it (see publishedArt). */
  poster: string | null;
  year: number;
  dateRange: string;
  note?: string | null;
  releaseTiming?: ReleaseTiming;
  start: Date;
  end: Date;
}

interface RawEvent {
  modeId?: string;
  name: string;
  poster: string | null;
  year: number;
  global?: GameWindowTimes & { dateRange: string | null; note: string | null; status?: string } | null;
  cn?: { dateRange: string | null; note: string | null } | null;
}

// Every "which events/banners/skins are current" helper below takes `now` without a
// default: the home page passes the request's clock (finalizeHome), and a defaulted
// clock is how the content export used to freeze its own moment into pages.
export function loadGameEvents(): GameEvent[] {
  const raw = loadAllEventYears() as RawEvent[];
  const events: GameEvent[] = [];
  for (const e of raw) {
    // Permanent modes have a launch, not a timed event window. Schedule lists them separately.
    if (e.modeId) continue;
    const dateRange = e.global?.dateRange;
    if (!dateRange) continue;
    const window = parseGameWindow(dateRange, e.global ?? {});
    if (!window) continue;
    events.push({ name: e.name, poster: publishedArt(e.poster), year: e.year, ...e.global, dateRange, start: window.start, end: window.end,
      releaseTiming: eventReleaseTiming(e.global ?? {}, !!e.cn?.dateRange) });
  }
  return events;
}

/** Events a reader can still take part in: stages open, or stages closed with the store still
 *  open ([Side Story] People, A People stayed shoppable a week after its stages closed, and the
 *  home page had taken it down). Soonest to close first, by whichever of the two closes next. */
export function getOngoingEvents(now: Date, events = loadGameEvents()): GameEvent[] {
  const closes = (e: GameEvent) => (now < e.end ? e.end : eventShopEnd(e) ?? e.end).getTime();
  return events
    .filter((e) => e.start <= now && now < (eventShopEnd(e) ?? e.end))
    .sort((a, b) => closes(a) - closes(b));
}

const UPCOMING_SHOWN_MS = 7 * 24 * 60 * 60 * 1000;

/** The events opening within a week, soonest first, and always every event of the next opening,
 *  however far off: there is then at least one to show, even with nothing ongoing. Never one
 *  alone: the Magic and Friendship crossover and Bolívar Diagnosed opened at the same minute
 *  (2026-12-17), and the home page named only the first. */
export function getUpcomingEvents(now: Date, events = loadGameEvents()): GameEvent[] {
  const upcoming = events
    .filter((e) => e.start > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const until = Math.max(now.getTime() + UPCOMING_SHOWN_MS, upcoming[0]?.start.getTime() ?? 0);
  return upcoming.filter((e) => e.start.getTime() <= until);
}

export interface GachaBannerWithWindow extends HeadhuntingBanner {
  start: Date;
  end: Date;
}

const KERNEL_LOCATING_PATTERN = /^Kernel Locating #\d+/i;

function isCrossoverLimited(banner: HeadhuntingBanner): boolean {
  return banner.pull_type === 'limited' && bannerSeriesFromName(banner.name) === 'crossover';
}

function isKernelLocating(banner: HeadhuntingBanner): boolean {
  return banner.pull_type === 'kernel' && KERNEL_LOCATING_PATTERN.test(banner.name);
}

/**
 * Home page's own banner display order (separate from the Gacha page's
 * default newest-first ordering): Limited, then Crossover, then
 * Featured, then Joint Operation, then Kernel Locating, then Standard,
 * then Kernel. Anything that doesn't fit one of those seven buckets
 * (Orienteering, Celebration, unclassified/"special") trails at the
 * very end rather than breaking the requested order.
 */
function bannerCategoryRank(banner: HeadhuntingBanner): number {
  if (banner.pull_type === 'limited' && !isCrossoverLimited(banner)) return 0; // Limited
  if (isCrossoverLimited(banner)) return 1; // Crossover
  if (banner.pull_type === 'featured') return 2; // Featured
  if (banner.pull_type === 'joint') return 3; // Joint Operation
  if (isKernelLocating(banner)) return 4; // Kernel Locating
  if (banner.pull_type === 'standard') return 5; // Standard Headhunting
  if (banner.pull_type === 'kernel') return 6; // Kernel Headhunting (non-locating)
  return 7; // Orienteering, Celebration, special, unknown
}

export interface HomeBannerCalendarEvent {
  name: string;
  start: Date;
  cn?: { dateRange?: string | null } | null;
}

function hasConfirmedGlobalSchedule(banner: HeadhuntingBanner): boolean {
  if (banner.global_date_estimated) return false;
  return Boolean(
    banner.globalPoolId
    || banner.global_window?.timingSource
    || banner.globalScheduleStatus === 'announced'
    || banner.globalScheduleStatus === 'datamined',
  );
}

function rangeStartUtcDayMs(range: string | null | undefined): number | null {
  const days = parseGameRangeDays(range);
  if (!days) return null;
  return Date.UTC(days.start.year, days.start.month - 1, days.start.day);
}

function formatUtcDay(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll('-', '/');
}

/**
 * Resolves a banner's Global start/end window for the home page.
 * Confirmed Global schedules always keep their exact `parseBannerWindow` window.
 * Unconfirmed/estimated banners linked to an event on the Global schedule anchor
 * their start to that event's Global start (preserving any CN start-day offset
 * and the banner's own duration) so the home page matches `/schedule`.
 */
export function resolveHomeBannerWindow(
  banner: HeadhuntingBanner,
  eventCalendar: readonly HomeBannerCalendarEvent[] = getEventCalendar(),
): { start: Date; end: Date } | null {
  if (!banner.global_date) return null;
  const base = parseBannerWindow(banner);
  if (!base) return null;
  if (hasConfirmedGlobalSchedule(banner)) return base;

  const anchor = banner.schedule_anchor || banner.linked_event;
  if (!anchor) return base;
  const linkedEvent = eventCalendar.find((event) => event.name === anchor);
  if (!linkedEvent) return base;

  const bannerCnDay = rangeStartUtcDayMs(banner.cn_date);
  const eventCnDay = rangeStartUtcDayMs(linkedEvent.cn?.dateRange);
  const cnOffsetMs = bannerCnDay !== null && eventCnDay !== null ? bannerCnDay - eventCnDay : 0;

  const durationMs = base.end.getTime() - base.start.getTime();
  const start = new Date(linkedEvent.start.getTime() + cnOffsetMs);
  const end = new Date(start.getTime() + durationMs);
  return { start, end };
}

function withResolvedHomeBannerWindow(
  banner: HeadhuntingBanner,
  eventCalendar: readonly HomeBannerCalendarEvent[],
): GachaBannerWithWindow | null {
  const window = resolveHomeBannerWindow(banner, eventCalendar);
  if (!window) return null;
  const base = parseBannerWindow(banner);
  const shifted = Boolean(base && (window.start.getTime() !== base.start.getTime() || window.end.getTime() !== base.end.getTime()));
  return {
    ...banner,
    ...(shifted ? { global_date: `${formatUtcDay(window.start)}–${formatUtcDay(window.end)}` } : {}),
    start: window.start,
    end: window.end,
  };
}

/**
 * Uses resolveHomeBannerWindow (parseBannerWindow for confirmed Global pools,
 * and linked event alignment from the Global schedule for unconfirmed estimates)
 * to identify currently-active banners on Global.
 */
export function getOngoingGachaBanners(
  now: Date,
  banners = getBannersSortedByDate(),
  eventCalendar: readonly HomeBannerCalendarEvent[] = getEventCalendar(),
): GachaBannerWithWindow[] {
  const result: GachaBannerWithWindow[] = [];
  for (const b of banners) {
    if (!b.global_date || b.globalLineupPending) continue; // CN-only pools are not active on Global.
    const resolved = withResolvedHomeBannerWindow(b, eventCalendar);
    if (!resolved) continue;
    if (resolved.start <= now && now < resolved.end) {
      result.push(resolved);
    }
  }
  return result.sort((a, b) => {
    const rankDiff = bannerCategoryRank(a) - bannerCategoryRank(b);
    if (rankDiff !== 0) return rankDiff;
    return a.end.getTime() - b.end.getTime(); // soonest-ending first within the same category
  });
}

/** Keep the next Global banner visible with a start countdown. */
export function getHomeGachaBanners(
  now: Date,
  banners = getBannersSortedByDate(),
  eventCalendar: readonly HomeBannerCalendarEvent[] = getEventCalendar(),
): GachaBannerWithWindow[] {
  const ongoing = getOngoingGachaBanners(now, banners, eventCalendar);
  const next = banners.filter(banner => banner.global_date && !banner.globalLineupPending).map(banner => {
    const resolved = withResolvedHomeBannerWindow(banner, eventCalendar);
    return resolved && resolved.start > now ? resolved : null;
  }).filter((banner): banner is GachaBannerWithWindow => banner !== null)
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
  return next ? [...ongoing, next] : ongoing;
}

/** Skins tied to a currently-ongoing event, via each skin's own
 * "release" field matching that event's name. */
export function getOngoingSkins(now: Date, allSkins = getAllSkins(), events = loadGameEvents()): Skin[] {
  const ongoingEvents = getOngoingEvents(now, events);
  /* Every event name, not just the ongoing ones: the point of the list is to let a
     release be recognised as belonging to some OTHER event than this one. */
  const allEventNames = events.map((e) => e.name);
  const seen = new Set<string>();
  const result: Skin[] = [];
  for (const event of ongoingEvents) {
    for (const skin of getSkinsForEvent(event.name, allSkins, allEventNames)) {
      if (seen.has(skin.name)) continue;
      seen.add(skin.name);
      result.push(skin);
    }
  }
  return result;
}

// --- Full events listing, for the standalone /events pages ---------

/** One event on the Global calendar, confirmed or predicted. Clock-free: whether
 * it is ongoing, upcoming or over is a question for the moment of reading, never
 * something the content export decides once. */
export interface GameEventListing extends GameEvent {
  isPredicted: boolean; // True for projected dates. A dated client record has separate provenance.
  cn?: { dateRange: string | null } | null;
}

/** Every event with a Global window, including a best-effort predicted
 * window (see PREDICTED_GAP_DAYS) for events that only have a CN date on
 * record so far, oldest first. Past events stay in: an event page exists for
 * as long as its record does, and "ongoing or upcoming" is decided at the
 * moment of reading (lib/schedule/eventRows.ts). Broader than
 * getOngoingEvents/getUpcomingEvents above, which only ever surface real,
 * Global-confirmed dates. */
export function getEventCalendar(): GameEventListing[] {
  const raw = loadAllEventYears() as RawEvent[];
  const result: GameEventListing[] = [];

  for (const e of raw) {
    // Permanent modes have a launch, not a timed event window. Schedule lists them separately.
    if (e.modeId) continue;
    const window = eventCalendarWindow(e.global, e.cn, PREDICTED_GAP_DAYS);
    if (!window) continue;
    result.push({
      ...(e.global?.dateRange && e.global),
      name: e.name,
      poster: publishedArt(e.poster),
      year: e.year,
      ...window,
      ...(e.cn?.dateRange ? { cn: { dateRange: e.cn.dateRange } } : {}),
      isPredicted: window.releaseTiming === 'cn-estimate' || window.releaseTiming === 'estimated',
    });
  }

  return result.sort((a, b) => a.start.getTime() - b.start.getTime());
}
