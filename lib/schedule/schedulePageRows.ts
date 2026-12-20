import { packSkinArtwork, restoreSkinArtwork } from '@/lib/skins/skinArtworkRows';
import type { Skin } from '@/lib/skins/skinTypes';
import { packRegionalPage, restoreRegionalPage } from '@/lib/time/regionalPage';
import type { EventRow, EventRowView, ExportedTimelineOperator, PullBannerWindows } from './eventRows';
import type { ScheduleEvent } from './scheduleTypes';

type CalendarRow = EventRow | EventRowView;
interface SchedulePage {
  events: ScheduleEvent[];
  skins: Skin[];
  eventRows: CalendarRow[];
  operators: ExportedTimelineOperator[];
  pullBanners?: PullBannerWindows;
}
interface WireRow {
  name: string | number;
  poster: string | null | 0;
  dateRange: string | 0;
}
type Wire = Omit<SchedulePage, 'eventRows'> & { eventRows: WireRow[]; __eventRefs?: boolean };
const fields = ['events', 'operators', 'skins', 'eventRows', 'pullBanners'] as const;

/** Only reference a field that is identical to the calendar record. A local
 * poster, forecast label or old row without a matching event stays literal. */
export function packSchedulePage(props: SchedulePage) {
  const page = packRegionalPage(props);
  const fallback = () => packSkinArtwork(page, 'skins', fields);
  if (!Array.isArray(page.events) || !Array.isArray(page.eventRows)
    || page.events.some(event => !event)
    || page.eventRows.some(row => typeof row?.name !== 'string' || typeof row.poster === 'number' || typeof row.dateRange === 'number')) {
    return fallback();
  }
  const names = new Map(page.events.map((event, i) => [event.name, i]));
  const eventRows = page.eventRows.map((row): WireRow => {
    const index = names.get(row.name);
    if (index === undefined) return row;
    const event = page.events[index];
    return {
      ...row, name: index,
      poster: row.poster && row.poster === event.poster ? 0 : row.poster,
      dateRange: typeof row.dateRange === 'string' && row.dateRange === event.global?.dateRange ? 0 : row.dateRange,
    };
  });
  const packed = packSkinArtwork({ ...page, eventRows, __eventRefs: true }, 'skins', fields);
  return '__rowFields' in packed && packed.__rowFields.includes('eventRows') ? packed : fallback();
}

export function restoreSchedulePage<P extends Wire>(props: P) {
  const page = restoreSkinArtwork(restoreRegionalPage(props));
  if (!page.__eventRefs) return page;
  const restored = { ...page };
  delete restored.__eventRefs;
  // Only marked rows are fresh objects from the top-level column reader.
  for (const row of page.eventRows) {
    if (typeof row.name === 'string') continue;
    const event = page.events[row.name];
    row.name = event.name;
    if (row.poster === 0) row.poster = event.poster;
    if (row.dateRange === 0) row.dateRange = event.global.dateRange!;
  }
  return restored;
}
