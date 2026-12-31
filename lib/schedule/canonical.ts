import { preferRegionalWindow, regionalRange, type RegionalSchedule, type RegionalWindow } from '@/lib/time/regional';
import { isReleaseEstimate, sourcedTiming, type TimingEvidence } from '@/lib/time/releaseTiming';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { estimateBannerFromCn, globalBannerPreview, resolveBannerEventWindow } from '@/lib/gacha/bannerSchedule';
import { plannerBannerTiming } from '@/lib/gacha/bannerTimingLabel';
import { parseGameWindow, parseGameRangeDays, type GameDay } from './gameWindow';
import type { ScheduleEvent } from './scheduleTypes';

type Clock = TimingEvidence & { endAt?: string };
type Calendar = { name: string; dateRange: string; isPredicted: boolean };

/** EN announcements outrank client windows. At equal evidence keep an explicit
 * notice correction, otherwise take the current client table. */
function preferEN(record: Clock, candidate?: RegionalWindow): candidate is RegionalWindow {
  if (!candidate || !(candidate.status || candidate.timingSource) || !parseGameWindow(null, candidate)) return false;
  return !record.endAt || preferRegionalWindow(record, candidate, 'en');
}

export function resolveEventEvidence(events: readonly ScheduleEvent[], en?: RegionalSchedule): ScheduleEvent[] {
  return events.map(event => {
    if (event.modeId || event.bannerName) return event;
    const window = en?.events?.[event.name];
    if (!preferEN(event.global, window) || (event.activityId && window.activityId && event.activityId !== window.activityId)) return event;
    const { startAt, endAt, timingSource, status, shopEndAt } = window;
    const releaseTiming = sourcedTiming(window);
    return { ...event, global: {
      dateRange: regionalRange(window, 'en'), startAt, endAt, releaseTiming,
      ...(timingSource && { timingSource }), ...(status && { status }),
      ...((shopEndAt ?? event.global.shopEndAt) && { shopEndAt: shopEndAt ?? event.global.shopEndAt }),
      note: /estimat|predict|unannounced|withdrawn/i.test(event.global.note ?? '') ? null : event.global.note,
    } };
  });
}

/** Join a record to its own Global pool, never to a similar name, rerun or CN slot. */
export function resolveBannerEvidence<T extends HeadhuntingBanner>(banner: T, en?: RegionalSchedule): T {
  const window = en?.banners?.[banner.name];
  if (!window || window.approximate || !banner.globalPoolId || banner.globalPoolId !== window.poolId ||
      (banner.timingServer && banner.timingServer !== 'en') ||
      !preferEN({ ...banner.global_window, status: banner.globalScheduleStatus }, window)) return banner;
  const { startAt, endAt, timingSource } = window;
  return { ...banner, global_date: regionalRange(window, 'en'), global_date_estimated: false,
    global_window: { startAt, endAt, ...(timingSource && { timingSource }) },
    globalScheduleStatus: sourcedTiming(window) === 'confirmed' ? 'announced' : 'datamined' };
}

export interface BannerWindow {
  globalForecastWithdrawn?: boolean;
  timingServer?: string;
  global_date: string | null;
  cn_date: string | null;
  global_date_estimated?: boolean;
  globalScheduleStatus?: 'announced' | 'datamined';
  global_window?: { timingSource?: string | null };
  schedule_anchor?: string;
  linked_event?: string | null;
  pull_type?: string;
  globalPoolId?: string | null;
}

/** Use the calendar's resolved event dates, preserving each banner's CN offset
 * and duration. Never replace a confirmed Global window with a forecast. */
export function linkedBannerWindows<T extends BannerWindow>(
  banners: readonly T[],
  events: readonly ScheduleEvent[],
  calendar: readonly Calendar[],
): T[] {
  const byName = new Map(calendar.map(row => [row.name, row]));
  const windows = events.map(event => {
    const listing = byName.get(event.name);
    return {
      name: event.name, cn: event.cn, isPredicted: listing?.isPredicted,
      global: { dateRange: listing?.dateRange ?? event.global.dateRange },
    };
  });
  return banners.map(banner => {
    if (banner.globalForecastWithdrawn || banner.timingServer && banner.timingServer !== 'en') return banner;
    if (banner.global_window?.timingSource || (banner.global_date && (banner.globalPoolId || banner.globalScheduleStatus))) return banner;
    const anchor = banner.schedule_anchor || banner.linked_event;
    if (!anchor) return banner;
    const event = byName.get(anchor);
    if (banner.global_date && !banner.global_date_estimated && !event?.isPredicted) return banner;
    const resolved = resolveBannerEventWindow({ ...banner, global_date_estimated: true, schedule_anchor: anchor }, windows);
    // Shorten a forecast only when the banner and event shared both CN dates.
    if (!event?.isPredicted || !resolved.global_date) return resolved;
    const cn = parseGameRangeDays(banner.cn_date);
    const original = parseGameRangeDays(windows.find(row => row.name === anchor)?.cn.dateRange);
    const projected = parseGameRangeDays(event.dateRange);
    const pool = parseGameRangeDays(resolved.global_date);
    if (!cn || !original || !projected || !pool) return resolved;
    const stamp = (d: GameDay) => Date.UTC(d.year, d.month - 1, d.day);
    if (stamp(cn.start) !== stamp(original.start) || stamp(cn.end) !== stamp(original.end)
        || stamp(projected.end) >= stamp(pool.end)) return resolved;
    return { ...resolved, global_date: event.dateRange };
  });
}

/** Forecast once at export. A legacy release supplies its own projected
 * unlinked windows instead of a deployment's localization gap. */
export function resolveBannerCalendar<T extends HeadhuntingBanner>(
  records: readonly T[], events: readonly ScheduleEvent[], calendar: readonly Calendar[], en?: RegionalSchedule, gapDays?: number,
): T[] {
  const sourced = records.map(banner => globalBannerPreview(resolveBannerEvidence(banner, en)));
  const linked = linkedBannerWindows(sourced, events, calendar);
  return linked.map(banner => gapDays === undefined || (banner.timingServer && banner.timingServer !== 'en')
    ? banner : estimateBannerFromCn(banner, gapDays));
}

type BannerDates = { global_date: string | null; global_window?: { startAt?: string; endAt?: string; timingSource?: string | null };
  cn_date?: string | null; global_date_estimated?: boolean; globalScheduleStatus?: 'announced' | 'datamined'; pull_type?: string };
export function bannerDates(banner: BannerDates) {
  const days = parseGameRangeDays(banner.global_date);
  if (!days || days.start.year < 2000 || days.end.year > 2099) return null;
  const day = (date: GameDay) => new Date(Date.UTC(date.year, date.month - 1, date.day)).toISOString().slice(0, 10);
  const start = day(days.start), end = day(days.end);
  if (start > end) return null;
  const window = parseGameWindow(banner.global_date, { startAt: banner.global_window?.startAt, endAt: banner.global_window?.endAt },
    'global', banner.pull_type === 'standard' || banner.pull_type === 'kernel');
  if (!window) return null;
  const releaseTiming = plannerBannerTiming(banner);
  return { start, end, startAt: window.start.toISOString(), endAt: window.end.toISOString(),
    days: (Date.parse(end) - Date.parse(start)) / 86400000, releaseTiming, datesEstimated: isReleaseEstimate(releaseTiming) };
}
