import type { StoryPeople, StorySpeaker } from './nativeStory';
import { appearanceStamp, type AppearanceIndex } from './sharedAppearanceIndex';
import data from './sharedAppearanceData.json';
import { STORY_REVISION } from './storyRelease';
import { profileId } from './storyConnections';

export interface AppearanceUse {
  speaker: StorySpeaker;
  chapter: string;
  title: string;
  part: number;
  line: number;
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
  if (index.revision !== STORY_REVISION || index.stamp !== appearanceStamp(people)) return lookup;
  for (const [art, rows] of Object.entries(index.groups)) {
    const uses = rows.map(([person, story, part, line]) => {
      const speaker = people.cast[person];
      const { chapter, title, recordTitle } = people.journeys[speaker.id][story];
      return { speaker, chapter, title: recordTitle || title, part, line };
    });
    for (const self of uses) {
      const groups = lookup.get(self.speaker.id) ?? [];
      groups.push({ art, self, others: uses.filter(use => use !== self) });
      lookup.set(self.speaker.id, groups);
    }
  }
  return lookup;
}

export function sharedAppearances(people: StoryPeople, personId: string): SharedAppearance[] {
  let lookup = cache.get(people);
  if (!lookup) {
    lookup = appearanceLookup(people, data);
    cache.set(people, lookup);
  }
  return lookup.get(profileId(personId, people.redirects)) ?? [];
}
