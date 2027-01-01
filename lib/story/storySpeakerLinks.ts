import type { StoryJourney, StoryNameUse, StoryPair, StoryPeople, StorySpeaker, StoryStats } from './nativeStory';
import type { NpcArchive } from './npcArchive';
import { tally } from './nativeStoryStats';
import links from './pinnedSpeakerLinks.json';
import { STORY_REVISION } from './storyRelease';
import { withAnchorNpc } from './storySupplement';

const active = links.package === STORY_REVISION;
const owners = new Map(links.groups.flatMap(group => [group.id, ...group.members].map(id => [id, group] as const)));

type Exclusion = typeof links.exclusions[number];
function withoutExchanges(pairs: StoryPair[], cut: Exclusion) {
  const amounts: Record<string, number | undefined> = cut.exchanges;
  return pairs.flatMap(pair => {
    if (pair.a !== cut.source && pair.b !== cut.source) return [pair];
    const change = amounts[pair.a === cut.source ? pair.b : pair.a];
    if (!change) return [pair];
    return change < pair.count ? [{ ...pair, count: pair.count - change }] : [];
  });
}

// The immutable chapter still owns its dialogue labels and poses. Give an
// alias the canonical icon only if it never had a thumbnail of its own.
export function linkedChapter(stats: StoryStats, chapter: string) {
  if (!active || stats.revision !== links.revision || stats.artRevision !== links.artRevision) return stats;
  // The reader keeps the mask and printed label, but a second wearer must
  // never inherit the first person's profile, dialogue or exchanges.
  const cut = links.exclusions.find(row => row.chapter === chapter);
  if (cut && stats.cast.some(row => row.id === cut.source && row.lines === cut.previous)) {
    stats = { ...stats, pairs: withoutExchanges(stats.pairs, cut),
      cast: stats.cast.map(row => row.id !== cut.source ? row : { ...row, lines: cut.lines, firstLine: cut.firstLine }),
      sections: stats.sections.map(part => !cut.parts.includes(part.index) ? part : {
        ...part, cast: part.cast.filter(row => row.id !== cut.source),
        pairs: part.pairs.filter(row => row.a !== cut.source && row.b !== cut.source),
      }) };
  }
  const missing = stats.cast.filter(row => {
    const group = owners.get(row.id);
    return group && (row.id !== group.id && !stats.redirects?.[row.id] || !row.icon && group.icon);
  });
  if (!missing.length) return stats;
  const redirects = { ...stats.redirects };
  for (const { id } of missing) {
    const target = owners.get(id)!.id;
    if (target !== id) redirects[id] = target;
  }
  const portrait = (speaker: StorySpeaker) => {
    const group = owners.get(speaker.id);
    return !speaker.icon && group?.icon ? { ...speaker, icon: group.icon } : speaker;
  };
  return { ...stats, redirects, cast: stats.cast.map(portrait),
    sections: stats.sections.map(part => ({ ...part, cast: part.cast.map(portrait) })) };
}

function earlier(a: StoryJourney, b: StoryJourney) {
  return a.firstPart < b.firstPart || (a.firstPart === b.firstPart && a.firstLine < b.firstLine);
}

