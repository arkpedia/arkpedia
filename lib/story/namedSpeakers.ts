import type { StoryJourney, StoryNameUse, StoryPeople, StorySpeaker, StoryStats } from './nativeStory';
import namedSpeakerIds from './namedSpeakerIds.json';

// Positive identities only. The roster contains NPC archive People IDs and
// individually reviewed chapter IDs (including names without portraits).
// Review new names by chapter, never by matching a label or icon filename.
const named = new Set(namedSpeakerIds);

// Each identifies themself in this specific EN script. The spoken label
// stays on the reader line. A title in a different chapter proves nothing.
const localNames = new Map([
  ['act42side_Matriarch', 'Keph'], // 4:81. The quoted 'Matriarch' in part 18 is the First Saint.
  ['act51side_Ursine Officer', 'Captain Chicherin'], // 16:189
  ['story_lin_set_1_President Lee', 'Lee Man-Heng'], // 0:92
  ['story_puzzle_set_1_New Teacher', 'Ms. Louise'], // 0:7
  ['story_saga_set_1_Tianshi Apprentice', 'Tianshi Li'], // 0:99–103
  ['story_texas_set_1_Mafia Boss', 'Enrico'], // 0:227
]);

export function namedProfile(person: StorySpeaker, name: string, visits: StoryJourney[], chapterScoped = false): StorySpeaker {
  if (name === person.name) return person;
  const uses = visits.map((row, i): StoryNameUse => [i, row.lines, row.firstPart, row.firstLine]);
  return { ...person, name, chapterScoped, aliases: [...new Set([person.name, ...person.aliases ?? []])],
    names: person.names ?? [{ name: person.name, uses }] };
}

export function isNamedSpeaker(id: string, redirects?: StoryPeople['redirects']) {
  const person = redirects && Object.hasOwn(redirects, id) ? redirects[id] : id;
  return /^char_\d+_\w+$/.test(person) || named.has(person);
}

function castOnly<T extends Pick<StoryStats, 'cast' | 'pairs'>>(group: T, redirects?: StoryPeople['redirects']): T {
  const cast = group.cast.filter(person => isNamedSpeaker(person.id, redirects));
  const ids = new Set(cast.map(person => person.id));
  const pairs = group.pairs.filter(({ a, b }) => ids.has(a) && ids.has(b));
  return { ...group, cast, pairs };
}

function retained<T>(source: Record<string, T>, keep: (id: string) => boolean) {
  return Object.fromEntries(Object.entries(source).filter(([id]) => keep(id)));
}

// Keep chapter IDs and original dialogue labels, including verified aliases.
// Do not reconnect speakers on either side of an excluded voice.
export function namedStoryStats(stats: StoryStats): StoryStats {
  const chapter = castOnly(stats, stats.redirects);
  const ids = new Set(chapter.cast.map(person => person.id));
  return { ...chapter,
    redirects: stats.redirects && retained(stats.redirects, id => ids.has(id)),
    sections: stats.sections.map(section => castOnly(section, stats.redirects)),
  };
}

export function namedStoryPeople(people: StoryPeople): StoryPeople {
  const result = castOnly(people);
  result.cast = result.cast.map(person => {
    const name = localNames.get(person.id);
    return name ? namedProfile(person, name, people.journeys[person.id], true) : person;
  });
  const ids = new Set(result.cast.map(person => person.id));
  const icons = new Set(result.cast.map(person => person.icon));
  const { redirects, portraitArt } = people;
  return { ...result,
    redirects: redirects && retained(redirects, id => ids.has(redirects[id])),
    journeys: retained(people.journeys, id => ids.has(id)),
    chapters: retained(people.chapters, id => ids.has(id)),
    portraitArt: portraitArt && retained(portraitArt, icon => icons.has(icon)),
  };
}
