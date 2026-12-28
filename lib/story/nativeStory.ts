import { LOCAL_STORY, storyReleaseUrl } from './storyRelease';
export interface NativeStorySection { index: number; code: string; title: string; path: string; tag: string }
export interface NativeStoryChapter { title: string; category: 'main' | 'side' | 'mini'; revision: string; sections: NativeStorySection[] }
export type NativeStories = Record<string, NativeStoryChapter>;
export type StorySlot = 'l' | 'm' | 'r';
/** A static composition. Pictures name inventory entries relative to their pinned AVG tree. */
export interface StoryFrame { bg?: string; l?: string; m?: string; r?: string; focus?: StorySlot }
/** Timings in seconds. Audio IDs are file stems from the pinned script variables, never URLs. */
export interface StoryAudioCue {
  at?: number;
  kind: 'music' | 'stopMusic' | 'musicVolume' | 'sound' | 'stopSound' | 'soundVolume';
  key?: string; intro?: string; channel?: string; loop?: boolean;
  volume?: number; fade?: number; delay?: number;
}
export interface StoryMotionCue {
  at?: number;
  kind: 'shake' | 'fade' | 'pan' | 'actor' | 'filter' | 'ambient' | 'impact' | 'focus' | 'curtain';
  motif?: string; layer?: number; rotation?: number; direction?: number;
  target?: 'bg' | 'cg' | 'lbg' | 'char' | 'cgitem';
  duration?: number; delay?: number;
  x?: number; y?: number; xFrom?: number; yFrom?: number; zoom?: number; zoomFrom?: number;
  slot?: StorySlot; action?: 'move' | 'jump' | 'shake' | 'exit' | 'zoom'; power?: number; times?: number;
  color?: string; opacity?: number; opacityFrom?: number;
  effect?: 'grayscale' | 'colorinverse' | 'chaos'; amount?: number; amountFrom?: number;
}
/** A temporary, silent change of cast before the next spoken line. */
export interface StoryTableauCue extends Pick<StoryFrame, StorySlot> {
  kind: 'tableau'; at: number; duration: number; delay?: number;
}
export type StoryCue = StoryAudioCue | StoryMotionCue | StoryTableauCue;
export interface StoryLine {
  frame?: StoryFrame; speaker?: string; text: string; kind: 'dialogue' | 'narration' | 'choice'; scene?: boolean; person?: string;
  cues?: StoryCue[]; endCues?: StoryCue[];
  /** Options are ordered. Neither labels nor predicate values are unique. */
  decision?: { label: string; value: string }[];
  /** Lexically preceding decision and accepted script values. Nested paths
   * may still hold an earlier value when that decision was skipped. */
  branch?: { decision: number; values: string[] };
  /** First existing row after an unconditional predicate reset. */
  join?: number;
  caption?: string;
  card?: 'sticker' | 'subtitle';
}
const clean = (text: string) => text
  .replace(/<\/?(?:color|size|b|i|u|span)(?:\s[^>]*|=[^>]*)?>/gi, '')
  .replace(/\\r(?:\\n)?|\\n/g, '\n')
  .replace(/\{@nbs\}/gi, '\u00a0')
  .replace(/(?:Dr\.\s*)?\{@?(?:nickname|playerName)\}/gi, 'Doctor')
  .replace(/Dr\.\s*Doctor\b/g, 'Doctor').trim();
