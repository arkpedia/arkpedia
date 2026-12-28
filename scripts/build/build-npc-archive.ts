import type { StoryFrame, StoryJourney, StoryLine, StoryPeople, StorySpeaker, StoryStats } from '../../lib/story/nativeStory';
import { isNpcArchive, type NpcArchive, type NpcEntry } from '../../lib/story/npcArchive';

type SourceEntry = Omit<NpcEntry, 'journeys' | 'lines' | 'peopleId' | 'speakerIds'> & {
  roles?: Record<string, string[]>;
  focus?: Record<string, string>;
};
interface Source { revision: string; artRevision: string; entries: SourceEntry[] }
type Chapter = Pick<StoryJourney, 'chapter' | 'title' | 'category' | 'recordTitle'>;
interface Role { entry: NpcEntry; focus?: string }

// Namesakes of playable characters. These reviewed roles are scoped to
// specific scenes. A matching operator name or an inherited frame is not proof.
function npcRole(chapter: string, part: number, name: string, frame?: StoryFrame) {
  if (name === 'Lin' && ['act5d0', 'act16d5', 'act23side', 'story_lmlee_set_1'].includes(chapter)) return 'npc_Rat_King';
  if (name === 'Frost' && ['act3d0', 'act12d0', 'act17side'].includes(chapter)) return 'npc_Frost_(Alive_Until_Sunset)';
  // The epilogue switches from the operator back to Houei mid-section.
  if (chapter === 'act50side' && (name === 'Midnight' || name === 'Midnight?')
    && ((part >= 1 && part <= 16) || (part === 17 && actor(frame)?.startsWith('avg_npc_2101_1/')))) return 'npc_Midnight_(Houei)';
  // Take a Bow: the teacher addresses Lucian until the voice stops. Only
  // afterwards does the narration name Lucian as the new Tragodia.
  if (chapter === 'act43side' && part === 17 && name === 'Tragodia') return 'npc_Tragodia';
}

export function actor(frame?: StoryFrame) {
  if (frame?.focus) return frame[frame.focus];
  const visible = [frame?.l, frame?.m, frame?.r].filter(Boolean);
  return visible.length === 1 ? visible[0] : undefined;
}

/** Join reviewed roles to the same parsed rows as the reader. A homonym in another
 * story, or an operator on the same page as their namesake, is not a match. */
export function npcArchiveBuilder(source: Source, revision: string, artRevision: string) {
  if (source.revision !== revision || source.artRevision !== artRevision) throw Error('NPC/reader source revision mismatch.');
  const roles = new Map<string, Map<string, Role>>();
  const labels = new Map<NpcEntry, Map<string, number>>();
  const entries = source.entries.map(({ roles: claims = {}, focus, ...record }) => {
    const entry: NpcEntry = { ...record, lines: 0, journeys: [] };
    // Only the complete line audit in finish() can establish speaker links.
    delete entry.peopleId;
    delete entry.speakerIds;
    const aliases = [...new Set([...(record.aliases ?? []), ...Object.keys(claims)])].filter(label => label !== entry.name);
    if (aliases.length) entry.aliases = aliases;
    labels.set(entry, new Map());
    for (const [name, chapters] of Object.entries(claims)) {
      for (const id of chapters) {
        const scope = roles.get(id) ?? new Map<string, Role>();
        if (scope.has(name)) throw Error('Duplicate NPC role: ' + id + ' / ' + name);
        scope.set(name, { entry, focus: focus?.[name] });
        roles.set(id, scope);
      }
    }
    return entry;
  });

  const byId = new Map(entries.map(entry => [entry.id, entry]));
  function reviewed(chapter: string, part: number, name: string, frame?: StoryFrame) {
    const id = npcRole(chapter, part, name, frame);
    return id ? byId.get(id) : undefined;
  }
  function identify(chapter: string, part: number, name: string, frame?: StoryFrame) {
    const entry = reviewed(chapter, part, name, frame);
    if (!entry) return;
    // Keep the existing chapter URL for the tentative name, which does not
    // collide with a playable operator ID.
    const id = name === 'Midnight?' ? chapter + '_' + name : entry.id;
    return { id, name: id === entry.id ? entry.name : name, icon: entry.icon };
  }

  function record(chapter: Chapter, part: number, lines: StoryLine[]) {
    const scope = roles.get(chapter.chapter);
    let frame: StoryFrame | undefined;
    for (const [i, line] of lines.entries()) {
      frame = line.frame ?? frame;
      if (!line.speaker || !line.person) continue;
      const role = scope?.get(line.speaker);
      const entry = reviewed(chapter.chapter, part, line.speaker, frame)
        ?? (role?.focus && actor(frame)?.split(/[/$#.]/)[0] !== role.focus ? undefined : role?.entry);
      if (!entry) continue;
      if (entry.name !== line.speaker && !entry.aliases?.includes(line.speaker)) (entry.aliases ??= []).push(line.speaker);
      const counts = labels.get(entry)!;
      counts.set(line.person, (counts.get(line.person) ?? 0) + 1);
      const previous = entry.journeys.at(-1);
      if (previous?.chapter === chapter.chapter) previous.lines++;
      else entry.journeys.push({ ...chapter, firstPart: part, firstLine: i, lines: 1 });
      entry.lines++;
    }
  }

  function finish(people: StoryPeople): NpcArchive {
    // Only expose a graph link when the whole People label belongs to one NPC.
    // Never attach operator graph profiles or profile details to their namesakes.
    const totals = new Map(people.cast.map(s => [s.id, s.lines]));
    for (const [entry, counts] of labels) {
      const ids = [...counts].filter(([id, n]) => !id.startsWith('char_') && totals.get(id) === n)
        .sort((a, b) => b[1] - a[1]).map(([id]) => id);
      // An archive ID can also name a different, mixed People label.
      // Prefer an existing verified ID, never synthesize one from the name.
      if (ids.length) entry.peopleId = ids.includes(entry.id) ? entry.id : ids[0];
      if (ids.length > 1) entry.speakerIds = ids;
    }
    const result = { revision, artRevision, entries };
    if (!isNpcArchive(result)) throw Error('Invalid NPC archive.');
    return result;
  }
  return { identify, record, finish };
}

/** Copy only the audited portrait onto each cast. Preserve the original speaker
 * IDs, labels and counts, including distinct local names for the same NPC. */
export function fillNpcPortraits(archive: NpcArchive, people: StoryPeople, chapters: Iterable<StoryStats>) {
  const icons = new Map<string, string>();
  for (const npc of archive.entries) {
    for (const id of npc.speakerIds ?? (npc.peopleId ? [npc.peopleId] : [])) {
      if (icons.has(id) || id.startsWith('char_')) throw Error('Invalid NPC speaker assignment: ' + id);
      icons.set(id, npc.icon);
    }
  }
  function fill(cast: StorySpeaker[]) {
    for (const speaker of cast) {
      const icon = icons.get(speaker.id);
      if (icon && !speaker.icon) speaker.icon = icon;
    }
  }
  fill(people.cast);
  for (const chapter of chapters) {
    fill(chapter.cast);
    for (const section of chapter.sections) fill(section.cast);
  }
}
