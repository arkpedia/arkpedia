import type { StoryLine, StoryPeople, StorySpeaker, StoryStats } from './nativeStory';
import { namedProfile, namedStoryPeople, namedStoryStats } from './namedSpeakers';
import { dialogueChapter, dialoguePeople } from './storyDialogueCounts';
import { joinPinnedSpeakers, linkedChapter } from './storySpeakerLinks';
import { withAnchorContinuation, withAnchorPeople } from './storySupplement';
import legacy from './pinnedSpeakerCorrections.json';

// The cd758bf reader assigned several different people to a single ID.
// These chapter and exchange corrections come from its own cast and pair
// tables, after resolving aliases. No extra directory or chapter fetches.
interface Correction {
  chapter: string;
  source: string;
  target?: Pick<StorySpeaker, 'id' | 'name' | 'icon' | 'chapterScoped'>;
  exchanges?: Record<string, number | undefined>;
}
const corrections: Correction[] = legacy.corrections;

export function storyChapterSnapshot(sourceStats: StoryStats, chapter: string) {
  const stats = withAnchorContinuation(linkedChapter(dialogueChapter(sourceStats, chapter), chapter), chapter);
  const change = corrections.find(item => item.chapter === chapter);
  if (!change) return namedStoryStats(stats);
  const { source, target } = change;
  const replace = (id: string) => id === source && target ? target.id : id;
  function repair<T extends Pick<StoryStats, 'cast' | 'pairs'>>(part: T) {
    return { ...part,
      cast: part.cast.flatMap(person => person.id !== source ? [person] : target
        ? [{ ...person, icon: undefined, ...target }] : []),
      pairs: part.pairs.map(pair => ({ ...pair, a: replace(pair.a), b: replace(pair.b) })),
    };
  }
  return namedStoryStats({ ...repair(stats), sections: stats.sections.map(repair) });
}

export function storyLinesSnapshot(lines: StoryLine[], chapter: string, cast: StorySpeaker[]) {
  const ids = new Set(cast.map(speaker => speaker.id));
  const change = corrections.find(item => item.chapter === chapter);
  return lines.map(line => {
    if (!line.person || ids.has(line.person)) return line;
    const person = change?.source === line.person ? change.target?.id : undefined;
    return { ...line, person: person && ids.has(person) ? person : undefined };
  });
}

// Shared appearance offsets belong to the unfiltered cast and journey order.
// Keep that reference only for the lifetime of the projected snapshot.
const raw = new WeakMap<StoryPeople, StoryPeople>();
export const appearanceSource = (people: StoryPeople) => raw.get(people) ?? people;

export function storyPeopleSnapshot(sourcePeople: StoryPeople): StoryPeople {
  const people = dialoguePeople(sourcePeople);
  const journeys = { ...people.journeys };
  const chapters = { ...people.chapters };
  const redirects = { ...people.redirects };
  const cast = new Map(people.cast.map(person => [person.id, person]));
  let pairs = people.pairs;
  for (const { source, chapter, target, exchanges } of corrections) {
    const member = cast.get(source);
    const original = journeys[source];
    const index = original?.findIndex(journey => journey.chapter === chapter) ?? -1;
    if (!member || index < 0) continue;
    const journey = original[index];
    const kept = original.filter((_, i) => i !== index);
    if (target) {
      cast.set(target.id, namedProfile({ ...target, name: member.name, lines: journey.lines,
        firstLine: journey.firstLine }, target.name, [journey]));
      journeys[target.id] = [journey];
      chapters[target.id] = [chapter];
    }
    if (!kept.length) {
      cast.delete(source);
      if (target) redirects[source] = target.id;
    } else {
      journeys[source] = kept;
      chapters[source] = kept.map(item => item.chapter);
      const usesByName = member.names?.map(label => ({ ...label,
        uses: label.uses.filter(([i]) => i !== index).map(([i, ...rest]) =>
          [i > index ? i - 1 : i, ...rest] as typeof label.uses[number]),
      })).filter(label => label.uses.length);
      cast.set(source, { ...member, lines: member.lines - journey.lines, firstLine: kept[0].firstLine, names: usesByName });
    }
    pairs = pairs.flatMap(pair => {
      if (pair.a !== source && pair.b !== source) return [pair];
      const other = pair.a === source ? pair.b : pair.a;
      const count = kept.length ? exchanges?.[other] : pair.count;
      if (!count) return [pair];
      const result = pair.count > count ? [{ ...pair, count: pair.count - count }] : [];
      if (target) {
        const [a, b] = [target.id, other].sort();
        result.push({ a, b, count });
      }
      return result;
    });
  }
  for (const [id, name] of Object.entries(legacy.names)) {
    const person = cast.get(id);
    if (person) cast.set(id, namedProfile(person, name, journeys[id]));
  }
  pairs = joinPinnedSpeakers(sourcePeople, cast, journeys, chapters, redirects, pairs);
  const visible = withAnchorPeople(sourcePeople, namedStoryPeople({ ...people, cast: [...cast.values()].sort((a, b) => b.lines - a.lines),
    pairs: [...pairs].sort((a, b) => b.count - a.count), journeys, chapters, redirects }));
  raw.set(visible, appearanceSource(sourcePeople));
  return visible;
}
