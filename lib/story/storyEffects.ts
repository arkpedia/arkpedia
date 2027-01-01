import type { StoryLine } from './nativeStory';
import manifest, { patchStoryEffects, type EffectShard } from './storyEffectPackage';
import { restorePinnedDialogue } from './storyDialogue';
import { STORY_REVISION } from './storyRelease';
import { storyRowKey } from './storyRowKey';

// Synchronous entry point for offline audits and importer parity tests.
// The browser waits for the selected episode's chunk before mounting.
function shardFor(chapter:string, part:number):EffectShard | undefined {
  const name = manifest.episodes[chapter + '/' + part];
  return name ? require('./storyEffectData/' + name + '.json') : undefined;
}

export function alignedPinnedStory(chapter:string, part:number, lines:StoryLine[]) {
  const patch = shardFor(chapter, part)?.episodes[chapter + '/' + part];
  if (!patch?.[2] || manifest.package !== STORY_REVISION || storyRowKey(lines) !== patch[0]) return lines;
  return restorePinnedDialogue(lines, patch[2]);
}

export function applyStoryEffects(chapter:string, part:number, lines:StoryLine[]) {
  return patchStoryEffects(shardFor(chapter, part), chapter, part, lines);
}
