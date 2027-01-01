import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sceneImage, type StoryLine, type StoryPeople, type StoryStats } from '../../lib/story/nativeStory';
import { npcBySpeaker, type NpcArchive } from '../../lib/story/npcArchive';
import { appearanceStamp, type AppearanceIndex } from '../../lib/story/sharedAppearanceIndex';
import { visibleStoryIndices } from '../../lib/story/storyChoices';
import { profileId } from '../../lib/story/storyConnections';
import { STORY_REVISION } from '../../lib/story/storyRelease';
import { actor } from './build-npc-archive';

// Use the same sprite key as storyPortraitIndex. Keep costume and pose suffixes
// on the asset itself. Only expressions inside the same sprite set may vary.
function sprite(file: string) {
  const key = file.split(/[/$#.]/)[0];
  return /^(?:avg|avgnew|char|npc)_\w+$/.test(key) && key !== 'char_empty' ? key : undefined;
}

interface Evidence {
  person: number;
  story: number;
  part: number;
  line: number;
  file: string;
  focus: number;
  profile: boolean;
  strongest: number;
  rank: number;
}

export function sharedAppearanceIndex(people: StoryPeople, archive: NpcArchive) {
  const cast = new Map(people.cast.map((speaker, i) => [speaker.id, i]));
  const portraits = people.cast.map(({ id, icon }) => {
    const npc = npcBySpeaker(archive, id);
    if (npc?.artSpoiler) return;
    const files = npc ? npc.art : [icon && people.portraitArt?.[icon]];
    return new Set(files.filter((file): file is string => !!file && !!sceneImage(archive.artRevision, file, true)).map(sprite));
  });
  const groups = new Map<string, Map<number, Evidence>>();
  const seen = new Set<string>();

  function record(chapter: string, sections: Iterable<[number, StoryLine[]]>) {
    const totals = new Map<number, number>();
    const rows = new Map<string, Evidence>();
    for (const [part, lines] of sections) {
      const visible = new Set(visibleStoryIndices(lines, {}));
      const best = new Map<Evidence, { count: number; line: number; file: string; rank: number }>();
      for (const [position, { kind, frame, person: source, speaker, rowId }] of lines.entries()) {
        const line = rowId ?? position;
        if (!source || !speaker || kind !== 'dialogue') continue;
        const id = profileId(source, people.redirects);
        const person = cast.get(id);
        if (person === undefined) throw Error('Unresolved People ID: ' + id);
        seen.add(id);
        // Never inherit a scene from the previous speaker. A second visible
        // character is not a match unless the script explicitly puts them in focus.
        if (!frame || !portraits[person] || !/[\p{L}\p{N}]/u.test(speaker)
          || /\b(?:unknown|voice|speakerphone|recording|broadcast|unidentified)\b/i.test(speaker)) continue;
        const file = actor(frame);
        if (!file || !sceneImage(archive.artRevision, file, true)) continue;
        const key = sprite(file);
        if (!key) continue;
        const index = person + ':' + key;
        let row = rows.get(index);
        if (!row) {
          const story = people.journeys[id].findIndex(entry => entry.chapter === chapter);
          if (story === -1) throw Error('Missing journey for ' + id + ' in ' + chapter);
          row = { person, story, part, line, file, focus: 0, strongest: 0, rank: -1, profile: portraits[person].has(key) };
          rows.set(index, row);
        }
        // Prefer focused, unconditional, self-labelled dialogue, then the
        // episode with the most supporting cues. Keep its first matching line.
        const rank = (frame.focus ? 4 : 0) + (visible.has(position) ? 2 : 0) + Number(speaker === people.cast[person].name);
        const current = best.get(row);
        if (!current || rank > current.rank) best.set(row, { count: 1, line, file, rank });
        else if (rank === current.rank) current.count++;
        if (frame.focus) {
          row.focus++;
          totals.set(person, (totals.get(person) ?? 0) + 1);
        }
      }
      for (const [row, use] of best) {
        if (use.rank > row.rank || (use.rank === row.rank && use.count > row.strongest)) {
          Object.assign(row, { part, line: use.line, file: use.file, strongest: use.count, rank: use.rank });
        }
      }
    }
    for (const row of rows.values()) {
      // A direct script match corroborates gallery art. For roles without
      // that proof require repeat focus and a clear majority in this chapter.
      if (!row.profile && (row.focus < 2 || row.focus < (totals.get(row.person) ?? 0) * .7)) continue;
      const key = sprite(row.file)!;
      const group = groups.get(key) ?? new Map<number, Evidence>();
      const previous = group.get(row.person);
      if (!previous || row.rank > previous.rank || (row.rank === previous.rank && row.focus > previous.focus)) group.set(row.person, row);
      groups.set(key, group);
    }
  }

  function finish(): AppearanceIndex {
    if (seen.size !== cast.size) throw Error('Reader does not cover the People snapshot.');
    const result: AppearanceIndex = {
      revision: STORY_REVISION, artRevision: archive.artRevision, stamp: appearanceStamp(people), groups: {},
    };
    for (const group of groups.values()) {
      if (group.size < 2) continue;
      const uses = [...group.values()].sort((a, b) => a.person - b.person);
      result.groups[uses[0].file] = uses.map(({ person, story, part, line }) => [person, story, part, line]);
    }
    return result;
  }
  return { record, finish };
}

// node --import tsx scripts/build/build-shared-appearances.ts <pinned image checkout>/story-reader
export function buildSharedAppearances(dir: string) {
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
  if (git('rev-parse', 'HEAD') !== STORY_REVISION || git('status', '--short', '--', '.')) {
    throw Error('A clean story-reader from the pinned Story release is required.');
  }
  const read = (name: string) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
  const people: StoryPeople = read('people');
  const archive: NpcArchive = read('npcs');
  const builder = sharedAppearanceIndex(people, archive);
  let chapters = 0, sections = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'manga') continue;
    const chapter = entry.name;
    const stats: StoryStats = read(chapter);
    if (!stats.sections) continue;
    if (stats.revision !== archive.revision || stats.artRevision !== archive.artRevision) throw Error('Revision mismatch: ' + chapter);
    chapters++;
    sections += stats.sections.length;
    builder.record(chapter, stats.sections.map(({ index }) => [index, read(chapter + '/' + index)]));
  }
  const result = builder.finish();
  const groups = Object.values(result.groups);
  console.log({ chapters, sections, cast: people.cast.length, groups: groups.length, profiles: new Set(groups.flat().map(row => row[0])).size });
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = buildSharedAppearances(process.argv[2]);
  writeFileSync('lib/story/sharedAppearanceData.json', JSON.stringify(data) + '\n');
}