const quoted = (line: string, field: string) => {
  const value = new RegExp(`(?:^|[,(\\s])${field}="((?:\\\\.|[^"\\\\])*)"`).exec(line)?.[1];
  return value?.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
};
/** Keep imported metadata separate from text. Never run commands in a raw script. */
export function parseNativeStory(text: string, frames?: Record<number, StoryFrame>, cues?: Record<number, StoryCue[]>): StoryLine[] {
  if (text.length > 2_000_000) throw Error('This story is too large to display.');
  const lines: StoryLine[] = [];
  let scene = false;
  let frame: StoryFrame | undefined;
  let pending: StoryCue[] = [];
  let captions: string[] = [];
  let decision = -1;
  let join: number | undefined;
  const append = (line: StoryLine) => {
    if (!line.text.trim()) return;
    if (join !== undefined) { line.join = join; join = undefined; }
    if (captions.length) { line.caption = captions.join('\n'); captions = []; }
    if (frame) { line.frame = frame; frame = undefined; }
    if (pending.length) { line.cues = pending; pending = []; }
    lines.push(scene ? { ...line, scene: true } : line);
    scene = false;
  };
  let choices = new Map<string, string>();
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const [index, raw] of rows.entries()) {
    if (frames?.[index]) frame = frames[index];
    if (cues?.[index]) pending.push(...cues[index]);
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (/^\[(?:Scene\]|Background\(|Image\(|LargeBg\(|VerticalBg\()/i.test(line)) { scene = true; continue; }
    const dialogue = /^\[name\s*=\s*"((?:\\.|[^"\\])*)"\](.*)$/i.exec(line);
    const multiline = /^\[multiline(?:\((.*?)\))?\](.*)$/i.exec(line);
    if (dialogue || multiline) {
      const speaker = clean(dialogue ? dialogue[1].replace(/\\"/g, '"') : quoted(multiline![1] ?? '', 'name') ?? '');
      const text = clean((dialogue ?? multiline)![2]);
      append(speaker ? { speaker, text, kind: 'dialogue' } : { text, kind: 'narration' });
      continue;
    }
    if (/^\[Decision\(/i.test(line)) {
      scene = true;
      const options = quoted(line, 'options');
      if (options) {
        const labels = options.split(';').map(clean), values = quoted(line, 'values')?.split(';');
        choices = new Map(labels.map((label, i) => [values?.[i] ?? String(i + 1), label]));
        decision = lines.length;
        // Keep the original numbered transcript byte-for-byte for old links.
        // In EN a literal semicolon can occur in the final answer (main_8).
        // Preserve excess text there without inventing an unreferenced value.
        const parts = options.split(';');
        if (values && parts.length > values.length) {
          const tail = parts.splice(values.length - 1);
          parts.push(tail.join(';').replace(/\.;(?=\S)/g, '. '));
        }
        const answers = parts.map((part, i) => ({ label: clean(part), value: values?.[i] ?? String(i + 1) }));
        append({ decision: answers, text: labels.map((label, i) => `${i + 1}. ${label}`).join('\n'), kind: 'choice' });
      }
      continue;
    }
    if (/^\[Predicate\]/i.test(line)) {
      if (decision >= 0) join = decision;
      continue;
    }
    if (/^\[Predicate\(/i.test(line)) {
      scene = true;
      const references = quoted(line, 'references');
      if (references && references !== '*') {
        const values = references.split(';');
        const branch = decision >= 0 ? { decision, values } : undefined;
        append({ text: `Choice: ${values.map(value => choices.get(value) ?? value).join(' / ')}`, kind: 'choice', branch });
      } else if (decision >= 0) join = decision;
      continue;
    }
    // Location stamps and spells annotate a turn. Adding separate turns
    // would shift old bookmarks, dialogue links and transcript anchors.
    if (/^\[(?:AnimText|SpellSticker)\(/i.test(line)) {
      const body = line.slice(line.indexOf(']') + 1);
      for (const match of body.matchAll(/<p=\d+>(.*?)<\/>/gi)) {
        const label = clean(match[1]);
        if (label) captions.push(label);
      }
    }
    if (/^\[(?:Subtitle|Sticker|AnimText)\(/i.test(line)) {
      const value = quoted(line, 'text');
      const card = /^\[(sticker|subtitle)\(.*\b(?:alignment|duration|width)\s*=/i.exec(line)?.[1].toLowerCase();
      if (value) append({ text: clean(value), kind: 'narration', ...(card === 'sticker' || card === 'subtitle' ? { card } : {}) });
      continue;
    }
    if (!line.startsWith('[')) append({ text: clean(line), kind: 'narration' });
  }
  if (captions.length && lines.length) {
    const last = lines[lines.length - 1];
    last.caption = [last.caption, ...captions].filter(Boolean).join('\n');
  }
  // Outro stops/fades must never silence the final line while it is still being read.
  if (cues?.[rows.length]) pending.push(...cues[rows.length]);
  if (pending.length && lines.length) lines[lines.length - 1].endCues = pending;
  return lines;
}
export function nativeScriptUrl(revision: string, path: string): string {
  if (!/^[a-f0-9]{40}$/.test(revision) || !/^(?:activities|obt)\/[a-zA-Z0-9_/-]+$/.test(path) || path.includes('..')) throw Error('Invalid story source.');
  return `https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/${revision}/en/gamedata/story/${path}.txt`;
}

/** Index into this profile’s journeys, followed by the count and first reader location. */
export type StoryNameUse = [journeyIndex: number, lines: number, firstPart: number, firstLine: number];
export interface StorySpeaker {
  /** People can group verified dialogue labels without changing the script. */
  aliases?: string[];
  /** People only. Exact English speaker labels, excluding search-only names. */
  names?: { name: string; uses: StoryNameUse[] }[];
  chapterScoped?: boolean;
  profile?: { class?: string; race?: string; origin?: string; faction?: string; snippet?: string };
  id: string; name: string; icon?: string; lines: number; firstLine: number;
}
export interface StoryPair { a: string; b: string; count: number; firstLine?: number }
export interface StoryEpisode extends NativeStorySection {
  summary?: string; art?: string; minutes: number; cast: StorySpeaker[]; pairs: StoryPair[];
}
export interface StoryStats {
  redirects?: Record<string, string>;
  title: string; minutes: number; sections: StoryEpisode[]; cast: StorySpeaker[]; pairs: StoryPair[];
  revision: string; artRevision?: string; url: string; cover?: string;
  next?: { chapter: string; part: number };
}
export interface StoryJourney {
  chapter: string; title: string; category: string; recordTitle?: string; firstPart: number; firstLine: number; lines: number;
}
export interface StoryPeople {
  /** Optional shared source art for thumbnails taken directly from the script. */
  portraitArt?: Record<string, string>;
  /** Only retired People IDs, for original chapter evidence and existing URLs. */
  redirects?: Record<string, string>;
  cast: StorySpeaker[]; pairs: StoryPair[]; chapters: Record<string, string[]>; journeys: Record<string, StoryJourney[]>;
}
export const nativePlaceKey = (id: string, index: number) => 'arkpedia.story-reader-place.v1.' + id + '.' + index;
export function nativeReaderUrl(chapterId: string, index: number): string {
  return '/story/read?chapter=' + encodeURIComponent(chapterId) + '&part=' + index;
}
export { useStoryStats, useStoryPeople } from './nativeStoryHooks';

/** Reject arbitrary remote sources and encode fragment markers in the actual PNG names. */
export function sceneImage(revision?: string, file?: string, character = false): string | undefined {
  if (!revision || !/^[a-f0-9]{40}$/.test(revision) || !file) return;
  // Verified PRTS portraits missing from the pinned AVG inventory.
  if (character && /^avg_npc_(?:1271|1272|2046)_1\$1\.png$/.test(file)) {
    return LOCAL_STORY ? '/local-story-sprites-v60/' + file : storyReleaseUrl('story-map/sprites/' + file);
  }
  if (character ? !/^(?:[a-z0-9_#$-]+\/)?[a-z0-9_#$-]+\.png$/i.test(file)
    : !/^(?:images|backgrounds)\/[a-z0-9_-]+\.png$/i.test(file)) return;
  return 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/' + revision
    + '/assets/dyn/avg/' + (character ? 'characters/' : '') + file.split('/').map(encodeURIComponent).join('/');
}

/** Expand only the current section. Both forward and reverse movement get the same still. */
export function sceneFrames(lines: StoryLine[]) {
  let frame: StoryFrame = {};
  return lines.map(line => (frame = line.frame ?? frame));
}
