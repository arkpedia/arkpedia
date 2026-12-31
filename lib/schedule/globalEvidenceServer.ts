import { loadAllEventYears } from '@/lib/events/loadEventsData';
import { resolveEventEvidence } from './canonical';
import type { ScheduleEvent } from './scheduleTypes';
import { readDataTable } from '@/lib/content/dataTable';
import type { RegionalSchedule, RegionalSchedules } from '@/lib/time/regional';

let globalEvidence: RegionalSchedule | undefined;

/** The export and prerender use the same EN evidence as the published
 * schedule. A cold Worker reads that release's page props asynchronously,
 * so it must neither assume a filesystem nor embed the regional table. */
export function getGlobalEvidence(): RegionalSchedule | undefined {
  if (process.env.ARKPEDIA_WORKER === '1' && typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') return;
  return globalEvidence ??= readDataTable<RegionalSchedules>('regional-schedules.json').servers.en;
}

/** Attach the same release's EN evidence before computing the localization
 * gap or deriving any event, shop, skin or banner window. */
export function getCalendarEvents(): ScheduleEvent[] {
  return resolveEventEvidence(loadAllEventYears() as ScheduleEvent[], getGlobalEvidence());
}
