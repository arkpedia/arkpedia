import { publishedEvents } from '@/lib/events/releasedEventWindows';
import { loadRelease, readPageProps } from '@/lib/content/release';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import type { FarmingEvent } from '@/lib/schedule/countdownWindows';
import { getEventMaterials } from '@/lib/schedule/eventMaterials';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
import { getCalendarEvents } from '@/lib/schedule/globalEvidenceServer';
import { PREDICTED_GAP_DAYS } from '@/lib/schedule/predictedGap';
import { isReleaseEstimate } from '@/lib/time/releaseTiming';

type EventMaterials = Record<string, Record<string, string>>;
type FarmingSchedule = {
  events: ScheduleEvent[];
  eventRows?: Pick<ScheduleEvent, 'name' | 'poster'>[];
  __contentTables: { event_materials: EventMaterials };
};

/** Prefer the exact run. Older records have only a curated set of three Tier 3
 * drops. Schedule also owns the projections for events without Global dates. */
export function farmingEvent(event: ScheduleEvent, table: EventMaterials): FarmingEvent | null {
  if (event.bannerName || event.modeId || event.externalGame) return null;
  const stages = event.stageDrops?.flatMap(({ code, materials }) => materials.map(material => ({ stageCode: code, material })))
    ?? Object.entries(getEventMaterials(event.name, table) ?? {}).map(([material, stageCode]) => ({ stageCode, material }));
  if (!stages.length) return null;
  const window = eventCalendarWindow(event.global, event.cn, PREDICTED_GAP_DAYS);
  if (!window) return null;
  stages.sort((a, b) => a.stageCode.localeCompare(b.stageCode, 'en', { numeric: true }));
  return { event: event.name, start: +window.start, end: +window.end, stages,
    releaseTiming: window.releaseTiming, estimated: isReleaseEstimate(window.releaseTiming) };
}

type Loaded = Awaited<ReturnType<typeof loadRelease>>;

/** Use the same immutable schedule as the page. Never combine published event
 * dates with a different release's drops, even if the content pointer moved. */
export async function farmingSchedule(release: string | undefined, loaded: Loaded): Promise<FarmingSchedule | null> {
  if (!release) return {
    events: getCalendarEvents(),
    __contentTables: { event_materials: (await import('@/data/event_materials.json')).default },
  };
  if (!loaded || loaded.context.release !== release) return null;
  const page = await readPageProps(loaded, '/schedule') as FarmingSchedule | null;
  if (!page) return null;
  const events = await publishedEvents(page, loaded);
  return events ? { ...page, events } : page;
}

/** Only the current event's stages are sent to its detail page. */
export async function eventFarmingWindow(name: string, release?: string): Promise<FarmingEvent | null> {
  const schedule = await farmingSchedule(release, release ? await loadRelease() : undefined);
  const event = schedule?.events?.find(row => row.name === name);
  return event ? farmingEvent(event, schedule?.__contentTables?.event_materials ?? {}) : null;
}
