import { compilePaidPacks } from './paidPacksServer';
import type { UpcomingBanner } from './pulls';
import launchGrants from '@/config/announced-orundum.json';
import announcements from '@/data/event-announcements.json';
import { readShippedTable } from '@/lib/content/shippedTable';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { publishedEventWindows } from '@/lib/events/releasedEventWindows';
import { announcedRewards } from '@/lib/events/announcements';
import type { EventRewardsFile, TableRewardItem } from '@/lib/events/tableRewards';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
import { PREDICTED_GAP_DAYS } from '@/lib/schedule/predictedGap';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { getAllEvents } from '@/lib/schedule/schedule';
import { DAY_MS, parseInstant, serverCalendarTime, serverDayBoundary } from '@/lib/time/servers.mjs';
import { validAnnouncedOrundum, type AnnouncedOrundum, type EventRewardNotice, type LoginOrundum } from './eventOrundum';

// Only ordinary, bankable login grants. Kernel and banner-specific tickets
// are deliberately absent. All resources share the same sign-in claim id.
const loginResources = [
  { id: '4003', resource: undefined }, { id: '4002', resource: 'originitePrime' }, { id: '7003', resource: 'permits' },
] as const;
const amount = (id: string, items: readonly TableRewardItem[]) => items.reduce((sum, item) =>
  Number.isSafeInteger(item.count) && item.count > 0
    ? sum + item.count * (item.id === id ? 1 : id === '7003' && item.id === '7004' ? 10 : 0)
    : sum, 0);

export function compileLoginOrundum(events: readonly ScheduleEvent[], file: EventRewardsFile): LoginOrundum[] {
  return events.flatMap(event => {
    const entry = file.events[event.name];
    const groups = announcedRewards(event.name, entry?.groups ?? []).groups.filter(group => group.kind === 'login' && !group.inherited);
    const exact = groups.filter(group => (!group.region || group.region === 'Global') && entry?.region !== 'CN'
      && parseInstant(group.start) && parseInstant(group.end));
    const window = eventCalendarWindow(event.global, event.cn, PREDICTED_GAP_DAYS);
    return (exact.length ? exact : groups.filter(group => (group.region ?? entry?.region) === 'CN')).flatMap(group => {
      const activity = group.source.match(/(?:^|\s)activity_table ([\w-]+)$/)?.[1];
      const start = parseInstant(group.start), end = parseInstant(group.end);
      const singleClaim = !group.daily?.length && group.days === 1;
      const days = group.daily?.length ? group.daily : singleClaim ? [group.items] : [];
      if (!activity || !start || !end || end <= start || !days.length) return [];
      const estimated = !exact.length;
      let startAt = +start, endAt = +end;
      if (estimated) {
        const cnDay = Date.parse(event.cn.dateRange?.split('–')[0]?.replaceAll('/', '-') ?? '');
        if (!window || !Number.isFinite(cnDay)) return [];
        const calendarDay = (date: Date, server: 'en' | 'cn') => Date.parse(serverCalendarTime(date, server).toISOString().slice(0, 10));
        const offset = calendarDay(window.start, 'en') - cnDay;
        const originalDay = calendarDay(start, 'cn');
        startAt = originalDay === cnDay ? +window.start : serverDayBoundary(originalDay + offset, 'en', 'reset');
        const finalDay = calendarDay(end, 'cn');
        endAt = serverDayBoundary(finalDay + offset, 'en', 'reset');
        if (+end - +start >= DAY_MS && endAt <= startAt) return [];
      }
      return loginResources.flatMap(({ id, resource }): LoginOrundum[] => {
        const daily = days.map(items => amount(id, items));
        if (!daily.some(Boolean)) return [];
        return [{ activity, label: group.title, event: event.name, startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), estimated,
          daily, ...(resource ? { resource } : {}), ...(singleClaim ? { singleClaim } : {}) }];
      });
    });
  }).filter((reward, index, all) => all.findIndex(other => other.activity === reward.activity && other.startAt === reward.startAt && other.resource === reward.resource) === index);
}

// Archived official posts for reruns whose CN schedule entries predate timingSource.
const archivedRerunNotices: Record<string, string> = {
  '[Rerun] A Flurry to the Flame Rerun': 'https://ak.hypergryph.com/news/9699',
  '[Rerun] Act or Die Rerun': 'https://ak.hypergryph.com/news/5107',
  '[Rerun] Ato Rerun': 'https://ak.hypergryph.com/news/7369',
};

const globalNotice = /^https:\/\/(?:www\.)?arknights\.global\/news\/\d+\/?$/;
const cnNotice = /^https:\/\/ak\.hypergryph\.com\/news\/\d+(?:\.html|\/)?$/;

export function compileEventRewardNotices(events: readonly ScheduleEvent[], file: EventRewardsFile, loginOrundum: readonly LoginOrundum[]) {
  const loginEvents = new Set(loginOrundum.map(reward => reward.event));
  const notices: Record<string, EventRewardNotice> = {};
  for (const event of events) {
    if (!loginEvents.has(event.name) && !/rerun/i.test(event.name)) continue;
    const groups = file.events[event.name]?.groups ?? [];
    const sources = groups.filter(group => !group.inherited).map(group => group.source);
    const global = [event.global.timingSource, ...sources].find(url => url && globalNotice.test(url));
    const cn = [event.cn.timingSource, ...sources, archivedRerunNotices[event.name]].find(url => url && cnNotice.test(url));
    if (global || cn) notices[event.name] = { ...(global ? { global } : {}), ...(cn ? { cn } : {}) };
  }
  return notices;
}

/** The nightly compiler imports these reviewed, dated records from the same source as event supplements. */
export async function compileEventOrundum(banners: readonly UpcomingBanner[], events = getAllEvents()) {
  const file = await readShippedTable<EventRewardsFile>('event-rewards.json');
  const grants = [...launchGrants as AnnouncedOrundum[], ...((announcements as { orundumGrants?: AnnouncedOrundum[] }).orundumGrants ?? [])].filter(validAnnouncedOrundum);
  const byId = new Map(grants.map(grant => [grant.id, grant]));
  const loginOrundum = compileLoginOrundum(events, file);
  return { paidPacks: compilePaidPacks(file, banners, events), loginOrundum, announcedOrundum: [...byId.values()], eventRewardNotices: compileEventRewardNotices(events, file, loginOrundum) };
}

/** New deployments can render a previous content release while the next nightly export runs. */
export async function compatibleEventOrundum(page: { scheduledBanners: UpcomingBanner[] }) {
  const schedule = await readReleasedSchedule(page);
  return schedule ? compileEventOrundum(schedule.scheduledBanners, publishedEventWindows(schedule.events, schedule.eventRows))
    : compileEventOrundum(page.scheduledBanners);
}
