import type { StoryLine } from './nativeStory';
import { cueTime } from './storyCueTiming';

/** Offsets address the cleaned transcript. These style cues add no rows. */
type Ink = { start:number; end:number; italic?:true; bold?:true; color?:string };
interface Lettering {
  x?:number; y?:number; width?:number; size?:number;
  alignment?:'left' | 'center' | 'right';
}
type TextCard = Lettering & {
  kind:'sticker' | 'subtitle'; id?:string; multi?:true; breaks?:number;
  duration?:number; delay?:number; ink?:Ink[];
  /** The game's optional log flag. The accessible full Script retains all text. */
  hideLog?:boolean;
};
type Stamp = {
  kind:'location' | 'spell'; x:number; y:number; count:number;
  style?:'fire' | 'sami' | 'medium'; scale?:number; at?:number;
};
type Speech = { kind:'speech'; multi?:true; end?:true; delay?:number; ink?:Ink[] };
type Clear = { kind:'clear'; target:'location' | 'spell' | 'sticker' | 'subtitle'; id?:string; at?:number; duration?:number };
export type StoryTextCue = TextCard | Stamp | Speech | Clear;

const normalize = (text:string) => text
  .replace(/<\/?(?:color|size|b|i|u|span)(?:\s[^>]*|=[^>]*)?>/gi, '')
  .replace(/\\r(?:\\n)?|\\n/g, '\n')
  .replace(/\{@nbs\}/gi, '\u00a0')
  .replace(/(?:Dr\.\s*)?\{@?(?:nickname|playerName)\}/gi, 'Doctor')
  .replace(/Dr\.\s*Doctor\b/g, 'Doctor');
export const cleanStoryText = (text:string) => normalize(text).trim();

