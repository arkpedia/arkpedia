import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { StoryStats } from '../../lib/story/nativeStory';
import { readerContinuations } from '../../lib/story/readerContinuations';
import { bundledStoryMap } from '../../lib/story/storyMapData';

test('automatic continuation takes only one authored, solid path and chooses the first real part', () => {
  const stats = (index:number) => ({ sections:[{ index }] }) as StoryStats;
  const chapters = new Map(['main_0','main_1','main_5','main_6','main_8','act4d0','act9d0','act18d0'].map(id => [id, stats(0)]));
  chapters.set('main_1', stats(3));
  readerContinuations(bundledStoryMap(), chapters);
  assert.deepEqual(chapters.get('main_0')!.next, { chapter:'main_1', part:3 });
  assert.deepEqual(chapters.get('main_5')!.next, { chapter:'main_6', part:0 });
  assert.equal(chapters.get('main_1')!.next, undefined, 'unavailable destination');
  assert.equal(chapters.get('act4d0')!.next, undefined, 'optional only');
  assert.equal(chapters.get('main_8')!.next, undefined, 'fork with only one available destination');
});

test('compiled reader continuations cover main and side chapters without assuming part zero', {
  skip:!existsSync('public/story-reader/people.json'),
}, () => {
  const stats = (chapter:string): StoryStats => JSON.parse(readFileSync('public/story-reader/' + chapter + '.json', 'utf8'));
  assert.deepEqual(stats('main_0').next, { chapter:'main_1', part:0 });
  assert.deepEqual(stats('act30side').next, { chapter:'act46side', part:1 });
  assert.equal(stats('main_8').next, undefined);
});
