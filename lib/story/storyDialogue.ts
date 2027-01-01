import type { StoryLine } from './nativeStory';
import { isStoryAudio } from './storyAudioCorrections';

/** Match the complete speaker command. Unknown parameters stay visible to
 * the command audit instead of being silently dropped from the header. */
export function storyDialogue(line:string) {
  const match = /^\[name\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')(?:\s*,\s*delay\s*=\s*(\d+(?:\.\d+)?|\.\d+))?\](.*)$/i.exec(line);
  if (!match) return;
  const delay = Number(match[3] ?? 0);
  if (!Number.isFinite(delay) || delay > 30) return;
  return {
    speaker: match[1] != null ? match[1].replace(/\\"/g, '"') : match[2].replace(/\\'/g, "'"),
    text:match[4], delay, recovered:match[2] != null || match[3] != null,
  };
}

/** The original numeric fragments and saved positions are public IDs.
 * Only out-of-order IDs need a field in the compiled transcript. */
export function assignStoryRowIds(lines:StoryLine[], inserted:number[]) {
  if (!inserted.length) return;
  let next = 0;
  for (let i = inserted[0]; i < lines.length; i++) {
    const id = i === inserted[next] ? lines.length - inserted.length + next++ : i - next;
    if (i !== id) lines[i].rowId = id;
  }
}

// Generated from the pinned EN script. Each section has one contiguous
// omission. The old parser attached the intervening actions to the next
// line or the previous outro. Move audio by ordinal, never by file name.
export type DialogueInsertion = {
  at:number;
  rows:[speaker:string, text:string, audioCount?:number][];
};
export function restorePinnedDialogue(lines:StoryLine[], insertion?:DialogueInsertion) {
  if (!insertion) return lines;
  const { at, rows } = insertion;
  const result = lines.map(line => ({ ...line }));
  const following = result[at];
  const donor = following ?? result[at - 1];
  const lane = following ? 'cues' : 'endCues';
  const audio = donor[lane]?.filter(isStoryAudio) ?? [];
  delete donor[lane];
  const restored = rows.map(([speaker, text, count = 0]):StoryLine => {
    const person = lines.find(line => line.speaker === speaker)?.person;
    return { kind:'dialogue', speaker, text, person, ...(count && { cues:audio.splice(0, count) }) };
  });
  if (audio.length) (following ?? restored.at(-1)!)[lane] = audio;
  result.splice(at, 0, ...restored);
  assignStoryRowIds(result, rows.map((_, i) => at + i));
  return result;
}
