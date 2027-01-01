import type { StoryFrame, StoryLine } from './nativeStory';
import { STORY_REVISION } from './storyRelease';
import { storyRowKey, type PackedPatch, type VisualPatch } from './storyRowKey';
import { restoreStoryCues } from './storyAudioCorrections';
import { restorePinnedDialogue, type DialogueInsertion } from './storyDialogue';

// This manifest contains only package identity and episode-to-chunk routes.
// Each chunk contains changed visual fields. Two also contain EN rows that
// the original parser skipped, gated by the same full-section row key.
const manifest: {
  package:string; source:string; revision:string; artRevision:string;
  episodes:Record<string,string>;
} = require('./storyEffectData.json');
export default manifest;

export interface EffectShard {
  repeated:VisualPatch[1][];
  episodes:Record<string, [string, PackedPatch[], DialogueInsertion?]>;
}

export async function loadStoryEffects(chapter:string, part:number):Promise<EffectShard | undefined> {
  const name = manifest.episodes[chapter + '/' + part];
  if (!name || manifest.package !== STORY_REVISION) return;
  const chunk = await import(`./storyEffectData/${name}.json`);
  return chunk.default;
}

export function patchStoryEffects(data:EffectShard | undefined, chapter: string, part: number, lines: StoryLine[]): StoryLine[] {
  if (!data) return lines;
  const patch = data.episodes[chapter + '/' + part];
  if (!patch || manifest.package !== STORY_REVISION || storyRowKey(lines) !== patch[0]) return lines;
  const changes = new Map(patch[1].map(([i, value]) => [i, typeof value === 'number' ? data.repeated[value] : value]));
  let extra: StoryFrame | null = null;
  return restorePinnedDialogue(lines, patch[2]).map((line, i) => {
    const change = changes.get(i);
    if (!change && !(line.frame && extra)) return line;
    const next = { ...line };
    if (change?.extra !== undefined) extra = change.extra;
    if (change?.frame === null) delete next.frame;
    else if (change?.frame) next.frame = change.frame;
    else if (line.frame && extra) next.frame = { ...line.frame, ...extra };
    if (change?.sticker) next.sticker = change.sticker;
    if (change?.stageText) next.stageText = change.stageText;
    if (change?.textAt != null) next.textAt = change.textAt;
    const row = chapter + '/' + part + ':' + (line.rowId ?? i);
    if (change?.cues) next.cues = restoreStoryCues(row, next.cues, change.cues);
    if (change?.outro) next.endCues = restoreStoryCues(row + '.end', next.endCues, change.outro);
    return next;
  });
}