// Keep only known emphasis and six-digit colours. Never inject markup, CSS
// declarations or URLs from scripts. Invalid tags remain escaped React text.
function ink(value:string) {
  if (!value.includes('<')) return;
  const runs:Ink[] = [];
  let italic = false, bold = false, color:string | undefined;
  let previous = 0;
  const plain = normalize(value);
  const leading = plain.length - plain.trimStart().length;
  let tags = 0;
  function flush(stop:number) {
    if (stop > previous && (italic || bold || color)) runs.push({
      start:previous, end:stop, ...(italic && { italic:true }), ...(bold && { bold:true }), ...(color && { color }),
    });
    previous = stop;
  }
  for (const match of value.matchAll(/<(\/?)(i|b|color)(?:=(#[a-f\d]{6}))?>/gi)) {
    if (++tags > 128) return;
    flush(Math.max(0, normalize(value.slice(0, match.index)).length - leading));
    if (match[2].toLowerCase() === 'i') italic = !match[1];
    else if (match[2].toLowerCase() === 'b') bold = !match[1];
    else color = match[1] ? undefined : match[3];
  }
  flush(plain.trim().length);
  return runs.length ? runs : undefined;
}

const args = (line:string) => new Map(Array.from(line.matchAll(/(?:^|[(,])\s*(\w+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^,)\s]+))/g),
  m => [m[1].toLowerCase(), m[2] ?? m[3]]));
function bounded(value:string | undefined, min:number, max:number) {
  if (value && Number(value) >= min && Number(value) <= max) return Number(value);
}

export function speechText(value:string, multiline?:string):Speech | undefined {
  const runs = ink(value);
  if (multiline === undefined) return runs && { kind:'speech', ink:runs };
  const fields = args(multiline);
  return { kind:'speech', multi:true, ...(fields.get('end') === 'true' && { end:true }),
    delay:bounded(fields.get('delay'), 0, 1), ink:runs };
}

export function textCommand(line:string, value:string | undefined, captions:string[], at:number):StoryTextCue | undefined {
  const name = /^\[(\w+)[(\]]/.exec(line)?.[1].toLowerCase();
  const fields = args(line);
  const number = (key:string, max:number) => bounded(fields.get(key), 0, max);
  const duration = number('duration', 30) ?? number('fadetime', 30);
  const id = fields.get('id')?.match(/^[\w-]{1,48}$/)?.[0];
  const clock = at ? { at } : {};
  if (name === 'animtextclean') return { kind:'clear', target:'location', ...clock };
  if (name === 'spellstickerclear') return { kind:'clear', target:'spell', ...clock };
  if (name === 'stickerclear') return { kind:'clear', target:'sticker', ...clock };
  if (name === 'animtext' || name === 'spellsticker') {
    const body = line.slice(line.indexOf(']') + 1);
    const start = captions.length;
    for (const match of body.matchAll(/<p=\d+>(.*?)<\/>/gi)) {
      const label = cleanStoryText(match[1]);
      if (label) captions.push(label);
    }
    const count = captions.length - start;
    if (!count) return;
    if (name === 'animtext') {
      const [x, y] = (fields.get('pos') ?? '').split(',');
      return { kind:'location', count, ...clock, x:bounded(x, -640, 640) ?? -400, y:bounded(y, -360, 360) ?? -200,
        ...(fields.get('style') === 'avg_only_medium' && { style:'medium' }) };
    }
    return { kind:'spell', count, ...clock, x:bounded(fields.get('x'), -640, 640) ?? 0,
      y:bounded(fields.get('y'), -360, 360) ?? 0, style:fields.get('style') === 'fire' ? 'fire' : 'sami',
      scale:number('xscale', 3) };
  }
  if (name !== 'sticker' && name !== 'subtitle') return;
  if (!value) return { kind:'clear', target:name, ...clock, id:name === 'sticker' ? id : undefined, duration };
  const multi = fields.get('multi') === 'true';
  const alignment = fields.get('alignment')?.toLowerCase();
  const flag = name === 'sticker' ? fields.get('hidelog')?.toLowerCase() : undefined;
  const hideLog = flag === 'true' || flag === 'false' ? flag === 'true' : undefined;
  const breaks = normalize(value).match(/^\n+/)?.[0].length;
  const runs = ink(value);
  if (!alignment && !duration && !fields.has('width') && !multi && !runs && !id && hideLog === undefined) return;
  return { kind:name, id, duration, ...(multi && { multi:true }), breaks, ink:runs,
    ...(hideLog !== undefined && { hideLog }),
    x:number('x', 1280), y:number('y', 720), width:number('width', 1920), size:number('size', 128),
    delay:number('delay', 1),
    alignment:alignment === 'left' || alignment === 'right' ? alignment : alignment ? 'center' : undefined };
}

export interface TextPart { index:number; ink?:Ink[]; breaks?:number; duration?:number; delay?:number; hideLog?:boolean }
export interface PrintedCard extends Required<Lettering> {
  kind:'sticker' | 'subtitle'; id:string; parts:TextPart[];
}

/** Resolve from the selected path, never from mutable UI state. Seeking,
 * changing choices and reversing a turn must paint the same composition. */
export function storyTextFrame(lines:StoryLine[], index:number) {
  const cards = new Map<string, PrintedCard>();
  const leaving:{ card:PrintedCard; duration:number; at:number }[] = [];
  const stamps:(Stamp & { labels:string[]; until?:number })[] = [];
  const speech:TextPart[] = [];
  let nextCaption = 0, continuation = false;
  const captions = lines[index].caption?.split('\n') ?? [];
  for (let i = 0; i <= index; i++) {
    const line = lines[i];
    const current = i === index;
    const voice = line.stageText?.find(c => c.kind === 'speech');
    if (!continuation || !voice?.multi || line.speaker !== lines[i - 1]?.speaker || line.scene) speech.length = 0;
    speech.push({ index:i, ink:voice?.ink, delay:voice?.delay });
    continuation = !!voice?.multi && !voice.end;
    for (const cue of line.stageText ?? []) {
      if (cue.kind === 'clear') {
        if (cue.target === 'location' || cue.target === 'spell') {
          if (current) for (const stamp of stamps) {
            if (stamp.kind === cue.target && stamp.until === undefined) stamp.until = cue.at ?? 0;
          }
        } else for (const [key, card] of cards) {
          if (card.kind !== cue.target || (cue.id && cue.id !== key)) continue;
          if (current && (cue.duration || cue.at)) leaving.push({ card, duration:cue.duration ?? 0,
            at:cueTime(line, { kind:'fade', at:cue.at }) });
          cards.delete(key);
        }
      } else if (cue.kind === 'location' || cue.kind === 'spell') {
        if (!current) continue;
        const labels = captions.slice(nextCaption, nextCaption + cue.count);
        nextCaption += cue.count;
        stamps.push({ ...cue, labels });
      } else if (cue.kind === 'sticker' || cue.kind === 'subtitle') {
        const id = cue.id ?? cue.kind;
        const prior = cue.multi ? cards.get(id) : undefined;
        const parts = prior?.parts ?? [];
        parts.push({ index:i, ink:cue.ink, breaks:cue.breaks, duration:cue.duration, delay:cue.delay ?? parts.at(-1)?.delay,
          ...(cue.hideLog !== undefined && { hideLog:cue.hideLog }) });
        cards.set(id, { kind:cue.kind, id, parts,
          x:cue.x ?? prior?.x ?? 300, y:cue.y ?? prior?.y ?? 370, width:cue.width || prior?.width || 700,
          size:cue.size || prior?.size || 24, alignment:cue.alignment ?? prior?.alignment ?? (cue.kind === 'subtitle' ? 'center' : 'left') });
      }
    }
  }
  return { cards:[...cards.values()], leaving, speech, stamps };
}
