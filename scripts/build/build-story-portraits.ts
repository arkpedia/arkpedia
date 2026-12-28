import type { StoryFrame, StoryLine, StoryPeople, StoryStats } from '../../lib/story/nativeStory';
import { actor } from './build-npc-archive';

interface Evidence {
  lines: number;
  direct: number;
  focus: number;
  conflict: boolean;
  otherActor: boolean;
  pictured: boolean;
  key: string;
}

export interface PortraitSet {
  artRevision: string;
  files: Record<string, string>;
}

/** Cropped story sprites are evidence for a local label, never evidence that
 * two people are the same. Do not borrow a face from a nearby/inherited frame,
 * an operator, or a label with conflicting explicitly focused portraits. */
export function storyPortraitIndex(set: PortraitSet, artRevision: string) {
  if (set.artRevision !== artRevision) throw Error('Portrait/reader art mismatch.');
  const evidence = new Map<string, Evidence>();
  function record(lines: StoryLine[]) {
    let frame: StoryFrame | undefined;
    for (const line of lines) {
      frame = line.frame ?? frame;
      if (!line.person) continue;
      const picture = actor(frame);
      const key = picture?.split(/[/$#.]/)[0];
      if (!key) continue;
      const current = evidence.get(line.person);
      if (!current && !line.frame) continue;
      const row = current ?? { lines: 0, direct: 0, focus: 0, conflict: false, otherActor: false, pictured: false, key };
      if (key !== row.key) {
        if (line.frame) row.otherActor = true;
        if (line.frame?.focus) row.conflict = true;
        continue;
      }
      row.lines++;
      if (line.frame) {
        row.direct++;
        if (set.files[key] === picture) row.pictured = true;
      }
      if (line.frame?.focus) row.focus++;
      evidence.set(line.person, row);
    }
  }

  function finish(people: StoryPeople, chapters: Iterable<StoryStats>) {
    const icons = new Map<string, string>();
    for (const person of people.cast) {
      if (person.icon || person.id.startsWith('char_') || people.journeys[person.id].length !== 1) continue;
      const row = evidence.get(person.id);
      if (!row?.pictured || row.conflict || row.lines < person.lines * .7) continue;
      // A changed focus is stronger evidence than a single actor on screen.
      // For single-actor stills require repeated cuts and near-total coverage.
      const single = row.direct >= 5 && row.lines >= person.lines * .9;
      const repeated = row.direct >= 12 && row.lines >= person.lines * .75;
      if (row.focus < 2 && (row.otherActor || (!single && !repeated))) continue;
      if (/\b(?:voice|broadcast|recording|speakerphone)\b/i.test(person.name)) continue;
      const { key } = row;
      const file = set.files[key];
      if (!/^avg_npc_[a-z0-9_]+$/.test(key) || !file || file.split(/[/$#.]/)[0] !== key) continue;
      const icon = '/local-story-portraits-v25/' + key + '.webp';
      person.icon = icon;
      icons.set(person.id, icon);
      (people.portraitArt ??= {})[icon] = file;
    }
    for (const chapter of chapters) {
      for (const { cast } of [chapter, ...chapter.sections]) {
        for (const member of cast) {
          const icon = icons.get(member.id);
          if (icon) member.icon = icon;
        }
      }
    }
  }
  return { record, finish };
}
