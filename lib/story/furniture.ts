import pin from '../../config/story-related.json';
import { normalizeForSearch } from '@/lib/search/searchNormalize';
import { isStoryLanguage, type StoryLanguage } from './readerLanguage';
import { furnitureEvents } from './relatedLinks';
import { readStoryTextShard } from './storyTextShard';

export type FurnitureText = [name: string, description: string, english?: 1];
export interface FurnitureGroup {
  id: string;
  title: FurnitureText | null;
  items: FurnitureText[];
}

/** One local file per explicitly requested language. Never put the search,
 * progress or the current chapter in a request, even in the Referer. */
export async function loadFurniture(language: StoryLanguage, signal: AbortSignal, fetchImpl = fetch) {
  if (signal.aborted || !isStoryLanguage(language)) return;
  const url = '/story-reader-supplement/' + pin.revision + '/furniture/' + language + '.json';
  const data = await readStoryTextShard({ url, hash: pin.hashes[language] }, 1024 * 1024, signal, fetchImpl) as
    { version: number; revision: string; language: string; groups: FurnitureGroup[] } | undefined;
  if (!signal.aborted && data?.version === 1 && data.revision === pin.source && data.language === language) return data.groups;
}

function normalize(text: string) {
  return normalizeForSearch(text.normalize('NFKC').replace(/<\/?i>/g, '')).replace(/\s+/g, ' ').trim();
}

// Index once per language selection. A set name or its event finds the
// entire set. A description match reveals the particular piece in context.
export function indexFurniture(groups: FurnitureGroup[], individual: string) {
  const words = (row: FurnitureText) => row[0] + '\n' + row[1];
  return groups.map(group => {
    const events = furnitureEvents(group.id);
    const title = (group.title ? words(group.title) : individual) + '\n' + events.join('\n');
    return { group, events, title: normalize(title), pieces: group.items.map(item => normalize(words(item))) };
  });
}

export function searchFurniture(index: ReturnType<typeof indexFurniture>, query: string) {
  const needle = normalize(query);
  const matches = (text: string) => needle ? text.includes(needle) : !query.trim();
  const groups = index.flatMap(({ group, title, pieces, events }) => {
    const items = matches(title) ? group.items : group.items.filter((_, i) => matches(pieces[i]));
    return items.length ? [{ ...group, items, events }] : [];
  });
  // Keep the standalone collection within reach without scrolling past
  // every theme. Retain canonical order when searching.
  if (!query.trim() && groups.length > 1 && groups.at(-1)?.id === '') groups.unshift(groups.pop()!);
  return groups;
}
