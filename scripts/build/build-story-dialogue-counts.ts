import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StoryLine, StoryPair, StoryPeople, StorySpeaker, StoryStats } from '../../lib/story/nativeStory';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { STORY_REVISION } from '../../lib/story/storyRelease';
import { dialogueGaps } from '../../lib/story/storyRowAddress';

// Run after the effects replay and a fresh reader compile. Keep only the
// exact original counts and their changes, never another chapter payload.
const [pinned, fresh, option] = process.argv.slice(2);
if (!fresh || option && option !== '--check') throw Error('Expected pinned and fresh reader roots and optionally --check');
const read = (root:string, key:string) => JSON.parse(readFileSync(join(root, key + '.json'), 'utf8'));
const people:StoryPeople = read(pinned, 'people'), nextPeople:StoryPeople = read(fresh, 'people');
const speaker = (record:{cast:StorySpeaker[]}, id:string) => record.cast.find(row => row.id === id)!;
const pair = (record:{pairs:StoryPair[]}, a:string, b:string) => record.pairs.find(row => row.a === a && row.b === b)!;
const sections = Object.entries(dialogueGaps).map(([key, gap]) => {
  const [chapter, number] = key.split('/');
  const part = Number(number);
  const before:StoryStats = read(pinned, chapter), after:StoryStats = read(fresh, chapter);
  const original = before.sections.find(row => row.index === part)!;
  const corrected = after.sections.find(row => row.index === part)!;
  assert.equal(original.path, corrected.path);
  assert.equal(before.revision, after.revision);
  assert.equal(before.artRevision, after.artRevision);
  const old:StoryLine[] = read(pinned, key), current:StoryLine[] = read(fresh, key);
  const transcript = (lines:StoryLine[]) => lines.map(({ speaker, text, rowId }, i) => [rowId ?? i, speaker, text]);
  assert.equal(old.length, gap.original);
  assert.equal(current.length, gap.original + gap.count);
  assert.deepEqual(transcript(applyStoryEffects(chapter, part, old)), transcript(current));
  const additions = current.slice(gap.at, gap.at + gap.count);
  const lines = [...new Set(additions.map(row => row.person))].map(id => {
    assert(id);
    const uses = additions.filter(row => row.person === id), label = uses[0].speaker;
    assert(label && uses.every(row => row.speaker === label));
    const episode = speaker(original, id).lines, story = speaker(before, id).lines, global = speaker(people, id).lines;
    const change = uses.length;
    assert.equal(speaker(corrected, id).lines, episode + change);
    assert.equal(speaker(after, id).lines, story + change);
    assert.equal(speaker(nextPeople, id).lines, global + change);
    const journey = people.journeys[id].findIndex(row => row.chapter === chapter);
    assert.equal(people.journeys[id][journey].lines, story);
    const named = speaker(people, id).names;
    if (named) assert.equal(named.find(row => row.name === label)?.uses.find(row => row[0] === journey)?.[1], story);
    return { id, label, episode, story, global, change };
  });
  const pairs = corrected.pairs.flatMap(({a, b, count, firstLine}) => {
    const prior = pair(original, a, b);
    const change = count - prior.count;
    if (!change && prior.firstLine === firstLine) return [];
    assert(prior.firstLine != null && firstLine != null);
    const story = pair(before, a, b).count, global = pair(people, a, b).count;
    assert.equal(pair(after, a, b).count, story + change);
    assert.equal(pair(nextPeople, a, b).count, global + change);
    return [{ a, b, episode:prior.count, story, global, change, from:prior.firstLine, to:firstLine }];
  });
  return { chapter, part, path:original.path, revision:before.revision, artRevision:before.artRevision,
    minutes:before.minutes, updatedMinutes:after.minutes, episodeMinutes:original.minutes, updatedEpisodeMinutes:corrected.minutes,
    lines, pairs };
});

const file = 'lib/story/pinnedDialogueCounts.json';
const metadata = { package:STORY_REVISION, profiles:people.cast.length, sections };
const json = JSON.stringify(metadata, null, 2) + '\n';
if (option === '--check') assert.equal(readFileSync(file, 'utf8'), json, 'Regenerate ' + file);
else writeFileSync(file, json);
