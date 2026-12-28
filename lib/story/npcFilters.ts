import type { NpcEntry } from './npcArchive';

export const NPC_DEFAULTS = { q: '', category: '', story: '', art: '', bio: '', sort: 'lines', dir: '' };
export type NpcFilters = typeof NPC_DEFAULTS;
export const NPC_SORTS = ['name', 'lines', 'stories', 'art'] as const;
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const clean = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘]/g, "'").trim();

export const npcSort = (value: string) => NPC_SORTS.find(key => key === value) ?? 'lines';
export function npcDirection({ sort, dir }: NpcFilters) {
  return dir === 'asc' || dir === 'desc' ? dir : sort === 'name' ? 'asc' : 'desc';
}

export function npcStories(entries: NpcEntry[], category: string) {
  const stories = new Map<string, string>();
  for (const npc of entries) for (const entry of npc.journeys) {
    if (category && entry.category !== category) continue;
    stories.set(entry.chapter, entry.recordTitle ? entry.recordTitle + ' · ' + entry.title : entry.title);
  }
  return [...stories].map(([value, label]) => ({ value, label })).sort((a, b) => byName.compare(a.label, b.label));
}

export function filterNpcs(entries: NpcEntry[], filters: NpcFilters) {
  const { q, category, story, art, bio } = filters;
  const query = clean(q);
  const sort = npcSort(filters.sort);
  const direction = npcDirection(filters) === 'desc' ? -1 : 1;
  const metric = (entry: NpcEntry) => sort === 'art' ? entry.art.length : sort === 'stories' ? entry.journeys.length : entry.lines;
  return entries.filter(entry => {
    if (query && !clean(entry.name).includes(query) && !entry.aliases?.some(name => clean(name).includes(query))) return false;
    if (category === 'none' && entry.journeys.length) return false;
    // Story and type must match one appearance, even for people in several types of stories.
    if ((story || (category && category !== 'none')) && !entry.journeys.some(journey =>
      (!category || journey.category === category) && (!story || journey.chapter === story))) return false;
    if (art === 'multiple' && entry.art.length < 2) return false;
    if (art === 'single' && entry.art.length !== 1) return false;
    if (art === 'portrait' && entry.art.length) return false;
    return bio !== '1' || !!entry.profile;
  }).sort((a, b) => {
    const names = byName.compare(a.name, b.name);
    return sort === 'name' ? direction * names : direction * (metric(a) - metric(b)) || names;
  });
}
