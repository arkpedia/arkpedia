import type { StoryPeople, StorySpeaker } from './nativeStory';
import { appearanceStamp, type AppearanceIndex } from './sharedAppearanceIndex';
import data from './sharedAppearanceData.json';
import { STORY_REVISION } from './storyRelease';
import { appearanceSource } from './storySnapshot';
import { cleanName, matchesName, profileId } from './storyConnections';

interface AppearanceScene {
  chapter: string;
  title: string;
  part: number;
  line: number;
}
export interface AppearanceUse extends AppearanceScene {
  speaker: StorySpeaker;
  otherScenes?: AppearanceScene[];
}

export interface SharedAppearance {
  art: string;
  self: AppearanceUse;
  others: AppearanceUse[];
}

export const sharedArtRevision = data.artRevision;

// One lookup per loaded People snapshot. Each group stays independent even
// when a speaker uses more than one shared portrait across their stories.
const cache = new WeakMap<StoryPeople, Map<string, SharedAppearance[]>>();

export function appearanceLookup(people: StoryPeople, index: AppearanceIndex) {
  const lookup = new Map<string, SharedAppearance[]>();
  const source = appearanceSource(people);
  if (index.revision !== STORY_REVISION || index.stamp !== appearanceStamp(source)) return lookup;
  const visible = new Map(people.cast.map(person => [person.id, person]));
  for (const [art, rows] of Object.entries(index.groups)) {
    const seen = new Map<string, AppearanceUse>();
    for (const [person, story, part, line] of rows) {
      const { id } = source.cast[person];
      const { chapter, title, recordTitle } = source.journeys[id][story];
      const speaker = visible.get(profileId(id, people.redirects));
      if (!speaker || !people.journeys[speaker.id]?.some(item => item.chapter === chapter)) continue;
      const scene = { chapter, title: recordTitle || title, part, line };
      const previous = seen.get(speaker.id);
      if (previous) (previous.otherScenes ??= []).push(scene);
      else seen.set(speaker.id, { speaker, ...scene });
    }
    const uses = [...seen.values()];
    if (uses.length < 2) continue;
    for (const self of uses) {
      const groups = lookup.get(self.speaker.id) ?? [];
      groups.push({ art, self, others: uses.filter(use => use !== self) });
      lookup.set(self.speaker.id, groups);
    }
  }
  return lookup;
}

// Several legacy profile IDs may now resolve to one speaker. A story search
// should still show the matching scene, with only one row for that speaker.
export function matchingAppearances(uses: AppearanceUse[], needle: string) {
  if (!needle) return uses;
  return uses.flatMap(use => {
    if (matchesName(use.speaker, needle) || cleanName(use.title).includes(needle)) return [use];
    const scene = use.otherScenes?.find(row => cleanName(row.title).includes(needle));
    return scene ? [{ ...use, ...scene }] : [];
  });
}

export function sharedAppearances(people: StoryPeople, personId: string): SharedAppearance[] {
  let lookup = cache.get(people);
  if (!lookup) {
    lookup = appearanceLookup(people, data);
    cache.set(people, lookup);
  }
  return lookup.get(profileId(personId, people.redirects)) ?? [];
}
