import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StoryPeople, StoryStats } from '../../lib/story/nativeStory';
import { tally } from '../../lib/story/nativeStoryStats';
import { profileId } from '../../lib/story/storyConnections';

// The pinned reader predates this chapter. Add its verified visits to the
// expected graph without replacing any existing chapter or speaker evidence.
export function withRelaunchAnchor(people: StoryPeople, freshDir: string): StoryPeople {
  const file = join(freshDir, 'sandbox_2.json');
  if (!existsSync(file) || Object.values(people.chapters).some(ids => ids.includes('sandbox_2'))) return people;
  const chapter: StoryStats = JSON.parse(readFileSync(file, 'utf8'));
  const catalogue = JSON.parse(readFileSync(join(freshDir, 'catalogue.json'), 'utf8'));
  const order: string[] = catalogue.entries.map((entry: { id: string }) => entry.id);
  assert.ok(order.includes('sandbox_2'));
  assert.deepEqual(chapter.redirects, { sandbox_2_Vina: 'char_112_siege', sandbox_2_Stormeye: 'main_15_Stormeye' });
  const expected = structuredClone(people);
  expected.redirects = { ...expected.redirects, ...chapter.redirects };
  const canonical = (id: string) => profileId(id, chapter.redirects);
  const totals = tally();
  totals.merge(people);
  for (const { a, b, count } of chapter.pairs) totals.pair(canonical(a), canonical(b), count);
  expected.pairs = totals.result().pairs;
  for (const member of chapter.cast) {
    const id = canonical(member.id);
    const speaker = expected.cast.find(person => person.id === id);
    assert.ok(speaker, id);
    const first = chapter.sections.find(part => part.cast.some(row => row.id === member.id));
    assert.ok(first, id);
    const { lines, firstLine } = member;
    const visits = expected.journeys[id];
    assert.ok(!visits.some(row => row.chapter === 'sandbox_2'), id);
    visits.push({ chapter: 'sandbox_2', title: 'Relaunch Anchor', category: 'sandbox', lines, firstPart: first.index, firstLine });
    visits.sort((a, b) => order.indexOf(a.chapter) - order.indexOf(b.chapter));
    expected.chapters[id] = visits.map(row => row.chapter);
    speaker.lines += lines;
    speaker.firstLine = visits[0].firstLine;
    // A name use points into the ordered journey list. Operator records
    // following the new chapter move one slot, including other aliases.
    if (!speaker.names) continue;
    const index = expected.chapters[id].indexOf('sandbox_2');
    for (const label of speaker.names) {
      for (const use of label.uses) if (use[0] >= index) use[0]++;
    }
    const label = speaker.names.find(row => row.name === member.name);
    if (label) {
      label.uses.push([index, lines, first.index, firstLine]);
      label.uses.sort((a, b) => a[0] - b[0]);
    } else {
      // Windflit previously spoke only under his real name, Gantt Jr.
      assert.equal(member.name, speaker.name);
      speaker.names.push({ name: member.name, uses: [[index, lines, first.index, firstLine]] });
    }
  }
  return expected;
}
