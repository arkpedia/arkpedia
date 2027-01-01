import type { StoryPair, StoryPeople, StoryStats } from './nativeStory';
import { STORY_REVISION } from './storyRelease';
import counts from './pinnedDialogueCounts.json';

type Correction = typeof counts.sections[number];
type Group = Pick<StoryStats, 'cast' | 'pairs'>;
type Scope = 'episode' | 'story' | 'global';
const match = (pair:StoryPair) => (row:Pick<StoryPair,'a'|'b'>) => row.a === pair.a && row.b === pair.b;

// All counts in a group must still match. New compiles share the same EN
// revision, so checking that revision alone would count each line twice.
function original(group:Group, patch:Correction, scope:Scope) {
  return patch.lines.every(row => group.cast.find(s => s.id === row.id)?.lines === row[scope]) &&
    patch.pairs.every(row => {
      const pair = group.pairs.find(p => p.a === row.a && p.b === row.b);
      return pair?.count === row[scope] && (scope !== 'episode' || pair.firstLine === row.from);
    });
}

function updatePairs(pairs:StoryPair[], patch:Correction, episode = false) {
  return pairs.map(pair => {
    const row = patch.pairs.find(match(pair));
    return row ? { ...pair, count:pair.count + row.change, ...(episode && { firstLine:row.to }) } : pair;
  }).sort((a,b) => b.count - a.count);
}

export function dialogueChapter(stats:StoryStats, chapter:string) {
  const patch = counts.sections.find(row => row.chapter === chapter);
  if (!patch || counts.package !== STORY_REVISION || stats.revision !== patch.revision ||
      stats.artRevision !== patch.artRevision || stats.minutes !== patch.minutes) return stats;
  const episode = stats.sections.find(row => row.index === patch.part);
  if (!episode || episode.path !== patch.path || episode.minutes !== patch.episodeMinutes ||
      !original(episode, patch, 'episode') || !original(stats, patch, 'story')) return stats;
  const update = <T extends Group>(group:T, section:boolean) => ({
    ...group, minutes:section ? patch.updatedEpisodeMinutes : patch.updatedMinutes,
    cast:group.cast.map(s => {
      const row = patch.lines.find(row => row.id === s.id);
      return row ? { ...s, lines:s.lines + row.change } : s;
    }).sort((a,b) => b.lines - a.lines),
    pairs:updatePairs(group.pairs, patch, section),
  });
  return { ...update(stats, false), sections:stats.sections.map(row => row === episode ? update(row, true) : row) };
}

export function dialoguePeople(source:StoryPeople) {
  if (counts.package !== STORY_REVISION || source.cast.length !== counts.profiles) return source;
  let people = source;
  for (const patch of counts.sections) {
    if (!original(people, patch, 'global') || !patch.lines.every(row => {
      const index = people.journeys[row.id]?.findIndex(entry => entry.chapter === patch.chapter) ?? -1;
      const names = people.cast.find(s => s.id === row.id)?.names;
      return index >= 0 && people.journeys[row.id][index].lines === row.story &&
        (!names || names.find(entry => entry.name === row.label)?.uses.find(use => use[0] === index)?.[1] === row.story);
    })) continue;
    const journeys = { ...people.journeys };
    const cast = people.cast.map(speaker => {
      const row = patch.lines.find(item => item.id === speaker.id);
      if (!row) return speaker;
      const index = journeys[row.id].findIndex(entry => entry.chapter === patch.chapter);
      journeys[row.id] = journeys[row.id].map((entry,i) => i === index ? { ...entry, lines:entry.lines + row.change } : entry);
      const names = speaker.names?.map(label => label.name === row.label ? { ...label,
        uses:label.uses.map(use => use[0] === index ? [index, use[1] + row.change, use[2], use[3]] as typeof use : use),
      } : label);
      return { ...speaker, lines:speaker.lines + row.change, ...(names && { names }) };
    });
    people = { ...people, journeys, cast, pairs:updatePairs(people.pairs, patch) };
  }
  return people;
}
