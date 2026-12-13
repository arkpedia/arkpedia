import { mergeMissingModeLaunches, scheduleModeRelease } from './modeReleases';
import type { EventRow, EventRowView } from './eventRows';
import { publishedArt } from '@/lib/art/publishedArt';
import { eventSkins } from '../events/eventSkins';
import { getAllSkins } from '../skins/skins';
import confirmed from '@/data/skin-availability-windows.json';
import rotations from '@/data/skin-shop-rotations.json';
import { loadAllEventYears } from '@/lib/events/loadEventsData';
import { PREDICTED_GAP_DAYS } from '@/lib/home/frontPageContent';
import { ScheduleEvent } from './scheduleTypes';

function scheduleEvents(events: ScheduleEvent[], allEvents = events): ScheduleEvent[] {
  // Even a single new mode must compete with every event name for an outfit's best match.
  const skins = getAllSkins(), names = allEvents.map(event => event.name);
  return events.map(event => ({ ...scheduleModeRelease(event, PREDICTED_GAP_DAYS), linkedSkinNames: event.linkedSkinNames ?? eventSkins(event.name, skins, names, { confirmed, rotations }).map(skin => skin.name) }));
}

export function getAllEvents(): ScheduleEvent[] {
  return scheduleEvents(loadAllEventYears() as ScheduleEvent[]);
}

/* The pure helpers live in ./scheduleDates, so browser code can use them without this module. */

/** Compatibility for a release exported before a new permanent-mode launch existed.
 * Only absent mode IDs can be added; existing release windows and timed events win. */
export function fillMissingModeLaunches<P extends { events: ScheduleEvent[]; eventRows: (EventRow | EventRowView)[] }>(props: P): P {
  const events = loadAllEventYears() as ScheduleEvent[];
  return mergeMissingModeLaunches(props, events, missing =>
    scheduleEvents(missing, events).map(event => ({ ...event, poster: publishedArt(event.poster) })));
}
