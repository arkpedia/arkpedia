/** Reading categories in Timo's reader, plus Arkpedia's official comics. */
export const STORY_CATEGORIES = [
  ['main', 'Main Story'], ['side', 'Side Stories'], ['mini', 'Vignettes'],
  ['manga', 'Manga'], ['rogue', 'Integrated Strategies'],
  ['sandbox', 'Reclamation Algorithm'], ['extra', 'Side Content'],
  ['record', 'Operator Records'], ['module', 'Modules'],
] as const;
export type StoryCategory = typeof STORY_CATEGORIES[number][0];
export interface StoryLibraryEntry {
  id: string;
  category: StoryCategory;
  title: string;
  /** First Global publication day, YYYY-MM-DD. Unknown dates remain absent. */
  releaseDate?: string;
  url: string;
  image?: string;
  imageKind?: 'portrait' | 'art';
  /** Added from the English game tables while Timo's catalogue lacked it (scripts/lib/story-library-from-tables.mjs). */
  from?: 'tables';
}

/** The game numbers Integrated Strategies themes from zero, including monthly records. */
export function storySeason(id: string) {
  const theme = /^rogue_(\d+)(?:_|$)/.exec(id);
  return theme ? 'IS' + (Number(theme[1]) + 1) : '';
}

/** The published library keeps complete links. Only page delivery can omit the default. */
export type StoryPageEntry = Omit<StoryLibraryEntry, 'url'> & { url?: string };
export const readerUrl = ({ category, id }: StoryPageEntry) => `https://arknights.timo.beer/story.html#${category}&${id}&0`;

export function storyPageEntries(entries: StoryLibraryEntry[]): StoryPageEntry[] {
  return entries.map(({ url, ...entry }) => url === readerUrl(entry) ? entry : { ...entry, url });
}

/** Older releases can still include fallback rows from the retired native reader. */
export function storyReaderEntries(entries: StoryPageEntry[]): StoryLibraryEntry[] {
  return entries.filter(entry => !entry.id.startsWith('native_'))
    .map(entry => ({ ...entry, url: entry.url ?? readerUrl(entry) }));
}
