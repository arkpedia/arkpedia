import type { StoryJourney, StoryPeople, StoryStats } from '../../lib/story/nativeStory';
import { tally } from '../../lib/story/nativeStoryStats';
import type { NpcArchive } from '../../lib/story/npcArchive';
import type { StoryIdentity } from './build-story-operators';

/** Collapse verified labels in the People index only. Recompute first appearances
 * from the chapter's own section order, including aliases in the same scene. */
export function mergeStorySpeakers(archive: NpcArchive | undefined, people: StoryPeople,
  chapters: Map<string, StoryStats>, identities: StoryIdentity[] = []) {
  const cast = new Map(people.cast.map(speaker => [speaker.id, speaker]));
  const redirects = new Map<string, string>();
  const mergedNames = new Set<string>();
  const groups = [...identities];
  const bySource = new Map<string, StoryIdentity>();
  for (const group of groups) {
    for (const id of group.sources) {
      if (bySource.has(id)) throw Error('Conflicting story identity: ' + id);
      bySource.set(id, group);
    }
  }
  for (const npc of archive?.entries ?? []) {
    const { peopleId } = npc;
    if (!peopleId) continue;
    // A single reviewed alias can still be a title ("Chief Mate" for
    // Garcia). Use the archive name in People and keep the script wording.
    if (!npc.speakerIds && cast.get(peopleId)?.name === npc.name) continue;
    const speakerIds = npc.speakerIds ?? [peopleId];
    // A verified NPC alias may also be a playable operator. Flatten the
    // whole group before counting, so evidence and legacy links need one lookup.
    const matches = new Set(speakerIds.map(id => bySource.get(id)).filter(Boolean));
    if (matches.size > 1) throw Error('Ambiguous story identity: ' + npc.id);
    const match = [...matches][0];
    if (match) {
      for (const id of speakerIds) match.sources.add(id);
      match.aliases.add(npc.name);
    } else {
      groups.push({ id: peopleId, name: npc.name, icon: npc.icon, sources: new Set(speakerIds), aliases: new Set() });
    }
  }
  for (const { id: peopleId, name, icon, sources: ids, aliases: labels } of groups) {
    const primary = cast.get(peopleId) ?? { id: peopleId, name, icon, lines: 0, firstLine: 0 };
    cast.set(peopleId, primary);
    const appearances = new Map<string, StoryJourney>();
    for (const id of ids) {
      if (id !== peopleId) redirects.set(id, peopleId);
      if (!people.journeys[id]) continue;
      labels.add(cast.get(id)!.name);
      for (const entry of people.journeys[id]) {
        const previous = appearances.get(entry.chapter);
        if (previous) previous.lines += entry.lines;
        else appearances.set(entry.chapter, { ...entry });
      }
      if (id !== peopleId) {
        cast.delete(id);
        delete people.journeys[id];
        delete people.chapters[id];
      }
    }
    // Use reader chapter and section order. Never add unassigned lines
    // from a mixed label just because the NPC archive lists the same story.
    const journeys: StoryJourney[] = [];
    for (const [chapter, stats] of chapters) {
      const entry = appearances.get(chapter);
      if (!entry) continue;
      const first = stats.sections.find(part => part.cast.some(s => ids.has(s.id)))!;
      entry.firstPart = first.index;
      entry.firstLine = Math.min(...first.cast.filter(s => ids.has(s.id)).map(s => s.firstLine));
      journeys.push(entry);
    }
    if (journeys.length !== appearances.size) throw Error('Incomplete journey: ' + peopleId);
    labels.delete(name);
    primary.name = name;
    primary.aliases = [...labels];
    primary.chapterScoped = false;
    primary.lines = journeys.reduce((sum, entry) => sum + entry.lines, 0);
    primary.firstLine = journeys[0].firstLine;
    mergedNames.add(name);
    people.journeys[peopleId] = journeys;
    people.chapters[peopleId] = journeys.map(entry => entry.chapter);
  }
  if (!redirects.size) return;
  // Reader links keep the exact source ID and spoken label. Only add a
  // thumbnail where the source had none, so the link can open People.
  for (const stats of chapters.values()) {
    // Carry only this chapter's redirects so each episode can display one
    // portrait per verified person without downloading the global graph.
    for (const speaker of stats.cast) {
      const id = redirects.get(speaker.id);
      if (id) (stats.redirects ??= {})[speaker.id] = id;
    }
    for (const { cast: members } of [stats, ...stats.sections]) {
      for (const speaker of members) {
        const target = redirects.get(speaker.id);
        if (target && !speaker.icon) speaker.icon = cast.get(target)?.icon;
      }
    }
  }
  for (const speaker of cast.values()) {
    if (mergedNames.has(speaker.name) && !speaker.aliases) speaker.chapterScoped = true;
  }
  people.cast = [...cast.values()].sort((a, b) => b.lines - a.lines);
  people.redirects = Object.fromEntries(redirects);
  const totals = tally();
  for (const pair of people.pairs) {
    const a = redirects.get(pair.a) ?? pair.a;
    const b = redirects.get(pair.b) ?? pair.b;
    if (a !== b) totals.pair(a, b, pair.count);
  }
  people.pairs = totals.result().pairs;
}
