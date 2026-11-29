import launchGrants from '@/config/announced-orundum.json';
import announcements from '@/data/event-announcements.json';
import { readShippedTable } from '@/lib/content/shippedTable';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { announcedRewards } from '@/lib/events/announcements';
import type { EventRewardsFile, TableRewardItem } from '@/lib/events/tableRewards';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { getAllEvents } from '@/lib/schedule/schedule';
import { DAY_MS, parseInstant, serverCalendarTime, serverDayBoundary } from '@/lib/time/servers.mjs';
import { validAnnouncedOrundum, type AnnouncedOrundum, type LoginOrundum } from './eventOrundum';
import { pullBannerKey } from './schedule';

const amount = (items: readonly TableRewardItem[]) => items.reduce((sum, item) =>
  item.id === '4003' && Number.isSafeInteger(item.count) && item.count > 0 ? sum + item.count : sum, 0);

export function compileLoginOrundum(events: readonly ScheduleEvent[], file: EventRewardsFile): LoginOrundum[] {
  return events.flatMap(event => {
    const entry = file.events[event.name];
    const groups = announcedRewards(event.name, entry?.groups ?? []).groups.filter(group => group.kind === 'login' && !group.inherited);
    const exact = groups.filter(group => (!group.region || group.region === 'Global') && entry?.region !== 'CN'
      && parseInstant(group.start) && parseInstant(group.end));
    const window = eventCalendarWindow(event.global, event.cn);
    return (exact.length ? exact : groups.filter(group => (group.region ?? entry?.region) === 'CN')).flatMap(group => {
      const activity = group.source.match(/(?:^|\s)activity_table ([\w-]+)$/)?.[1];
      const start = parseInstant(group.start), end = parseInstant(group.end);
      const singleClaim = !group.daily?.length && group.days === 1;
      const daily = group.daily?.map(amount) ?? (singleClaim ? [amount(group.items)] : []);
      if (!activity || !start || !end || end <= start || !daily.some(Boolean)) return [];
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
      return [{ activity, label: group.title, event: event.name, startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), estimated,
        daily, ...(singleClaim ? { singleClaim } : {}) }];
    });
  }).filter((reward, index, all) => all.findIndex(other => other.activity === reward.activity && other.startAt === reward.startAt) === index);
}

/** The nightly compiler imports these reviewed, dated records from the same source as event supplements. */
export async function compileEventOrundum() {
  const file = await readShippedTable<EventRewardsFile>('event-rewards.json');
  const grants = [...launchGrants as AnnouncedOrundum[], ...((announcements as { orundumGrants?: AnnouncedOrundum[] }).orundumGrants ?? [])].filter(validAnnouncedOrundum);
  const byId = new Map(grants.map(grant => [grant.id, grant]));
  return { loginOrundum: compileLoginOrundum(getAllEvents(), file), announcedOrundum: [...byId.values()] };
}

/** New deployments can render a previous content release while the next nightly export runs. */
export async function compatibleEventOrundum() {
  const release = await loadRelease();
  if (!release) return compileEventOrundum();
  const schedule = await readPageProps(release, '/schedule');
  if (!Array.isArray(schedule?.events)) return compileEventOrundum();
  const compiled = await compileEventOrundum();
  const names = new Set((schedule.events as ScheduleEvent[]).map(event => pullBannerKey(event.name)));
  return { ...compiled, loginOrundum: compiled.loginOrundum.filter(row => names.has(pullBannerKey(row.event))) };
}
