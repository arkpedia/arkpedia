import { STORY_CATEGORIES, storySeason, type StoryLibraryEntry } from './storyLibrary';
import type { ChapterStatus } from './storyProgress';

export const SHELF_DEFAULTS = { q: '', category: '', sort: '', status: '' };
export type ShelfFilters = typeof SHELF_DEFAULTS;
export type ShelfEntry = StoryLibraryEntry & {
  name: string;
  lang?: string;
  progress?: ChapterStatus;
  state?: ChapterStatus['kind'];
  prefix?: string;
};

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();

export function storyShelf(entries: ShelfEntry[], filters: ShelfFilters, language: string) {
  const { category } = filters;
  const sort = ['newest', 'oldest', 'title'].includes(filters.sort) ? filters.sort : '';
  const status = ['hide-read', 'unread', 'partial', 'read'].includes(filters.status) ? filters.status : '';
  const needle = normalize(filters.q.trim()).replace(/^(?:is|integrated strategies)\s*#?\s*(\d+)\b/, 'is$1');
  const matches = entries.filter(entry => {
    if (category && entry.category !== category) return false;
    // Keep untracked links when excluding completed stories, but never call them unread.
    if (status === 'hide-read' ? entry.state === 'read' : status && entry.state !== status) return false;
    return !needle || normalize(`${storySeason(entry.id)} ${entry.title} ${entry.id} ${entry.name}`).includes(needle);
  });

  if (sort === 'title') {
    const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
    matches.sort((a, b) => collator.compare(a.name.slice(a.prefix?.length ?? 0), b.name.slice(b.prefix?.length ?? 0)));
  } else if (sort) {
    // ISO dates compare as text. Keep catalogue order on ties and unknown dates last in both directions.
    matches.sort(({ releaseDate: a }, { releaseDate: b }) => {
      if (!a || !b) return Number(!a) - Number(!b);
      return sort === 'newest' ? b.localeCompare(a) : a.localeCompare(b);
    });
  }
  const groups = sort ? [{ id: sort, entries: matches }]
    : STORY_CATEGORIES.map(([id]) => ({ id, entries: matches.filter(entry => entry.category === id) }));
  return { groups, matches, sort, status };
}
