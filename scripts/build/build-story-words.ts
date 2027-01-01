import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StoryLine, StoryStats } from '../../lib/story/nativeStory';
import manifest from '../../lib/story/storyEffectPackage';
import { alignedPinnedStory } from '../../lib/story/storyEffects';
import { STORY_REVISION } from '../../lib/story/storyPackage';
import { dialogueGaps } from '../../lib/story/storyRowAddress';
import { storyWords } from '../../lib/story/storyWordCount.mjs';

// Run only when verifying or replacing the immutable English package.
// Old chapter files contain rounded minutes, so replay its actual rows.
const [root, option] = process.argv.slice(2);
if (!root || (option && option !== '--check')) throw Error('Expected a local pinned reader directory and optionally --check');
assert.equal(manifest.package, STORY_REVISION);
const read = (name: string) => JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'));
const ids = readdirSync(root, { withFileTypes: true })
  .filter(dir => dir.isDirectory() && dir.name !== 'manga').map(dir => dir.name).sort();
const counts: Record<string, number[]> = {};
let sections = 0;
for (const id of ids) {
  assert.match(id, /^[a-z0-9_]+$/);
  const chapter: StoryStats = read(id);
  assert.equal(chapter.revision, manifest.revision, id);
  assert.equal(chapter.artRevision, manifest.artRevision, id);
  const files = readdirSync(join(root, id)).filter(file => file.endsWith('.json')).sort();
  assert.deepEqual(chapter.sections.map(row => row.index + '.json').sort(), files, id);
  const pairs: number[] = [];
  for (const { index } of chapter.sections) {
    const key = id + '/' + index;
    const original: StoryLine[] = read(key);
    const lines = alignedPinnedStory(id, index, original);
    const gap = dialogueGaps[key];
    if (gap) assert.equal(lines.length, gap.original + gap.count, 'Missing restored dialogue in ' + key);
    const words = storyWords(lines);
    assert.ok(words > 0, key);
    pairs.push(index, words);
    sections++;
  }
  counts[id] = pairs;
}
// A partial fixture must never replace a complete projection.
assert.equal(ids.length, 471);
assert.equal(sections, 1981);
const file = 'lib/story/pinnedReadingWords.json';
const json = JSON.stringify({ package: STORY_REVISION, counts }) + '\n';
if (option === '--check') {
  if (readFileSync(file, 'utf8') !== json) throw Error('English word counts differ from the pinned Story package');
} else writeFileSync(file, json);
console.log('Verified English word counts for ' + sections + ' sections in ' + ids.length + ' chapters.');
