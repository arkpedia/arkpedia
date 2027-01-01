import { normalizeForSearch } from '../search/searchNormalize';
import type { StoryJourney, StoryPeople, StorySpeaker, StoryStats } from './nativeStory';
import type { TerraStop } from './terraChronology';

export interface Connection { speaker: StorySpeaker; count: number }

// The compiler namespaces local labels by chapter. A verified portrait does
// not make those labels globally unique.
export function isChapterSpeaker(speaker: StorySpeaker) {
  return speaker.chapterScoped ?? (!speaker.id.startsWith('char_') && !speaker.id.startsWith('npc_'));
}

export function profileId(id: string, redirects?: StoryPeople['redirects']) {
  return redirects && Object.hasOwn(redirects, id) ? redirects[id] : id;
}

/** Dialogue keeps every alias. Only the compact episode strip is grouped.
 * Rank by combined lines, retaining the leading spoken label for the link.
 * Unrelated roles can share a generic sprite. Show that picture once, too. */
export function castPortraits(cast: StorySpeaker[], redirects?: StoryPeople['redirects']) {
  const portraits = new Map<string, StorySpeaker>();
  for (const speaker of cast) {
    if (!speaker.icon) continue;
    const id = profileId(speaker.id, redirects);
    const current = portraits.get(id);
    if (current) current.lines += speaker.lines;
    else portraits.set(id, { ...speaker });
  }
  const used = new Set<string>();
  return [...portraits.values()].sort((a, b) => b.lines - a.lines).filter(speaker => {
    if (used.has(speaker.icon!)) return false;
    used.add(speaker.icon!);
    return true;
  }).slice(0, 5);
}

export function cleanName(name: string) {
  return normalizeForSearch(name.trim());
}

export function matchesName(speaker: StorySpeaker, query: string, exact = false) {
  const match = (name: string) => exact ? cleanName(name) === query : cleanName(name).includes(query);
  return match(speaker.name) || speaker.aliases?.some(match);
}

export function connections(people: StoryPeople, speakers: Map<string, StorySpeaker>, id: string) {
  const result: Connection[] = [];
  for (const { a, b, count } of people.pairs) {
    if (a !== id && b !== id) continue;
    const speaker = speakers.get(a === id ? b : a);
    if (speaker) result.push({ speaker, count });
  }
  return result.sort((a, b) => b.count - a.count);
}

// Chapter overlap only narrows the files we have to open. An episode needs
// its own measured pair and a real line to offer a reader link.
export function exchanges(stats: StoryStats, left: string, right: string, redirects?: StoryPeople['redirects']) {
  return stats.sections.flatMap(section => {
    let line = Infinity, count = 0;
    for (const pair of section.pairs) {
      const a = profileId(pair.a, redirects), b = profileId(pair.b, redirects);
      if (pair.firstLine === undefined || !((a === left && b === right) || (b === left && a === right))) continue;
      line = Math.min(line, pair.firstLine);
      count += pair.count;
    }
    return count ? [{ section, line, count }] : [];
  });
}

export function journeyCategoryKey(category: string) {
  if (category === 'sandbox' || category === 'rogue') return `category.${category}` as const;
  return category === 'main' ? 'people.main' : category === 'mini' ? 'people.mini' : 'people.side';
}

export function journeyStops(entries: StoryJourney[], chronology: TerraStop[]) {
  return entries.map(entry => {
    const stops = chronology.filter(event => event.story === entry.chapter);
    // A chapter with multiple settings needs an exact episode match.
    const stop = stops.find(event => event.part === entry.firstPart) ?? (stops.length === 1 ? stops[0] : undefined);
    return { entry, stop };
  }).sort((a, b) => (a.stop?.date ?? '9999').localeCompare(b.stop?.date ?? '9999', 'en', { numeric: true }));
}
