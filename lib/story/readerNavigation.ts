import { normalizeForSearch } from '../search/searchNormalize';
import type { StoryLine } from './nativeStory';
import type { StoryAnswers } from './storyChoices';

/** The default preserves the author's reveal, including instant prose. */
export function textPace(delay:number | undefined, speed:number) {
  if (!speed) return 0;
  if (speed === 25) return delay;
  return (delay ?? 1 / 25) * 25 / speed;
}

const eastAsian = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
let graphemes:Intl.Segmenter | undefined;

// A printed character can span several UTF-16 code units, especially in
// names, extended ideographs and combinations with an accent or emoji.
function characters(text:string) {
  if (typeof Intl.Segmenter !== 'function') return Array.from(text);
  graphemes ??= new Intl.Segmenter(undefined, { granularity:'grapheme' });
  return Array.from(graphemes.segment(text), part => part.segment);
}

function printedLength(text:string) {
  return /[\p{M}\u200d\u{10000}-\u{10ffff}]/u.test(text) ? characters(text).length : text.length;
}

/** Keep words together in space-delimited text. A line of Japanese or
 * Chinese often has no spaces, so reveal its graphemes individually. */
export function textSteps(text:string) {
  const individual = eastAsian.test(text);
  const tokens = individual ? characters(text) : text.match(/\s+|\S+/gu) ?? [];
  let offset = 0;
  const steps = tokens.map(token => {
    const at = offset;
    offset += individual ? 1 : printedLength(token);
    return { token, at };
  });
  return { steps, length:offset };
}

/** Films and handoffs always need the reader's attention.
 * Never pass the final turn to the normal "finish and mark as read" action. */
export function canAutoRead(lines: StoryLine[], index: number, waiting = false) {
  const line = lines[index];
  return !!line && (index < lines.length - 1 || waiting && !!line.decision?.length) &&
    !line.cues?.some(cue => cue.kind === 'panel' && cue.trigger);
}

/** An unloaded replacement video has no position yet. Closing a loaded
 * film at the beginning or end clears any previously saved resume time. */
export function filmResumeTime(video:Pick<HTMLVideoElement,'readyState'|'ended'|'currentTime'|'duration'>) {
  if (!video.readyState) return;
  const at = video.currentTime;
  return !video.ended && at > 0 && at < video.duration ? at : 0;
}

/** Start the reading interval only after the script has revealed the line.
 * A timed card or multiline speech must still have time to finish printing. */
export function readingInterval(line: StoryLine, speed: number, minimum: number, letterDelay = 0) {
  let text = [line.caption, line.text].join(' ');
  let glyphs = 0;
  if (eastAsian.test(text)) {
    text = characters(text).map(char => {
      if (!eastAsian.test(char)) return char;
      glyphs++;
      return ' ';
    }).join('');
  }
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  // At normal speed use the library's 220 words/minute estimate, allowing
  // about two CJK characters per word instead of counting an entire line as one.
  const reading = (words + glyphs / 2) * 60 / (220 * speed / 100);
  const printed = letterDelay ? printedLength(line.text) * letterDelay + .16 : 0;
  return Math.round(1000 * Math.max(reading, printed + minimum));
}

/** History is newest first, through the current turn. A search also sees
 * upcoming lines on this path. The line number is the slider position, not
 * a fragment ID. Never search predicate markers or an unchosen alternative. */
export function dialogueLog(lines: StoryLine[], indices: number[], answers: StoryAnswers, current: number, query: string) {
  const needle = query.trim();
  const number = /^#?\d+$/.test(needle) ? Number(needle.replace('#', '')) : undefined;
  const normalized = normalizeForSearch(needle);
  const rows = lines.flatMap((line, i) => {
    const index = indices[i];
    const choice = line.decision?.[answers[index]];
    if (line.branch || !needle && (i > current || (line.decision?.length && !choice) ||
      line.stageText?.some(cue => cue.kind === 'sticker' && cue.hideLog))) return [];
    const text = choice?.label ?? line.decision?.map(reply => reply.label).join(' · ') ?? line.text;
    if (number !== undefined) {
      if (index + 1 !== number) return [];
    } else if (needle) {
      const content = [line.speaker, line.caption, text].filter(Boolean).join(' ');
      if (!(normalized ? normalizeForSearch(content).includes(normalized) : content.includes(needle))) return [];
    }
    return [{ index, rowId:line.rowId ?? index, text, speaker:line.speaker, caption:line.caption, person:line.person }];
  });
  return needle ? rows : rows.reverse();
}
