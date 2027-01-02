import lines from '../../.cache/story-supplement/storylines.json';
import { mangaId, type ReaderBookmark } from './readerBookmarks';
import { canonicalStoryPart, distinctStoryParts, isStoryPartRead } from './storyAliases';
import { readerLink, type Section, type StoryChapters } from './storyChapters';
import { externalStoryDestination } from './storyExternal';
import { filmPart } from './storyFilms';
import { readerUrl, STORY_CATEGORIES, type StoryCategory } from './storyLibrary';
import { validStoryPart } from './storyReplies';
import { byGlobalRelease, type ShelfEntry, type ShelfFilters } from './storyShelf';
import { setStoryPart, type StoryProgress } from './storyProgress';

type Storyline = { id: string; label: string; chapters: string[] };
export const storylines: Storyline[] = lines;
export type Guide = {
  scope: 'all' | 'matches' | 'storyline' | StoryCategory;
  order: 'oldest' | 'newest' | 'catalogue';
  line: string;
  skipped: string[];
};

export function startGuide(filters: ShelfFilters): Guide {
  const category = STORY_CATEGORIES.find(([id]) => id === filters.category)?.[0];
  return {
    scope: filters.q.trim() || filters.status ? 'matches' : category ?? 'all',
    order: filters.sort === 'newest' ? 'newest' : 'oldest', line: storylines[0]?.id ?? '', skipped: [],
  };
}

/** The shelf can contain episode-title matches in a different order.
 * Apply its membership only. Release ties retain original catalogue order. */
export function orderedStories(entries: ShelfEntry[], matches: ShelfEntry[], guide: Guide) {
  if (guide.scope === 'storyline') {
    const line = storylines.find(item => item.id === guide.line);
    const library = new Map(entries.map(entry => [entry.id, entry]));
    return line?.chapters.flatMap(id => library.get(id) ?? []) ?? [];
  }
  const names = guide.scope === 'matches' && new Set(matches.map(entry => entry.id));
  const selected = entries.filter(entry => names ? names.has(entry.id) :
    guide.scope === 'all' || guide.scope === entry.category);
  if (guide.order === 'catalogue') {
    return STORY_CATEGORIES.flatMap(([id]) => selected.filter(entry => entry.category === id));
  }
  return selected.sort(byGlobalRelease(guide.order));
}

export type NextPart = {
  entry: ShelfEntry; part: number; number: number; key: string;
  tag: Section[3]; code?: string; film?: boolean; external?: string; teaser?: boolean;
};

// Expose only numeric stage codes. Many interlude and operator sections
// have a second title in the code field that would give away a scene.
const stageCode = (code: string) => /^(?=.*\d)[A-Z0-9]+(?:[.-][A-Z0-9]+)+$/.test(code) ? code : undefined;

function item(entry: ShelfEntry, part: number, number: number, section?: Section): NextPart {
  const { id, category } = entry;
  const tag = section?.[3] ?? '', code = section?.[1] ?? '';
  const key = id + '/' + canonicalStoryPart(id, part);
  const row = { entry, part, number, key, tag, code: stageCode(code) };
  if (id === filmPart.chapter && part === filmPart.index && tag === 'before' && code === filmPart.code) return { ...row, film: true };
  // The 20 opening films and 19 collaboration scenes lack a local script.
  // The other seven intros are playable, including the legacy aliases.
  const destination = externalStoryDestination(id, section);
  if (destination) return { ...row, external: destination.href, teaser: destination.teaser };
  const teaser = part === 0 && tag === 'intro' && (category === 'main' || category === 'side');
  if ((teaser || id === 'limbus_pilgrimage') && entry.url === readerUrl(entry)) {
    return { ...row, external: readerLink(entry.url, part) };
  }
  return row;
}

/** Only the first eligible part is needed. A later bookmark cannot move
 * unread dialogue out of the way, and skipped IDs never become progress. */
export function nextUnread(ordered: ShelfEntry[], sections: StoryChapters, progress: StoryProgress, skips: string[]) {
  const skipped = new Set(skips);
  for (const entry of ordered) {
    const { id } = entry;
    const done = Object.hasOwn(progress, id) ? progress[id] : [];
    if (entry.category === 'manga') {
      if (!mangaId(id) || !entry.mangaChapters || !Number.isSafeInteger(entry.mangaChapters) || entry.mangaChapters > 9999) continue;
      for (let n = 1; n <= entry.mangaChapters; n++) {
        if (!done.includes(n) && !skipped.has(id + '/' + n)) return item(entry, n, n);
      }
      continue;
    }
    if (!Object.hasOwn(sections, id)) continue;
    for (const [index, section] of distinctStoryParts(id, sections[id]).entries()) {
      const [part] = section;
      if (!validStoryPart(id, part) || isStoryPartRead(id, part, done)) continue;
      const next = item(entry, part, index + 1, section);
      if (!skipped.has(next.key)) return next;
    }
  }
}

export function nextBookmark(next: NextPart, rows: ReaderBookmark[]) {
  return rows.find(([id, part]) => id === next.entry.id && id + '/' + canonicalStoryPart(id, part) === next.key);
}

export type GuideMark = { id: string; part: number; expected?: number[] };

/** Undo only our latest explicit mark in an unchanged chapter, preserving
 * progress imported or made in another tab for unrelated chapters. */
export function changeGuideMark(progress: StoryProgress, { id, part, expected }: GuideMark) {
  const read = progress[id] ?? [];
  if (expected ? expected.length !== read.length || expected.some((n, i) => n !== read[i])
    : isStoryPartRead(id, part, read)) return;
  const updated = setStoryPart(progress, id, part, !expected);
  return { progress: updated, undo: expected ? undefined : { id, part, expected: updated[id] } };
}
