import { publishedArt } from '@/lib/art/publishedArt';
import { getEventPoster } from '@/lib/schedule/eventPosterMatch';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import type { SkinCollection } from './skinCollections';

/** The event a shop belongs to: "<event> · <shop>", with any "[Side Story]"-style tag left off.
 *  components/skins/SkinPlanner.tsx groups its shops by the same name. */
export const skinShopEvent = (name: string) => name.replace(/^\[[^\]]*\]\s*/, '').split(' · ')[0];

/**
 * Each outfit shop's event poster, by the event's name, for the Skin Planner's event headings.
 * Server-side: only art the image repository has published, and only for the events the shops
 * name (a dozen or so short paths), so the page does not carry the whole schedule's posters.
 * A shop added in the browser (an announced one) or an event without a published poster has no
 * entry, and its heading shows its name alone.
 */
export function skinShopEventArt(collections: readonly SkinCollection[], events: ScheduleEvent[]): Record<string, string> {
  const art: Record<string, string> = {};
  for (const collection of collections) {
    const event = skinShopEvent(collection.name);
    if (Object.hasOwn(art, event)) continue;
    const poster = publishedArt(getEventPoster(event, events));
    if (poster) art[event] = poster;
  }
  return art;
}
