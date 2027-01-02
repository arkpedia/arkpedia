import { STORY_CATEGORIES, storySeason, type StoryLibraryEntry } from './storyLibrary';
import type { ChapterStatus } from './storyProgress';
import type { StoryMark } from './storyMarks';
import type { Section, StoryChapters } from './storyChapters';
import { battleStages } from './storyBattle';
import { loreRoutes } from './storyLore';
import { storyStageLinks } from './storyStageLinks';
import { canonicalStoryPart, storyAliases } from './storyAliases';

export const SHELF_DEFAULTS = { q: '', category: '', sort: '', status: '' };
export type ShelfFilters = typeof SHELF_DEFAULTS;
export type ShelfEntry = StoryLibraryEntry & {
  name: string;
  lang?: string;
  progress?: ChapterStatus;
  state?: ChapterStatus['kind'];
  mark?: StoryMark;
  prefix?: string;
  mangaChapters?: number;
  matchedPart?: { index:number; battle?:never; stage?:never; route?:never; label:string } |
    { index?:never; battle:string; stage?:never; route?:never; label:string } |
    { index?:never; battle?:never; stage:string; route?:never; label:string } |
    { index?:never; battle?:never; stage?:never; route:string; label:string };
};

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—−]/g, '-');
type LocalTitle = (id: string, code: string, name: string, index?: number | string) => string | undefined;

/** Stable ties and unknown dates last, in both the list and reading guide. */
export function byGlobalRelease(order: 'oldest' | 'newest') {
  return ({ releaseDate: a }: ShelfEntry, { releaseDate: b }: ShelfEntry) => {
    if (!a || !b) return Number(!a) - Number(!b);
    return order === 'newest' ? b.localeCompare(a) : a.localeCompare(b);
  };
}

/** Use the published index even when the catalogue skips a battle slot. */
export function shelfPart(id: string, parts: readonly Section[], query: string, title?: LocalTitle, lang?: string): ShelfEntry['matchedPart'] {
  const needle = normalize(query.trim());
  if (!needle) return;
  const stage = /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(needle);
  function matches(code:string, name:string, local?:string) {
    return (stage && normalize(code) === needle) || normalize(stage ? name : [code, name].join(' ')).includes(needle) ||
      (local && normalize(stage ? local : [code, local].join(' ')).includes(needle));
  }
  // The exact alias "Opening" must find Prologue before the partial match Grand Opening.
  const aliases = storyAliases(id).flatMap(([alternate, index, name]) =>
    parts.some(row => row[0] === index) ? [{ index, name, local:title?.(id, name, name, alternate) }] : []);
  for (const { index, name, local } of aliases) {
    if (normalize(name) === needle || (local && normalize(local) === needle)) return { index, label:local || name };
  }
  for (const [index, code, name] of parts) {
    const local = title?.(id, code, name, index);
    if (matches(code, name, local)) {
      const primary = canonicalStoryPart(id, index);
      return { index:primary !== index && parts.some(row => row[0] === primary) ? primary : index,
        label: [code, local || name].filter(Boolean).join(' · ') };
    }
  }
  for (const { index, name, local } of aliases) {
    if (matches('', name, local)) return { index, label:local || name };
  }
  for (const battle of battleStages(id)) {
    if (!parts.some(([index]) => index === battle.anchor)) continue;
    const { code, title:name } = battle;
    const local = title?.(id, code, name, battle.id);
    if (matches(code, name, local)) {
      return { battle:battle.id, label:[code, local || name].join(' · ') };
    }
  }
  if (id === 'act1sandbox' || id === 'sandbox_1') {
    const route = loreRoutes(id, lang).find(route => parts.some(([index]) => index === route.after) &&
      (route.id === needle || matches('', route.title, route.local)));
    if (route) return { route:route.id, label:route.local ?? route.title };
  }
  // An operation without an episode opens its verified stage page list.
  // Keep actual episodes and in-battle transcripts ahead of the link.
  if (stage && !battleStages(id).some(battle => normalize(battle.code) === needle)) {
    const link = storyStageLinks(id).find(([code]) => normalize(code) === needle);
    if (link) return { stage:link[1], label:link[0] };
  }
}

export function storyShelf(entries: ShelfEntry[], filters: ShelfFilters, language: string,
  sections?: StoryChapters, title?: LocalTitle) {
  const { category } = filters;
  const sort = ['newest', 'oldest', 'title'].includes(filters.sort) ? filters.sort : '';
  const status = ['hide-read', 'hide-unread', 'unread', 'partial', 'read', 'later', 'rated'].includes(filters.status) ? filters.status : '';
  // Exclusions keep untracked links. A personal choice never changes reading progress.
  function selected(entry: ShelfEntry) {
    switch (status) {
      case 'hide-read': return entry.state !== 'read';
      case 'hide-unread': return entry.state !== 'unread';
      case 'later': return entry.mark?.later;
      case 'rated': return !!entry.mark?.stars;
      default: return !status || entry.state === status;
    }
  }
  const needle = normalize(filters.q.trim()).replace(/^(?:is|integrated strategies)\s*#?\s*(\d+)\b/, 'is$1');
  const matches: ShelfEntry[] = [];
  const episodeMatches: ShelfEntry[] = [];
  for (const entry of entries) {
    if (category && entry.category !== category) continue;
    if (!selected(entry)) continue;
    if (!needle || normalize(`${storySeason(entry.id)} ${entry.title} ${entry.id} ${entry.name}`).includes(needle)) {
      matches.push(entry);
    } else if (entry.category !== 'manga' && sections && Object.hasOwn(sections, entry.id)) {
      const matchedPart = shelfPart(entry.id, sections[entry.id], needle, title, entry.lang);
      if (matchedPart) (sort ? matches : episodeMatches).push({ ...entry, matchedPart });
    }
  }
  // A direct chapter or operator match precedes incidental episode text.
  matches.push(...episodeMatches);

  if (sort === 'title') {
    const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
    matches.sort((a, b) => collator.compare(a.name.slice(a.prefix?.length ?? 0), b.name.slice(b.prefix?.length ?? 0)));
  } else if (sort === 'oldest' || sort === 'newest') matches.sort(byGlobalRelease(sort));
  const groups = sort ? [{ id: sort, entries: matches }]
    : STORY_CATEGORIES.map(([id]) => ({ id, entries: matches.filter(entry => entry.category === id) }));
  return { groups, matches, sort, status };
}

/** Count titles with known progress across the full catalogue, even when
 * search, filters or lazy mounting hide some of the list. */
export function readingStats(entries: ShelfEntry[]) {
  const total = { read: 0, partial: 0, unread: 0 };
  const counts = new Map(STORY_CATEGORIES.map(([id]) => [id, { ...total }]));
  for (const { category, state } of entries) {
    if (!state) continue;
    counts.get(category)![state]++;
    total[state]++;
  }
  const groups = [...counts].filter(([, row]) => row.read || row.partial || row.unread);
  return { groups, total };
}
