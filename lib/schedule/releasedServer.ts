import { loadRelease, readPageProps } from '@/lib/content/release';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { UpcomingBanner } from '@/lib/pulls/pulls';
import { resolvePullSchedule } from '@/lib/pulls/scheduledBanners';
import type { RegionalSchedules } from '@/lib/time/regional';
import { eventReleaseTiming, isReleaseEstimate } from '@/lib/time/releaseTiming';
import type { ScheduleEvent } from './scheduleTypes';
import type { EventRow, PullBannerWindows } from './eventRows';
import { bannerDates, resolveBannerCalendar, resolveEventEvidence } from './canonical';
import { bannerScheduleEvents } from './bannerEvents';
import { parseGameWindow } from './gameWindow';

type PublishedSchedule = {
  sharedBannerWindows?: boolean;
  events: ScheduleEvent[];
  eventRows: EventRow[];
  pullBanners?: PullBannerWindows;
  __contentTables: { headhunting_banners: HeadhuntingBanner[]; 'regional-schedules'?: RegionalSchedules };
};

/** Use the release's projected dates where the client has no evidence.
 * Never re-estimate from the deployment's localization gap, game records or clock. */
export function resolveReleasedSchedule(page: PublishedSchedule, planned: UpcomingBanner[]) {
  const en = page.__contentTables['regional-schedules']?.servers.en;
  const events = resolveEventEvidence(page.events, en);
  const eventByName = new Map(events.map(event => [event.name, event]));
  const calendar = page.eventRows.map(row => {
    const event = eventByName.get(row.name);
    if (!event || row.modeId || row.bannerName || !event.global.startAt || !event.global.endAt) return row;
    const window = parseGameWindow(null, event.global);
    if (!window) return row;
    const releaseTiming = eventReleaseTiming(event.global, !!event.cn?.dateRange);
    return { ...row, dateRange: event.global.dateRange ?? row.dateRange, start: +window.start, end: +window.end,
      releaseTiming, isPredicted: isReleaseEstimate(releaseTiming) };
  });
  const snapshots = new Map(planned.map(row => [row.name, row]));
  const records = page.__contentTables.headhunting_banners.map(record => {
    const old = snapshots.get(record.name);
    if (record.global_date || record.globalForecastWithdrawn || !old || !old.releaseTiming || !isReleaseEstimate(old.releaseTiming)) return record;
    return { ...record, global_date: [old.start, old.end].join('–').replaceAll('-', '/'), global_date_estimated: true };
  });
  const banners = resolveBannerCalendar(records, events, calendar, en)
    .sort((a, b) => (b.global_date ?? '').localeCompare(a.global_date ?? ''));
  const clocks = new Map(banners.map(b => [b.name, bannerDates(b)]));
  const scheduledBanners = planned.map(row => {
    const clock = clocks.get(row.name);
    return clock && (!row.server || row.server === 'en') ? { ...row, ...clock } : row;
  });
  const pullBanners: PullBannerWindows = { ...page.pullBanners };
  for (const { name, endAt } of scheduledBanners) {
    if (endAt && Number.isFinite(Date.parse(endAt))) pullBanners[name.toLowerCase()] = { name, end: Date.parse(endAt) };
  }
  const standalone = new Map(bannerScheduleEvents(banners).map(event => [event.bannerName, event]));
  const eventRows = calendar.map(row => {
    const pullBanner = row.pullBanner ? pullBanners[row.pullBanner.name.toLowerCase()] ?? row.pullBanner : null;
    const event = row.bannerName && standalone.get(row.bannerName);
    if (!event) return { ...row, pullBanner };
    const { dateRange, releaseTiming } = event.global;
    const window = parseGameWindow(dateRange, event.global);
    if (!window || !dateRange || !releaseTiming) return { ...row, pullBanner };
    return { ...row, pullBanner, dateRange, releaseTiming, isPredicted: isReleaseEstimate(releaseTiming),
      start: +window.start, end: +window.end };
  }).sort((a, b) => a.start - b.start);
  return { events: events.map(event => event.bannerName ? standalone.get(event.bannerName) ?? event : event),
    eventRows, banners, scheduledBanners, pullBanners };
}

type Release = NonNullable<Awaited<ReturnType<typeof loadRelease>>>;
type Resolved = ReturnType<typeof resolveReleasedSchedule>;
const cache = new WeakMap<Release, Resolved>();

/** One verified catalogue per immutable revision. Route finalizers may only
 * consult the release that supplied their props. The API can pass its handle. */
export async function readReleasedSchedule(page: object, loaded?: Release): Promise<Resolved | null> {
  const id = (page as { __contentRelease?: { release: string } }).__contentRelease?.release;
  if (!id && !loaded) return null;
  const release = loaded ?? await loadRelease();
  if (!release || id && release.context.release !== id) return null;
  const existing = cache.get(release);
  if (existing) return existing;
  // Read the cached, verified exports before page clocks, pruning and fallback
  // tables can change a route's props. Every caller sees the exact same inputs.
  const schedule = await readPageProps(release, '/schedule') as PublishedSchedule | null;
  if (!schedule?.events || !schedule.eventRows || !schedule.__contentTables?.headhunting_banners) return null;
  const pulls = (await readPageProps(release, '/pulls'))?.scheduledBanners;
  if (!Array.isArray(pulls)) {
    // Exports before /pulls kept unlinked projections in the simulator.
    // The full schedule records supply IDs and lineups for those same clocks.
    const simulator = (await readPageProps(release, '/gacha'))?.banners;
    const snapshots = Array.isArray(simulator) ? resolvePullSchedule([], simulator) : [];
    const resolved = resolveReleasedSchedule(schedule, snapshots);
    const result = { ...resolved, scheduledBanners: resolvePullSchedule([], resolved.banners) };
    cache.set(release, result);
    return result;
  }
  const result = schedule.sharedBannerWindows ? {
    events: schedule.events, eventRows: schedule.eventRows, banners: schedule.__contentTables.headhunting_banners,
    scheduledBanners: pulls, pullBanners: schedule.pullBanners ?? {},
  } : resolveReleasedSchedule(schedule, pulls);
  cache.set(release, result);
  return result;
}
