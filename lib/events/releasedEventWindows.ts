import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import type { EventRow } from '@/lib/schedule/eventRows';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';

/** Adapters for older event consumers that accept ScheduleEvent. Preserve
 * every exact window. For a CN-only projection, carry the published row's
 * window and provenance instead of recalculating the lag at request time. */
export function publishedEventWindows(events: ScheduleEvent[], rows: readonly EventRow[]) {
  const forecasts = new Map(rows.filter(row => row.isPredicted && !row.modeId && !row.bannerName).map(row => [row.name, row]));
  return events.map(event => {
    const row = forecasts.get(event.name);
    if (!row || event.global.startAt || !Number.isFinite(row.start) || !Number.isFinite(row.end)) return event;
    return { ...event, global: { ...event.global, dateRange: row.dateRange, releaseTiming: row.releaseTiming ?? 'cn-estimate' as const,
      startAt: new Date(row.start).toISOString(), endAt: new Date(row.end).toISOString() } };
  });
}

export async function publishedEvents(page: object, release?: Parameters<typeof readReleasedSchedule>[1]) {
  const schedule = await readReleasedSchedule(page, release);
  return schedule && publishedEventWindows(schedule.events, schedule.eventRows);
}
