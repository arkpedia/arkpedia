import type { StoryLine, StoryNameUse, StoryPeople } from '../../lib/story/nativeStory';
import { profileId } from '../../lib/story/storyConnections';

interface Appearance {
  person: string; speaker: string; part: number; firstLine: number; lines: number;
}

/** Keep one row per chapter, source identity and exact printed label until the
 * People redirects are known. Encounter order is reader order, even when part
 * numbers have gaps or several source identities converge on the same label. */
export function storyNameIndex() {
  const chapters = new Map<string, Map<string, Appearance>>();
  function record(chapter: string, part: number, lines: StoryLine[]) {
    const rows = chapters.get(chapter) ?? new Map<string, Appearance>();
    chapters.set(chapter, rows);
    for (const [index, { person, speaker, rowId }] of lines.entries()) {
      if (!person || !speaker) continue;
      const key = JSON.stringify([person, speaker]);
      const row = rows.get(key);
      if (row) row.lines++;
      else rows.set(key, { person, speaker, part, firstLine:rowId ?? index, lines: 1 });
    }
  }

  function finish(people: StoryPeople) {
    const profiles = new Map<string, Map<string, StoryNameUse[]>>();
    for (const [chapter, rows] of chapters) {
      for (const { person, speaker, lines, part, firstLine } of rows.values()) {
        const id = profileId(person, people.redirects);
        const index = people.journeys[id].findIndex(entry => entry.chapter === chapter);
        if (index < 0) throw Error('Missing journey for ' + id + ' in ' + chapter);
        const labels = profiles.get(id) ?? new Map<string, StoryNameUse[]>();
        const uses = labels.get(speaker) ?? [];
        const last = uses.at(-1);
        if (last?.[0] === index) last[1] += lines;
        else uses.push([index, lines, part, firstLine]);
        labels.set(speaker, uses);
        profiles.set(id, labels);
      }
    }
    for (const person of people.cast) {
      const labels = profiles.get(person.id);
      if (!labels) throw Error('No dialogue for ' + person.id);
      if (new Set([person.name, ...person.aliases ?? [], ...labels.keys()]).size < 2) continue;
      const journeys = people.journeys[person.id];
      const totals = journeys.map(() => 0);
      const names = Array.from(labels, ([name, uses]) => {
        let total = 0;
        for (const [index, lines] of uses) {
          totals[index] += lines;
          total += lines;
        }
        return { name, uses, total };
      });
      if (journeys.some((entry, index) => entry.lines !== totals[index]) ||
          totals.reduce((sum, count) => sum + count, 0) !== person.lines) throw Error('Dialogue mismatch for ' + person.id);
      person.names = names.sort((a, b) => b.total - a.total).map(({ name, uses }) => ({ name, uses }));
    }
  }
  return { record, finish };
}
