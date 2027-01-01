import type { StoryLine } from './nativeStory';

// Reviewed gaps in the original transcript. Public IDs stay stable even
// where the readable line number changes. The compiler checks every
// retained speaker and line before generating either insertion.
export const dialogueGaps: Record<string, { at:number; count:number; original:number }> = {
  'act15mini/0': { at:404, count:21, original:404 },
  'story_weedy_set_1/0': { at:37, count:1, original:231 },
};

/** Present a bookmark on the shelf without fetching the entire section. */
export function savedLineNumber(chapter:string, part:number, id:number) {
  const gap = dialogueGaps[chapter + '/' + part];
  if (!gap || id < gap.at || id >= gap.original + gap.count) return id + 1;
  return 1 + (id < gap.original ? id + gap.count : gap.at + id - gap.original);
}

export function storyRowPosition(lines:StoryLine[], id:number) {
  if (lines[id] && (lines[id].rowId ?? id) === id) return id;
  return lines.findIndex(line => line.rowId === id);
}
