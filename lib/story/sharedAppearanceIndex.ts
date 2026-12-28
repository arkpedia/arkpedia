import { sourceHash } from '../i18n/siteText';
import type { StoryPeople } from './nativeStory';

// Offsets avoid shipping a second copy of speaker IDs, labels and story titles.
// Refuse offsets from a different cast order or journey list, including in local demos.
export function appearanceStamp(people: StoryPeople) {
  return sourceHash(JSON.stringify(people.cast.map(({ id, lines }) =>
    [id, lines, people.journeys[id]?.map(entry => entry.chapter)])));
}

export interface AppearanceIndex {
  revision: string;
  artRevision: string;
  stamp: string;
  /** Representative sprite file -> [cast index, journey index, reader part, reader line][] */
  groups: Record<string, number[][]>;
}
