import type { StoryFrame, StoryLine, StoryMotionCue, StoryTableauCue, StoryPanelCue, StorySceneCue, StoryDialogCue, StoryTextEndCue, StoryCastFocusCue } from './nativeStory';

// Visual cue patches reference existing pinned audio by ordinal.
// Recovered dialogue fragments travel separately.
export type VisualCues = (number | [number, Partial<StoryMotionCue>] | StoryMotionCue | StoryTableauCue | StoryPanelCue | StorySceneCue | StoryDialogCue | StoryTextEndCue | StoryCastFocusCue)[];
export type VisualPatch = [number, {
  sticker?: StoryLine['sticker']; stageText?: StoryLine['stageText']; frame?: StoryFrame | null; extra?: StoryFrame | null;
  cues?: VisualCues; outro?: VisualCues; textAt?:number;
}];
export type PackedPatch = [number, VisualPatch[1] | number];

// A bookmark or a branch selection must not shift a mask onto another line.
// This is an alignment check, not an authenticity check. Ignore People IDs.
export function storyRowKey(lines: StoryLine[]) {
  let key = 2166136261;
  for (const line of lines) {
    const row = JSON.stringify([line.speaker, line.text, line.frame, line.cues, line.endCues]);
    for (let i = 0; i < row.length; i++) key = Math.imul(key ^ row.charCodeAt(i), 16777619);
  }
  return lines.length + '-' + (key >>> 0).toString(36);
}
