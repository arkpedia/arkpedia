import { readShippedTable } from '../content/shippedTable';
import { readDataTable } from '../content/dataTable';
import type { StoryLibraryEntry } from './storyLibrary';
import type { StoryChapters } from './storyChapters';
import { assertStoryMap, type StoryMap } from './storyMap';
import { storyLibraryArt } from './storyLibraryArt';

type ChapterFile = { chapters: StoryChapters; completeLibrary?: boolean };
type LibraryFile = { entries: StoryLibraryEntry[] };

/** Build scripts have the source records on disk. Worker requests use the
 * matching deployment's static files when a release lacks this content. */
export function bundledStoryMap(map: unknown = readDataTable('story-map.json')): StoryMap {
  assertStoryMap(map);
  return map;
}

export function bundledStoryLibrary(): StoryLibraryEntry[] {
  return storyLibraryArt(readDataTable<LibraryFile>('story-library.json').entries, bundledStoryMap());
}

export async function shippedStoryMap() {
  return bundledStoryMap(await readShippedTable('story-map.json'));
}

export const shippedStoryChapters = () => readShippedTable<ChapterFile>('story-chapters.json');
export const shippedStoryLibrary = async () => (await readShippedTable<LibraryFile>('story-library.json')).entries;
