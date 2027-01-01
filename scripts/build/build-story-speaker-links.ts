import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StoryPeople, StorySpeaker, StoryStats } from '../../lib/story/nativeStory';
import type { NpcArchive } from '../../lib/story/npcArchive';
import { STORY_REVISION } from '../../lib/story/storyRelease';
import { impersonations } from './story-npc-aliases';

// Derive only the newly verified joins from a complete English recompile.
// The existing chapter splits are handled first in storySnapshot. Keep the
// raw portrait, line, and journey evidence in the immutable release.
const [pinned, fresh, option] = process.argv.slice(2);
if (!fresh || option && option !== '--check') throw Error('Expected pinned and fresh reader roots and optionally --check');
const read = (root: string, key: string) => JSON.parse(readFileSync(join(root, key + '.json'), 'utf8'));
const old: StoryPeople = read(pinned, 'people'), next: StoryPeople = read(fresh, 'people');
const archive: NpcArchive = read(pinned, 'npcs'), revised: NpcArchive = read(fresh, 'npcs');
assert.equal(archive.revision, revised.revision);
assert.equal(archive.artRevision, revised.artRevision);
assert.equal(archive.entries.length, revised.entries.length);
const sources = new Map<string, string[]>();
for (const [source, id] of Object.entries(next.redirects ?? {})) {
  if (old.redirects?.[source] === id) continue;
  assert.ok(old.journeys[source] && !old.redirects?.[source], 'Review mixed speaker ' + source);
  assert.ok(!next.journeys[source] && next.journeys[id], 'Unresolved ' + source);
  const group = sources.get(id) ?? [];
  group.push(source);
  sources.set(id, group);
}
const groups = [...sources].map(([id, members]) => {
  const { name, icon, profile } = next.cast.find(row => row.id === id)!;
  const previous = old.cast.find(row => row.id === id);
  // An optional development-only crop cannot become a pinned asset URL.
  const target: Partial<StorySpeaker> = { icon: icon?.startsWith('/local-story-portraits-') ? undefined : icon };
  if (previous?.name !== name) target.name = name;
  if (!previous && profile) target.profile = profile;
  return { id, ...target, members, chapters: next.chapters[id] };
});
// Split labels reused by two different people within a single chapter.
// Retain the real speaker's source ID, before any People aliases merge.
const exclusions = impersonations.map(({ chapter, parts, source }) => {
  const before: StoryStats = read(pinned, chapter), after: StoryStats = read(fresh, chapter);
  const original = before.cast.find(row => row.id === source)!;
  const current = after.cast.find(row => row.id === source)!;
  const first = after.sections.find(part => part.cast.some(row => row.id === source))!;
  const exchanges: Record<string, number> = {};
  let removed = 0;
  for (const index of parts) {
    const part = before.sections.find(row => row.index === index)!;
    removed += part.cast.find(row => row.id === source)!.lines;
    for (const { a, b, count } of part.pairs) {
      if (a !== source && b !== source) continue;
      const other = a === source ? b : a;
      exchanges[other] = (exchanges[other] ?? 0) + count;
    }
  }
  assert.equal(original.lines - removed, current.lines);
  return { chapter, parts, source, previous: original.lines, lines: current.lines,
    firstPart: first.index, firstLine: current.firstLine, exchanges };
});
const npcs = revised.entries.flatMap(({ id, aliases, peopleId, speakerIds, lines, journeys }) => {
  const before = archive.entries.find(entry => entry.id === id)!;
  if (before.lines === lines && before.peopleId === peopleId) return [];
  // Refer to unchanged original records by offset instead of duplicating them.
  const entries = journeys.map(row => {
    const index = before.journeys.findIndex(old => old.chapter === row.chapter);
    return index >= 0 && JSON.stringify(before.journeys[index]) === JSON.stringify(row) ? index : row;
  });
  return [{ id, aliases, peopleId, speakerIds, lines, journeys: entries, previous: before.lines }];
});
const header = { package: STORY_REVISION, revision: archive.revision, artRevision: archive.artRevision, profiles: old.cast.length };
const records = (rows: unknown[]) => rows.map(row => '    ' + JSON.stringify(row)).join(',\n');
const json = JSON.stringify(header, null, 2).slice(0, -2) +
  ',\n  "exclusions": [\n' + records(exclusions) + '\n  ],\n  "groups": [\n' + records(groups)
  + '\n  ],\n  "npcs": [\n' + records(npcs) + '\n  ]\n}\n';
const file = 'lib/story/pinnedSpeakerLinks.json';
if (option === '--check') assert.equal(readFileSync(file, 'utf8'), json, 'Regenerate ' + file);
else writeFileSync(file, json);
