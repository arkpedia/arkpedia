import { readPublishedContentPageProps } from '../content/release';
import { readShippedTable } from '../content/shippedTable';
import type { EventVideo, EventVideosFile } from './eventVideos';

/** Published pages carry their own PVs. Older page records borrow the deployment's video
 * catalogue. An asset outage must not replace a known list with an empty one. */
export async function eventVideoSource(name: string, published?: EventVideo[]): Promise<EventVideo[]> {
  if (published) return published;
  try { return (await readShippedTable<EventVideosFile>('event-videos.json')).events[name] ?? []; }
  catch (error) {
    const page = await readPublishedContentPageProps<{videos?: EventVideo[]}>('/events/' + encodeURIComponent(name));
    if (page?.videos) return page.videos;
    throw error; // Leave an existing generated page in place until the source is readable.
  }
}
