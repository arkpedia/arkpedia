import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import type { ReleaseTiming } from '@/lib/time/releaseTiming';
import type { FarmingEventsTable } from './farmingMethod';

type CalendarEvent = { name: string; start: Date | number; end: Date | number; isPredicted: boolean; releaseTiming?: ReleaseTiming };
type Deadline = { name: string; end: string; endAt?: string; releaseTiming?: ReleaseTiming };
const enDay = (time: number | Date) => serverCalendarTime(new Date(time), 'en').toISOString().slice(0, 10);

/** The farming table owns material counts, never independent deadlines.
 * Old exports include a small subset of banners and pre-datamine estimates. */
export function alignFarmingCalendar(table: FarmingEventsTable, calendar: readonly CalendarEvent[], deadlines: readonly Deadline[]): FarmingEventsTable {
  const events = new Map(calendar.map(row => [row.name, row]));
  const banners = new Map(deadlines.map(row => [row.name, row]));
  return {
    ...table,
    events: table.events.map(event => {
      const row = events.get(event.name);
      if (!row || !Number.isFinite(+row.start) || !Number.isFinite(+row.end)) return event;
      return { ...event, start: enDay(row.start), end: enDay(row.end), startAt: +row.start, endAt: +row.end,
        estimated: row.isPredicted, ...(row.releaseTiming && { releaseTiming: row.releaseTiming }) };
    }).sort((a, b) => a.start.localeCompare(b.start)),
    banners: table.banners.flatMap(({ name }) => {
      const row = banners.get(name);
      return row ? [{ name, end: row.end, ...(row.endAt && { endAt: Date.parse(row.endAt) }),
        ...(row.releaseTiming && { releaseTiming: row.releaseTiming }) }] : [];
    }).sort((a, b) => a.end.localeCompare(b.end)),
  };
}

export async function withFarmingCalendar<P extends { __contentTables?: Record<string, unknown> }>(props: P) {
  const table = props.__contentTables?.['farming-events'] as FarmingEventsTable | undefined;
  if (!table || table.banners.some(row => row.releaseTiming)) return props;
  const schedule = await readReleasedSchedule(props);
  if (!schedule) return props;
  return { ...props, __contentTables: { ...props.__contentTables,
    'farming-events': alignFarmingCalendar(table, schedule.eventRows, schedule.scheduledBanners) } };
}
