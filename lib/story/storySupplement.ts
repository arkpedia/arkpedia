import pin from '../../config/story-supplement.json';
import reader from '../../.cache/story-supplement/reader.json';
import type { StoryJourney, StoryNameUse, StoryPeople, StoryStats } from './nativeStory';
import type { NpcEntry } from './npcArchive';
import { tally } from './nativeStoryStats';
import { appearanceStamp } from './sharedAppearanceIndex';
import { supplementedReader } from './storyRelease';

type Visit = typeof reader.visits[number];
const visits = new Map(reader.visits.map(row => [row.id, row]));
const { title, chapter } = reader;

export function withAnchorContinuation(stats: StoryStats, id: string): StoryStats {
  if (!supplementedReader || id !== 'main_17' || stats.next || stats.revision !== reader.revision ||
      stats.artRevision !== reader.artRevision) return stats;
  return { ...stats, next: { chapter, part: 0 } };
}

function insert(list: StoryJourney[], { lines, firstPart, firstLine, before }: Visit) {
  const updated = [...list];
  updated.splice(before.at, 0, { chapter, title, category: 'sandbox', lines, firstPart, firstLine });
  return updated;
}

// The standalone archive has two of the chapter's speakers. Preserve its
// existing art, spoiler policy, profile and every earlier dialogue label.
export function withAnchorNpc(npc: NpcEntry): NpcEntry {
  const entry = npc.peopleId && visits.get(npc.peopleId);
  if (!supplementedReader || !entry || !['npc_Sharp', 'npc_Stormeye'].includes(npc.id) ||
      npc.lines !== entry.before.lines || npc.journeys.length !== entry.before.chapters ||
      npc.journeys.some(row => row.chapter === chapter)) return npc;
  const speakerIds = entry.id !== entry.source ? [...new Set([...npc.speakerIds ?? [], entry.source])] : npc.speakerIds;
  return { ...npc, speakerIds, lines: npc.lines + entry.lines, journeys: insert(npc.journeys, entry) };
}

// Add the 30 visits together, after resolving the old package's aliases.
// Journey offsets in names are local to the person. The shared appearance
// index continues to use the original, unmodified snapshot.
export function withAnchorPeople(raw: StoryPeople, people: StoryPeople): StoryPeople {
  if (!supplementedReader || appearanceStamp(raw) !== pin.peopleStamp) return people;
  const cast = new Map(people.cast.map(person => [person.id, person]));
  if (!reader.visits.every(({ id, before }) => cast.get(id)?.lines === before.lines &&
      people.journeys[id]?.length === before.chapters && !people.chapters[id]?.includes(chapter))) return people;
  const journeys = { ...people.journeys }, chapters = { ...people.chapters };
  for (const entry of reader.visits) {
    const { id, lines, name, firstPart, firstLine, before: { at } } = entry;
    const person = cast.get(id)!;
    const list = insert(people.journeys[id], entry);
    journeys[id] = list;
    chapters[id] = list.map(row => row.chapter);
    const names = person.names?.map(label => ({ ...label, uses: label.uses.map(
      ([index, ...rest]): StoryNameUse => [index >= at ? index + 1 : index, ...rest],
    ) }));
    if (names) {
      const label = names.find(row => row.name === name);
      const use: StoryNameUse = [at, lines, firstPart, firstLine];
      if (label) label.uses = [...label.uses, use].sort((a, b) => a[0] - b[0]);
      else names.push({ name, uses: [use] });
    }
    cast.set(id, { ...person, lines: person.lines + lines, firstLine: list[0].firstLine, ...(names && { names }) });
  }
  const redirects: Record<string, string> = { ...people.redirects, ...reader.redirects };
  const totals = tally();
  totals.merge(people);
  for (const { a, b, count } of reader.pairs) totals.pair(redirects[a] ?? a, redirects[b] ?? b, count);
  return { ...people, cast: [...cast.values()].sort((a, b) => b.lines - a.lines),
    chapters, journeys, redirects, pairs: totals.result().pairs };
}
