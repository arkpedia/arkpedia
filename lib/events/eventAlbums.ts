import { readShippedFile } from '@/lib/content/shippedTable';
import { eventMusicKey } from '@/lib/music/pageMusic';

export interface EventAlbum {
  id: string;
  title: string;
  cover: string | null;
  operator?: string;
  /** In album order. Older content releases contain links only. */
  trackIds?: string[];
}

export type EventAlbumIndex = Record<string, EventAlbum[]>;

// The content compiler and app build each generate this small index. Published pages carry
// only the matching albums. Older exports use the deployment's index until the next cut.
export const EVENT_ALBUM_FILE = '_tables/event-albums.json';
let cached: EventAlbumIndex | undefined;
export async function eventAlbums(name: string) {
  cached ??= await readShippedFile<EventAlbumIndex>(`public/${EVENT_ALBUM_FILE}`, EVENT_ALBUM_FILE);
  // A rerun with its own debut carries a scoped list in addition to the launch entry.
  return cached[name] ?? cached[eventMusicKey(name)] ?? [];
}
