import type { StoryPeople, StorySpeaker } from './nativeStory';
import { cleanName, profileId } from './storyConnections';
import type { StoryLibraryEntry } from './storyLibrary';
import type { ChapterStatus } from './storyProgress';
import { scenePlace, TERRA_ANCHORS, TERRA_LANDMARKS, TERRA_STORY_SITES, terraSearchKey } from './terraAtlas';
import type { TerraNode } from './terraGraph';

export type TerraStoryType = 'main' | 'side' | 'intermezzi' | 'vignette' | 'manga' | 'other';
type LayerType = TerraStoryType | 'mixed';
export interface LayerMark<T extends LayerType = LayerType> {
  progress?: 'read' | 'partial';
  bookmark?: boolean;
  /** Automatic resume position, which may coexist with a manual bookmark. */
  position?: boolean;
  character?: boolean;
  type?: T;
}

// The reader groups Intermezzi under "side". Keep the distinction by stable
// story ID, verified against the Intermezzo events in data/events/events_*.json.
const intermezzi = new Set(['act9d0', 'act18d0', 'act18d3', 'act17side', 'act25side', 'act33side', 'act37side']);
function storyType(entry?: StoryLibraryEntry): TerraStoryType {
  switch (entry?.category) {
    case 'main': return 'main';
    case 'mini': return 'vignette';
    case 'side': return intermezzi.has(entry.id) ? 'intermezzi' : 'side';
    case 'manga': return 'manga';
    default: return 'other';
  }
}

interface LayerInput {
  nodes: readonly TerraNode[];
  extras: readonly StoryLibraryEntry[];
  library: ReadonlyMap<string, StoryLibraryEntry>;
  chapters: {
    manga: ReadonlyMap<string, { comic: { id: string }; state: string; bookmark: unknown }>;
    progress?: (story: string) => ChapterStatus | undefined;
    bookmarks: ReadonlyMap<string, unknown>;
  };
  savedStories: ReadonlySet<string>;
  savedPlaces: ReadonlySet<string>;
  appearances: ReadonlySet<string>;
}

/** Reuse the reader's filtered unfinished positions, including a position
 * before the first completed part. Never project a comic onto nearby art. */
export function terraLayerMarks({ nodes, extras, library, chapters, savedStories, savedPlaces, appearances }: LayerInput) {
  const stories = new Map<string, LayerMark<TerraStoryType>>();
  const sites = new Map<string, LayerMark<TerraStoryType>>();
  function add(id: string, type: TerraStoryType, state: string | undefined, hasPosition: boolean) {
    const position = hasPosition && state !== 'read';
    const mark: LayerMark<TerraStoryType> = { type };
    if (state === 'read') mark.progress = 'read';
    else if (state === 'partial' || position) mark.progress = 'partial';
    if (position) mark.position = true;
    if (savedStories.has(id)) mark.bookmark = true;
    if (appearances.has(id)) mark.character = true;
    stories.set(id, mark);
    const site = TERRA_STORY_SITES[id];
    if (site) sites.set(site, savedPlaces.has(site) ? { ...mark, bookmark: true } : mark);
  }
  for (const node of nodes) {
    const book = chapters.manga.get(node.id);
    if (book) add(book.comic.id, 'manga', book.state, !!book.bookmark);
    else {
      const id = node.link?.story ?? node.id;
      add(id, node.manga ? 'manga' : storyType(library.get(id)), chapters.progress?.(id)?.kind, chapters.bookmarks.has(id));
    }
  }
  for (const entry of extras) add(entry.id, storyType(entry), chapters.progress?.(entry.id)?.kind, chapters.bookmarks.has(entry.id));
  return { stories, sites };
}

/** Roll up to the interactive overview pins. A local setting overrides
 * reading order (e.g. Lungmen in the Chernobog arc). Count unstarted
 * sites towards completion, but only aggregate enabled type symbols. */
export function terraCountryMarks(sites: ReadonlyMap<string, LayerMark>, nodes: readonly TerraNode[]) {
  const arcs = new Map(nodes.map(node => [node.link?.story, node.arcId]));
  const pins = new Set([...arcs.values(), 'lungmen']);
  const countries = new Map<string, LayerMark>();
  for (const [key, mark] of sites) {
    const site = TERRA_LANDMARKS[key];
    if (!site) continue;
    const place = scenePlace(site.story, '');
    // The landship has no pin. Use the territory of its illustrated tile
    // before falling back to its reading group.
    const region = place === 'rhodes-island' && site.ground?.region
      ? terraSearchKey(site.ground.region).replaceAll(' ', '-') : undefined;
    const pin = [key, place, region, arcs.get(site.story)].find(id => id && pins.has(id) && TERRA_ANCHORS[id]);
    if (!pin) continue;
    const current = countries.get(pin);
    if (!current) {
      countries.set(pin, { ...mark });
      continue;
    }
    if (mark.type) current.type = current.type && current.type !== mark.type ? 'mixed' : mark.type;
    if (current.progress !== mark.progress) current.progress = 'partial';
    if (mark.bookmark) current.bookmark = true;
    if (mark.position) current.position = true;
    if (mark.character) current.character = true;
  }
  return countries;
}

// The People index measures speaking parts per story. It does not track
// silent cameos or locate the speaker at a particular scene or landmark.
export function terraAppearances(people: StoryPeople | null | undefined, id: string) {
  const journeys = people?.journeys?.[profileId(id, people.redirects)];
  const chapters = new Set<string>();
  if (Array.isArray(journeys)) {
    for (const entry of journeys) if (entry?.lines > 0) chapters.add(entry.chapter);
  }
  return chapters;
}

// Build once per open search. Restrict the index to speakers with mapped
// dialogue and preserve source order, including people with identical names.
export function createTerraPeopleSearch(people: StoryPeople | null | undefined, stories: ReadonlyMap<string, LayerMark>) {
  const rows: { speaker: StorySpeaker; names: string[] }[] = [];
  if (Array.isArray(people?.cast) && people.journeys) {
    for (const speaker of people.cast) {
      const journeys = people.journeys[speaker.id];
      if (!Array.isArray(journeys) || !journeys.some(entry => entry?.lines > 0 && stories.has(entry.chapter))) continue;
      rows.push({ speaker, names: [speaker.name, ...speaker.aliases ?? []].map(cleanName) });
    }
  }
  return (query: string) => {
    const needle = cleanName(query);
    if (!needle) return rows.slice(0, 12).map(row => row.speaker);
    const exact: StorySpeaker[] = [], partial: StorySpeaker[] = [];
    for (const { speaker, names } of rows) {
      if (names.includes(needle)) exact.push(speaker);
      else if (!exact.length && partial.length < 20 && names.some(name => name.includes(needle))) partial.push(speaker);
    }
    return exact.length ? exact : partial;
  };
}
