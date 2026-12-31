import { eventShopEnd, parseGameWindow, type GameWindowTimes } from '@/lib/schedule/gameWindow';
import { getCanonicalSchedule } from '@/lib/schedule/canonicalServer';
import type { HeadhuntingBanner } from '../gacha/headhuntingBanners';
import { isBannerLive } from '../gacha/upcomingBanners';
import { parseBannerWindow } from '../gacha/realGachaBanners';
import { bannerSeriesFromName } from '../operators/operatorSeries';
import { getAllSkins } from '../skins/skins';
import { Skin } from '../skins/skinTypes';
import { getSkinsForEvent } from '../schedule/scheduleSkinMatch';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { publishedArt } from '@/lib/art/publishedArt';
import { eventReleaseTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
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

// Home surfaces Global windows and excludes CN-only projections. The request
// clock selects live and upcoming rows after export.
export function loadGameEvents(): GameEvent[] {
  return homeEventRows(getCanonicalSchedule().events).map(event => ({ ...event, poster: publishedArt(event.poster) }));
}

/** Convert the chosen release's dated events without looking up any other calendar. */
export function homeEventRows(records: readonly ScheduleEvent[]): GameEvent[] {
  return records.flatMap(event => {
    const dateRange = event.global?.dateRange;
    if (!dateRange || event.modeId || event.bannerName || event.externalGame) return [];
    const window = parseGameWindow(dateRange, event.global);
    return window ? [{
      name: event.name, poster: event.poster, year: event.year, ...event.global, dateRange, ...window,
      releaseTiming: eventReleaseTiming(event.global, !!event.cn?.dateRange),
    }] : [];
  });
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

/** Home selects from the same resolved Global or regional windows as the
 * simulator. It owns display order and the single upcoming slot only. */
export function getOngoingGachaBanners(
  now: Date,
  banners = getCanonicalSchedule().banners,
): GachaBannerWithWindow[] {
  return banners.flatMap(banner => {
    if (!banner.global_date || !isBannerLive(banner, +now)) return [];
    return [{ ...banner, ...parseBannerWindow(banner)! }];
  }).sort((a, b) => bannerCategoryRank(a) - bannerCategoryRank(b) || +a.end - +b.end);
}

/** Keep the next Global banner visible with a start countdown. */
export function getHomeGachaBanners(
  now: Date,
  banners = getCanonicalSchedule().banners,
): GachaBannerWithWindow[] {
  const ongoing = getOngoingGachaBanners(now, banners);
  const next = banners.flatMap(banner => {
    if (!banner.global_date || banner.globalLineupPending || banner.globalForecastWithdrawn) return [];
    const window = parseBannerWindow(banner);
    return window && window.start > now ? [{ ...banner, ...window }] : [];
  }).sort((a, b) => +a.start - +b.start)[0];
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
  return getCanonicalSchedule().calendar;
}