// Update only the snapshot's private copies, after the chapter-specific
// splits. A shared chapter counts once, with its earliest actual line. Name
// uses point into this new journey order, including for the old primary ID.
export function joinPinnedSpeakers(original: StoryPeople, cast: Map<string, StorySpeaker>,
  journeys: StoryPeople['journeys'], chapters: StoryPeople['chapters'], redirects: Record<string, string>, pairs: StoryPair[]) {
  if (!active || original.cast.length !== links.profiles) return pairs;
  let changed = false;
  for (const cut of links.exclusions) {
    const { source, chapter, previous, firstPart, firstLine, lines } = cut;
    const entry = cast.get(source);
    if (!entry || !journeys[source].some(visit => visit.chapter === chapter && visit.lines === previous)) continue;
    journeys[source] = journeys[source].map(visit => visit.chapter === chapter ? { ...visit, firstPart, firstLine, lines } : visit);
    cast.set(source, { ...entry, lines: entry.lines - previous + lines, firstLine: journeys[source][0].firstLine });
    pairs = withoutExchanges(pairs, cut);
    changed = true;
  }
  for (const group of links.groups) {
    const { id, members } = group;
    const primary = cast.get(id);
    const name = group.name ?? primary?.name;
    if (!name || members.some(source => !cast.has(source) || redirects[source])) continue;
    const sources = primary ? [id, ...members] : members;
    const rows = new Map<string, StoryJourney>();
    const labels = new Map<string, StoryNameUse[]>();
    const aliases = new Set<string>();
    for (const source of sources) {
      const entry = cast.get(source)!;
      aliases.add(entry.name);
      for (const alias of entry.aliases ?? []) aliases.add(alias);
      const visits = journeys[source];
      for (const visit of visits) {
        const previous = rows.get(visit.chapter);
        if (!previous) rows.set(visit.chapter, visit);
        else rows.set(visit.chapter, { ...(earlier(visit, previous) ? visit : previous), lines: previous.lines + visit.lines });
      }
      const spoken = entry.names ?? [{ name: entry.name, uses: visits.map((row, i): StoryNameUse =>
        [i, row.lines, row.firstPart, row.firstLine]) }];
      for (const label of spoken) {
        const uses = labels.get(label.name) ?? [];
        for (const [index, count, part, line] of label.uses) {
          uses.push([group.chapters.indexOf(visits[index].chapter), count, part, line]);
        }
        labels.set(label.name, uses);
      }
    }
    if (rows.size !== group.chapters.length || !group.chapters.every(key => rows.has(key))) continue;
    for (const source of members) {
      redirects[source] = id;
      cast.delete(source);
      delete journeys[source];
      delete chapters[source];
    }
    const visits = group.chapters.map(key => rows.get(key)!);
    chapters[id] = [...group.chapters];
    journeys[id] = visits;
    aliases.delete(name);
    const total = (uses: StoryNameUse[]) => uses.reduce((sum, use) => sum + use[1], 0);
    const names = [...labels].map(([name, uses]) => ({ name, uses: uses.sort((a, b) => a[0] - b[0]) }))
      .sort((a, b) => total(b.uses) - total(a.uses));
    cast.set(id, { ...primary, id, name, chapterScoped: false, icon: primary?.icon ?? group.icon,
      profile: primary?.profile ?? group.profile, aliases: [...aliases], names: aliases.size ? names : undefined,
      firstLine: visits[0].firstLine, lines: visits.reduce((sum, row) => sum + row.lines, 0) });
    changed = true;
  }
  if (!changed) return pairs;
  const totals = tally();
  for (const pair of pairs) {
    const a = redirects[pair.a] ?? pair.a, b = redirects[pair.b] ?? pair.b;
    if (a !== b) totals.pair(a, b, pair.count);
  }
  return totals.result().pairs;
}

// The standalone NPC archive also links back to People. Keep every archived
// pose and spoiler setting, and restore only reviewed aliases and visits.
export function linkedNpcArchive(archive: NpcArchive): NpcArchive {
  if (!active || archive.revision !== links.revision || archive.artRevision !== links.artRevision) return archive;
  const entries = archive.entries.map(npc => {
    const change = links.npcs.find(row => row.id === npc.id);
    if (!change || change.previous !== npc.lines || (npc.lines === change.lines && npc.peopleId === change.peopleId)) return npc;
    const { aliases, peopleId, speakerIds, lines } = change;
    const journeys = change.journeys.map(row => typeof row === 'number' ? npc.journeys[row] : row);
    if (!journeys.every(Boolean) || journeys.reduce((sum, row) => sum + row.lines, 0) !== lines) return npc;
    return { ...npc, aliases, peopleId, speakerIds, lines, journeys };
  });
  return { ...archive, entries: entries.map(withAnchorNpc) };
}
