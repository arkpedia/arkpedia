import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { officialArt, type Calendar } from './calendar';
import { operatorSlug } from './operators';

export interface StoryLink {
  operatorId: string;
  eventId: string;
  /** Launch predates the calendar. Its stories carry their Event Center details here. */
  name?: string;
  cover?: string;
}

interface StoryCatalogue {
  operators?: { id: string; name: string; details?: unknown }[];
  characterStories?: { id: string; operatorId: string }[];
}

// Legacy portrait cutouts supply bookmark and board IDs only. The archive, operator
// pages and both makers share the same verified Event Center titles and pictures.
export function narrativeArtwork(catalogue: StoryCatalogue, links: StoryLink[], calendar: Calendar | null, hasArt: (path: string) => boolean) {
  const events = new Map(calendar?.versions.flatMap(version => version.entries.map(entry => [entry.id, entry] as const)));
  return links.flatMap(link => {
    const { operatorId, eventId } = link;
    const event = events.get(eventId);
    const operator = catalogue.operators?.find(op => op.id === operatorId && op.details);
    if (!operator || (event && (event.group !== 'event' || event.kind !== 'Narrative Event'))) return [];
    const story = event ?? (eventId.startsWith('1-0-') ? link : null);
    const cover = officialArt(story?.cover);
    if (!story?.name || !cover || (cover.startsWith('/') && (!cover.startsWith('/endfield/events/') || !hasArt(cover)))) return [];
    const id = catalogue.characterStories?.find(item => item.operatorId === operatorId)?.id ?? 'story-' + operatorSlug(operator.name);
    return [{ id, operatorId, operator: operator.name, name: story.name, image: cover.startsWith('/') ? encodeAssetPath(cover) : cover }];
  });
}
