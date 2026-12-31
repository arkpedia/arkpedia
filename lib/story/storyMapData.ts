import { readShippedFile, readShippedTable } from '../content/shippedTable';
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

// A non-Worker regeneration has neither data/ nor an ASSETS binding. Keep its
// imports behind the build-time flag so the Worker omits all three JSON files.
export async function shippedStoryMap() {
  const map = process.env.ARKPEDIA_WORKER === '1'
    ? await readShippedTable('story-map.json')
    : (await import('@/data/story-map.json')).default;
  return bundledStoryMap(map);
}

export async function shippedStoryChapters(): Promise<ChapterFile> {
  const [catalogue, native] = await Promise.all([
    process.env.ARKPEDIA_WORKER === '1' ? readShippedTable<ChapterFile>('story-chapters.json')
      : import('@/data/story-chapters.json').then(data => data.default as unknown as ChapterFile),
    // Only the small lookup of native-only groups. Older builds have none.
    readShippedFile<StoryChapters>('public/story-reader/native-sections.json', 'story-reader/native-sections.json').catch(() => ({})),
  ]);
  return { ...catalogue, chapters: { ...native, ...catalogue.chapters } };
}

export async function shippedStoryLibrary() {
  const library = process.env.ARKPEDIA_WORKER === '1'
    ? await readShippedTable<LibraryFile>('story-library.json')
    : (await import('@/data/story-library.json')).default as unknown as LibraryFile;
  return library.entries;
}
