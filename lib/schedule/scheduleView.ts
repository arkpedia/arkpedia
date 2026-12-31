import { regionalEvents, type RegionalSchedule } from '@/lib/time/regional';
import { eventReleaseTiming, isReleaseEstimate } from '@/lib/time/releaseTiming';
import type { GameServer } from '@/lib/time/servers.mjs';
import { currentEventRows, pastScheduleEvents, type EventRow, type EventRowView } from './eventRows';
import { parseGameWindow } from './gameWindow';
import type { ScheduleEvent } from './scheduleTypes';

type CalendarRow = EventRow | EventRowView;
export type PastScheduleEvent = ReturnType<typeof pastScheduleEvents>[number];

interface ScheduleSource {
  globalEvents: readonly ScheduleEvent[];
  calendarRows: readonly CalendarRow[];
  externalEvents: readonly ScheduleEvent[];
  schedule: RegionalSchedule | undefined;
  server: GameServer;
  now: number;
}

/** Withdraw passed Global forecasts before applying regional dates. */
function withdrawPassedForecast(event: ScheduleEvent, now: number): ScheduleEvent {
  if (!event.bannerName || !isReleaseEstimate(eventReleaseTiming(event.global, !!event.cn.dateRange))) return event;
  const range = parseGameWindow(event.global.dateRange, event.global);
  if (!range || +range.start > now) return event;
  return { ...event, global: { ...event.global, dateRange: null, note: 'Global date unannounced; the previous estimate has passed.' } };
}

/** Keep Global order and every row. The banner's own prediction flag controls
 * withdrawal in currentEventRows, even when the regional timing is a fallback. */
function regionalRow(row: CalendarRow, event: ScheduleEvent | undefined, schedule: RegionalSchedule | undefined): CalendarRow {
  if (!event) return row;
  const hasCnDate = !!(event.cn.dateRange || event.cn.releaseDate);
  const releaseTiming = eventReleaseTiming(
    { ...event.global, releaseTiming: event.global.releaseTiming ?? row.releaseTiming }, hasCnDate, row.isPredicted,
  );
  const { startAt, endAt, timingSource, status } = event.global;
  const timingKnown = !isReleaseEstimate(releaseTiming) && !!(event.global.releaseTiming || timingSource || status);
  if (!timingKnown || !startAt || !endAt) {
    return { ...row, releaseTiming, isPredicted: row.bannerName ? row.isPredicted : isReleaseEstimate(releaseTiming) };
  }
  const banner = 'pullBanner' in row ? row.pullBanner : null;
  const poolClose = banner && schedule?.banners?.[banner.name]?.endAt;
  return {
    ...row, poster: event.poster,
    dateRange: (row.modeId ? event.global.releaseDate : event.global.dateRange) ?? row.dateRange,
    releaseTiming, isPredicted: false, start: Date.parse(startAt), end: Date.parse(endAt),
    pullBanner: banner && poolClose ? { ...banner, end: Date.parse(poolClose) } : banner,
  };
}

/** The drawer follows the same window as the bar. Undated banners use a
 * sentinel outside the valid Date range and older rows have no instants. */
function calendarDetails(events: readonly ScheduleEvent[], timelineRows: readonly CalendarRow[]) {
  const firstRow = new Map<string, CalendarRow>();
  for (const row of timelineRows) if (!firstRow.has(row.name)) firstRow.set(row.name, row);

  return new Map(events.map(event => {
    const row = firstRow.get(event.name);
    // A withdrawn pool still has a row for navigation. Its old projected
    // dates must not leak back into the drawer from that row.
    if (!row || (event.bannerName && !event.global.dateRange)) return [event.name, event] as const;
    const global = {
      ...event.global, dateRange: row.dateRange, releaseTiming: row.releaseTiming,
      ...('start' in row && row.start < 8.64e15 ? { startAt: new Date(row.start).toISOString(), endAt: new Date(row.end).toISOString() } : {}),
    };
    return [event.name, { ...event, global }] as const;
  }));
}

/** Upcoming and Past select the list and calendar together. Archive entries
 * come from the full catalogue since older exports pruned finished rows. */
export function scheduleViewAt({ globalEvents, calendarRows, externalEvents, schedule, server, now }: ScheduleSource) {
  // The exported and upgraded Global rows already include the EN client.
  // Reapplying that table could undo a later published correction.
  const local = server === 'en' ? undefined : schedule;
  const events = regionalEvents(globalEvents.map(event => withdrawPassedForecast(event, now)), local, server);
  const byName = new Map(events.map(event => [event.name, event]));
  const regionalRows = calendarRows.flatMap((source): CalendarRow[] => {
    const row = regionalRow(source, byName.get(source.name), local);
    if (server === 'en') return [row];
    const name = source.bannerName ?? ('pullBanner' in source ? source.pullBanner?.name : source.pullBannerName);
    const window = name ? schedule?.banners?.[name] : undefined;
    if (source.bannerName && !window) return [];
    const featuredOperators = [
      ...(window?.lineup?.six_stars ?? []).map(name => ({ name, rarity: 6 as const })),
      ...(window?.lineup?.five_stars ?? []).map(name => ({ name, rarity: 5 as const })),
    ];
    const pullBanner = name && window ? { name, end: Date.parse(window.endAt) } : null;
    return ['start' in row ? { ...row, featuredOperators, pullBanner }
      : { ...row, featuredOperators, pullBannerName: pullBanner && pullBanner.end > now ? pullBanner.name : null }];
  });
  const upcoming = currentEventRows(regionalRows, now);
  const past = pastScheduleEvents(events, now);
  const currentNames = new Set(upcoming.map(row => row.name));
  const timelineRows: CalendarRow[] = [
    ...past.map(row => ({ ...row, isPredicted: false, pullBanner: null, featuredOperators: [] })),
    ...regionalRows.filter(row => currentNames.has(row.name)),
  ];
  const eventByName = calendarDetails([...events, ...externalEvents], timelineRows);
  return { events, regionalRows, upcoming, past, timelineRows, eventByName };
}

/** Choose tile geometry at the request instant. Later clock and server
 * changes affect the LIVE badge and membership only. */
export function liveTileNamesAt(rows: readonly CalendarRow[], requestNow: number): ReadonlySet<string> {
  return new Set(currentEventRows(rows, requestNow).filter(row => row.isOngoing).map(row => row.name));
}
