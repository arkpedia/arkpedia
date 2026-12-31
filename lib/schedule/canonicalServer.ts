import { publishedArt } from '@/lib/art/publishedArt';
import { getAllHeadhuntingBanners } from '@/lib/gacha/headhuntingBannerData';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { GameEventListing } from '@/lib/home/frontPageContent';
import { isReleaseEstimate } from '@/lib/time/releaseTiming';
import { linkedBannerWindows, resolveBannerCalendar, type BannerWindow } from './canonical';
import { eventCalendarWindow } from './eventCalendarWindow';
import { getGlobalEvidence, getCalendarEvents } from './globalEvidenceServer';
import { PREDICTED_GAP_DAYS } from './predictedGap';
import type { ScheduleEvent } from './scheduleTypes';

export function scheduleListings(events: readonly ScheduleEvent[]): GameEventListing[] {
  const result: GameEventListing[] = [];
  for (const event of events) {
    if (event.modeId || event.bannerName || event.externalGame) continue;
    const window = eventCalendarWindow(event.global, event.cn, PREDICTED_GAP_DAYS);
    if (!window) continue;
    result.push({
      ...(event.global?.dateRange && event.global),
      name: event.name, poster: publishedArt(event.poster), year: event.year, ...window,
      ...(event.cn?.dateRange ? { cn: { dateRange: event.cn.dateRange } } : {}),
      isPredicted: isReleaseEstimate(window.releaseTiming),
    });
  }
  return result.sort((a, b) => +a.start - +b.start);
}

export function resolveScheduleBanners<T extends HeadhuntingBanner>(
  banners: readonly T[], events = getCalendarEvents(), calendar = scheduleListings(events),
): T[] {
  const records = resolveBannerCalendar(banners, events, calendar, getGlobalEvidence(), PREDICTED_GAP_DAYS);
  return records.sort((a, b) => (b.global_date ?? '').localeCompare(a.global_date ?? ''));
}

/** Only linked estimates, before the general CN fallback. */
export function resolveLinkedBanners<T extends BannerWindow>(
  banners: readonly T[], events = getCalendarEvents(), calendar = scheduleListings(events),
): T[] {
  return linkedBannerWindows(banners, events, calendar);
}

/** Build-time catalogue. A release resolves its windows once, without a
 * request clock. Page selections may filter this data but never mutate it. */
function buildSchedule() {
  const events = getCalendarEvents();
  const calendar = scheduleListings(events);
  const banners = resolveScheduleBanners(getAllHeadhuntingBanners(), events, calendar);
  return { events, calendar, banners };
}

let schedule: ReturnType<typeof buildSchedule> | undefined;
export function getCanonicalSchedule() {
  return schedule ??= buildSchedule();
}
