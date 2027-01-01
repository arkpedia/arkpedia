import { readShippedFile, readShippedTable } from '../content/shippedTable';
import { readDataTable } from '../content/dataTable';
import type { StoryLibraryEntry } from './storyLibrary';
import type { StoryChapters } from './storyChapters';
import { assertStoryMap, type StoryMap } from './storyMap';
import { storyLibraryArt } from './storyLibraryArt';
import dates from '@/.cache/story-supplement/dates.json';

type ChapterFile = { chapters: StoryChapters; completeLibrary?: boolean };
type LibraryFile = { entries: StoryLibraryEntry[] };

/** Manga-only consumers can read the board without loading a reader catalogue. */
function storyBoard(map: unknown): StoryMap {
  assertStoryMap(map);
  if (!map.manga) return map;
  const manga = map.manga.map(comic => {
    const releaseDate = (dates.manga as Record<string, string>)[comic.id];
    return releaseDate && !comic.releaseDate ? { ...comic, releaseDate } : comic;
  });
  return { ...map, manga };
}

/** The board prints Relaunch Anchor on the cover but omits its destination.
 * Bind the cover once for Terra, the diagram and the chapter picker. Use the
 * same reader catalogue as the library, including any custom reader URL. */
function linkCovers(map: StoryMap, entries: StoryLibraryEntry[]) {
  const cover = map.elements.find(row => row.type === 'picture' && row.id === 'MAHdC2AP9x8' && !row.link);
  if (cover?.type !== 'picture') return map;
  const entry = entries.find(row => row.id === 'sandbox_2');
  const link = entry ? { title: entry.title, story: entry.id, url: entry.url }
    : { title: 'Relaunch Anchor', url: null };
  return { ...map, elements: map.elements.map(row => row === cover ? { ...cover, link } : row) };
}

export function storyMapAndLibrary(board: StoryMap, entries: StoryLibraryEntry[]) {
  const map = linkCovers(board, entries);
  return { map, library: storyLibraryArt(entries, map) };
}

function bundledStoryRecords() {
  const { entries } = readDataTable<LibraryFile>('story-library.json');
  return { map: linkCovers(storyBoard(readDataTable('story-map.json')), entries), entries };
}

/** Build scripts resolve the two bundled tables together. An explicitly
 * supplied board waits for its own catalogue, which may be a different pin. */
export function bundledStoryMap(map?: unknown): StoryMap {
  return map === undefined ? bundledStoryRecords().map : storyBoard(map);
}

export function bundledStoryLibrary(): StoryLibraryEntry[] {
  const { map, entries } = bundledStoryRecords();
  return storyLibraryArt(entries, map);
}

// A non-Worker regeneration has neither data/ nor an ASSETS binding. Keep its
// imports behind the build-time flag so the Worker omits all three JSON files.
export async function shippedStoryMap() {
  const map = process.env.ARKPEDIA_WORKER === '1'
    ? await readShippedTable('story-map.json')
    : (await import('@/data/story-map.json')).default;
  return storyBoard(map);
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

/** Local builds and content exports use the exact chapter slots and titles
 * that produced their scripts. Older builds only have the external tables. */
export async function shippedReaderCatalogue(): Promise<ChapterFile & LibraryFile> {
  const generated = await readShippedFile<(ChapterFile & LibraryFile) | null>(
    'public/story-reader/catalogue.json', 'story-reader/catalogue.json',
  ).catch(() => null);
  if (generated) return generated;
  const [catalogue, entries] = await Promise.all([shippedStoryChapters(), shippedStoryLibrary()]);
  return { ...catalogue, entries };
}
