import { LOCAL_STORY, storyReleaseUrl } from './storyRelease';
import catalogue from '../../config/story-catalogue-supplement.json';
import { assignStoryRowIds, storyDialogue } from './storyDialogue';
import { cleanStoryText as clean, speechText, textCommand, type StoryTextCue } from './storyText';
import itemArt from './storyItems.json';
import cutinArt from './storyCutins.json';
import portraitArt from './storyPortraits.json';
export interface NativeStorySection { index: number; code: string; title: string; path: string; tag: string }
export interface NativeStoryChapter { title: string; category: 'main' | 'side' | 'mini'; revision: string; sections: NativeStorySection[] }
export type NativeStories = Record<string, NativeStoryChapter>;
export type StorySlot = 'l' | 'm' | 'r';
export type StoryDirection = 'left' | 'right' | 'up' | 'down';
/** A static composition. Pictures name inventory entries relative to their pinned AVG tree. */
export interface StoryFrame {
  bg?: string; l?: string; m?: string; r?: string; focus?: StorySlot;
  /** Untouched portraits that may differ between replies. */
  inheritPortraits?: StorySlot[];
  focusPair?: [StorySlot, StorySlot];
  mask?: Partial<Record<StorySlot, [number, number]>>;
  crop?: { x: number; y: number; zoom: number; scaleY?: number };
  size?: [number, number]; tiled?: boolean; layer?: number;
  panorama?: { columns: number; files: string[]; widths: number[]; heights: number[]; x: number; y: number; zoom: number };
  fit?: 'showall';
  glitch?: StorySlot[];
  material?: Partial<Record<StorySlot, 'greenscreen_weak' | 'greenscreen_middle'>>;
  copy?: StorySlot[];
  entry?: Partial<Record<StorySlot, StoryDirection>>;
  rotate?: { angle: number; duration: number };
}
/** Timings in seconds. Audio IDs are file stems from the pinned script variables, never URLs. */
export interface StoryAudioCue {
  at?: number;
  kind: 'music' | 'stopMusic' | 'musicVolume' | 'sound' | 'stopSound' | 'soundVolume';
  key?: string; intro?: string; channel?: string; loop?: boolean;
  volume?: number; fade?: number; crossTime?: number; delay?: number; block?:true;
}
export interface StoryMotionCue {
  at?: number;
  kind: 'shake' | 'fade' | 'pan' | 'actor' | 'filter' | 'ambient' | 'impact' | 'focus' | 'curtain';
  motif?: string; layer?: number; rotation?: number; direction?: number;
  rotationX?: number; rotationY?: number; scaleYFrom?: number; scaleY?: number; z?: number;
  xTo?: number; yTo?: number; moveTime?: number; fadeEffect?: boolean;
  colorFrom?: string; initR?: number; block?: boolean; groupJump?: boolean; repeat?: boolean;
  ease?: 'linear' | 'insine' | 'outsine' | 'inoutsine' | 'outquad' | 'inoutquad' | 'outcubic'
    | 'inoutcubic' | 'inquart' | 'inoutquart' | 'outquint' | 'inoutquint' | 'inexpo' | 'incirc'
    | 'outcirc' | 'outback' | 'outbounce' | 'inoutbounce' | 'outflash';
  exit?: StoryDirection; flip?: boolean; flipY?: boolean;
  relative?: boolean; copy?: boolean; end?: boolean; opacityTime?: number;
  /** EN camera defaults are 30, 90, true. */
  vibrato?: number; randomness?: number; fadeout?: boolean;
  gradient?: boolean; image?: 'images/blocker_movi.png'; focusId?: string;
  target?: 'bg' | 'cg' | 'lbg' | 'char' | 'cgitem';
  duration?: number; delay?: number;
  x?: number; y?: number; xFrom?: number; yFrom?: number; zoom?: number; zoomFrom?: number;
  slot?: StorySlot; action?: 'move' | 'jump' | 'shake' | 'exit' | 'zoom'; power?: number; times?: number;
  color?: string; opacity?: number; opacityFrom?: number;
  style?: 'slider'; inverse?: boolean;
  pivot?: [number, number];
  effect?: 'grayscale' | 'colorinverse' | 'chaos'; amount?: number; amountFrom?: number;
}
/** Only intervening pictures need a separate frame. For the last change
 * the reader reuses the ordinary still, including when restoring a seek. */
export interface StorySceneCue {
  kind:'scene'; plane:'cast' | StorySlot | 'backdrop' | 'rotation';
  frame?:StoryFrame; at?:number; delay?:number; duration?:number; block?:boolean;
  exit2?:StoryDirection; end?:boolean; ease?:StoryMotionCue['ease'];
}
/** A temporary, silent change of cast before the next spoken line. */
export interface StoryTableauCue extends Pick<StoryFrame, StorySlot | 'mask' | 'copy' | 'material' | 'glitch'> {
  kind: 'tableau'; at: number; duration: number; delay?: number;
}
export interface StoryPanelCue {
  kind: 'panel'; at?: number; delay?: number; duration?: number;
  block?: boolean; blockTime?: number;
  group: 'cutin' | 'interlude' | 'display' | 'timer' | 'theater' | 'item' | 'cgitem'
    | 'imgeffect' | 'focusparam' | 'warp' | 'trigger';
  trigger?: 'video' | 'battle' | 'tutorial' | 'home'; target?: string;
  fadeStyle?: 'horiz_expand_center'; povX?: number; size?: number;
  panelStyle?: 0 | 1 | 2 | 3 | 'photo' | 'cutin'; label?: string;
  grayscale?: boolean; blur?: boolean;
  id: string; clear?: boolean; visible?: boolean;
  shape?: 'vertical' | 'horizontal' | 'square';
  shapeScaleFrom?: number; shapeScale?: number;
  shapeScaleYFrom?: number; shapeScaleY?: number;
  spriteX?: number; spriteY?: number; spriteDirection?: 'lin' | 'rin';
  animeKv?: 'act47side_01' | 'act49side_01' | 'act49side_02' | 'act3mainss_01' | 'act3mainss_02' | 'act4mainss_01';
  entryIndex?: number; entryFrom?: number; entryTo?: number;
  slot?: StorySlot; sprite?: string; bg?: string; motif?: string;
  x?: number; y?: number; width?: number; height?: number;
  xFrom?: number; yFrom?: number; xTo?: number; yTo?: number;
  zoomFrom?: number; zoom?: number; opacityFrom?: number; opacity?: number;
  seconds?: number;
  item?: string; layer?: number; moveTime?: number; moveDelay?: number;
  plane?:'bgover' | 'charover' | 'cgover'; ease?:'outquad';
  opacityTime?: number; zoomTime?: number; rotationFrom?: number; rotation?: number; rotationTime?: number;
}
export interface StoryDialogCue {
  kind:'dialog'; at?:number; delay?:number; duration:number; block?:boolean; textAt?:number;
}
/** A final card dismissal, or a terminal wait with no following action. */
export interface StoryTextEndCue {
  kind:'textEnd'; at?:number; delay?:number; duration?:number; target?:'sticker' | 'subtitle'; id?:string;
}
export interface StoryCastFocusCue {
  kind:'castFocus'; at?:number; delay?:number; pair?:[StorySlot, StorySlot];
}
export type StoryCue = StoryAudioCue | StoryMotionCue | StoryTableauCue | StoryPanelCue | StorySceneCue | StoryDialogCue | StoryTextEndCue | StoryCastFocusCue;
export interface StoryLine {
  /** Stable #line and bookmark ID when different from the reading position. */
  rowId?: number;
  frame?: StoryFrame; speaker?: string; text: string; kind: 'dialogue' | 'narration' | 'choice'; scene?: boolean; person?: string;
  cues?: StoryCue[]; endCues?: StoryCue[];
  /** Explicit Delay time before this text, excluding all blocking holds. */
  textAt?: number;
  /** Options are ordered. Neither labels nor predicate values are unique. */
  decision?: { label: string; value: string }[];
  /** Lexically preceding decision and accepted script values. Nested paths
   * may still hold an earlier value when that decision was skipped. */
  branch?: { decision: number; values: string[] };
  /** First existing row after an unconditional predicate reset. */
  join?: number;
  caption?: string;
  stageText?: StoryTextCue[];
  card?: 'sticker' | 'subtitle';
  sticker?: { color: string; x: number; y: number; duration: number; width: number; size: number; alignment: 'center' };
}
const quoted = (line: string, field: string) => {
  const value = new RegExp(`(?:^|[,(\\s])${field}="((?:\\\\.|[^"\\\\])*)"`).exec(line)?.[1];
  return value?.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
};
// Only retain bounded, centered stickers. Never use raw markup as style.
function storySticker(line: string, value: string): StoryLine['sticker'] {
  const color = /^<color=(#[a-f0-9]{6})>[\s\S]+<\/color>$/i.exec(value)?.[1];
  if (!color || quoted(line, 'alignment') !== 'center') return;
  const fields = new Map<string, number>();
  const args = line.replace(/"(?:\\.|[^"\\])*"/g, '');
  for (const match of args.matchAll(/[(,]\s*(x|y|width|size|duration)\s*=\s*(-?[\d.]+)\s*(?=[,)])/ig)) {
    fields.set(match[1].toLowerCase(), Number(match[2]));
  }
  const [x, y, duration, width, size] = ['x', 'y', 'duration', 'width', 'size'].map(key => fields.get(key) ?? NaN);
  if (Math.abs(x) <= 1920 && Math.abs(y) <= 1080 && duration > 0 && duration <= 30
    && width > 0 && width <= 1920 && size > 0 && size <= 128) {
    return { color, x, y, duration, width, size, alignment:'center' };
  }
}
/** Keep imported metadata separate from text. The optional offline audit
 * follows each text directive to its numbered row or unnumbered overlay. */
export function parseNativeStory(text: string, frames?: Record<number, StoryFrame>, cues?: Record<number, StoryCue[]>,
  observe?:(sourceIndex:number, nextRow:number, overlay?:StoryTextCue) => void): StoryLine[] {
  if (text.length > 2_000_000) throw Error('This story is too large to display.');
  const lines: StoryLine[] = [];
  const inserted:number[] = [];
  let scene = false;
  let frame: StoryFrame | undefined;
  let pending: StoryCue[] = [];
  let captions: string[] = [];
  let stageText: StoryTextCue[] = [];
  const clears:[number,StoryTextEndCue][] = [];
  let elapsed = 0;
  let decision = -1;
  let join: number | undefined;
  const append = (line: StoryLine) => {
    if (!line.text.trim()) return;
    if (elapsed > 0) line.textAt = elapsed;
    elapsed = 0;
    clears.length = 0;
    if (stageText.length) { line.stageText = stageText; stageText = []; }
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
    observe?.(index, lines.length);
    if (/^\[(?:Scene\]|Background\(|Image\(|LargeBg\(|VerticalBg\()/i.test(line)) { scene = true; continue; }
    const delay = /^\[delay\(\s*time\s*=\s*"?([\d.]+)/i.exec(line)?.[1];
    if (delay && Number.isFinite(+delay)) { elapsed = Math.round((elapsed + +delay) * 1000) / 1000; continue; }
    const dialogue = storyDialogue(line);
    const multiline = /^\[multiline(?:\((.*?)\))?\](.*)$/i.exec(line);
    if (dialogue || multiline) {
      const speaker = clean(dialogue?.speaker ?? quoted(multiline![1] ?? '', 'name') ?? '');
      const rawText = dialogue?.text ?? multiline![2];
      const text = clean(rawText);
      if (text && dialogue?.recovered) {
        inserted.push(lines.length);
        // Older imports stored explicit waits only on preceding cues.
        // A name's own delay starts after that clock, never before it.
        const at = pending.reduce((time, cue) => Math.max(time, cue.at ?? 0), elapsed);
        elapsed = Math.round((at + dialogue.delay) * 1000) / 1000;
      }
      const styling = speechText(rawText, multiline ? multiline[1] ?? '' : undefined);
      if (text && styling) stageText.push(styling);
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
    // Keep clears and temporary overlays with the following turn. Numbered
    // transcript rows and inline labels stay compatible with old bookmarks.
    if (/^\[(?:Subtitle|Sticker|StickerClear|AnimText|AnimTextClean|SpellSticker|SpellStickerClear)[(\]]/i.test(line)) {
      const value = quoted(line, 'text');
      const command = textCommand(line, value, captions, elapsed);
      if (command?.kind === 'clear' && (command.target === 'sticker' || command.target === 'subtitle')) {
        clears.push([pending.length, { kind:'textEnd', target:command.target, id:command.id, at:command.at, duration:command.duration }]);
      }
      if (command) observe?.(index, lines.length, command);
      if (command) stageText.push(command);
      if (!/^\[(?:Subtitle|Sticker|AnimText)\(/i.test(line)) continue;
      const card = /^\[(sticker|subtitle)\(.*\b(?:alignment|duration|width)\s*=/i.exec(line)?.[1].toLowerCase();
      if (value) {
        const sticker = card === 'sticker' ? storySticker(line, value) : undefined;
        append({ text: clean(value), kind: 'narration', ...(card === 'sticker' || card === 'subtitle' ? { card } : {}),
          ...(sticker && { sticker }) });
      }
      continue;
    }
    if (!line.startsWith('[')) {
      const styling = speechText(line);
      if (styling) stageText.push(styling);
      append({ text: clean(line), kind: 'narration' });
    }
  }
  if (captions.length && lines.length) {
    const last = lines[lines.length - 1];
    last.stageText = [...last.stageText ?? [], ...stageText.filter(c => c.kind === 'location' || c.kind === 'spell')];
    last.caption = [last.caption, ...captions].filter(Boolean).join('\n');
  }
  // Outro stops/fades must never silence the final line while it is still being read.
  if (cues?.[rows.length]) pending.push(...cues[rows.length]);
  // Keep the final card on its own numbered row until Continue. A final
  // delay with no later cue would otherwise disappear with the text clock.
  for (const [index, cue] of clears.reverse()) pending.splice(index, 0, cue);
  if (elapsed > 0 && !pending.some(c => (c.at ?? 0) >= elapsed)) pending.push({ kind:'textEnd', at:elapsed });
  if (pending.length && lines.length) lines[lines.length - 1].endCues = pending;
  assignStoryRowIds(lines, inserted);
  return lines;
}
export function nativeScriptUrl(revision: string, path: string): string {
  if (revision === catalogue.source && /^uniequip_\d{3}_[a-z0-9_]+$/.test(path)) {
    return `https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/${revision}/en/gamedata/excel/uniequip_table.json`;
  }
  if (revision === catalogue.archiveRevision) {
    if (!/^activities\/(?:act1sandbox\/level_act1sandbox_(?:entry|ending_[123])|act17d1\/level_act17d1_entry)$/.test(path)) {
      throw Error('Invalid archived story source.');
    }
    return `https://raw.githubusercontent.com/PuppiizSunniiz/ArknightsGameData_YoStar/${revision}/en_US/gamedata/story/${path}.txt`;
  }
  if (revision === catalogue.miniRevision) {
    if (!/^activities\/act13mini\/level_act13mini_st0[1-6]$/.test(path)) throw Error('Invalid archived vignette source.');
    return `https://raw.githubusercontent.com/akgcc/akgcc.github.io/${revision}/gamedata/en_US/story/${path}.txt`;
  }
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
export function nativeReaderUrl(chapterId: string, index: number): string {
  return '/story/read?chapter=' + encodeURIComponent(chapterId) + '&part=' + index;
}
export { useStoryStats, useStoryPeople } from './nativeStoryHooks';

const verifiedPortraits = new Set(portraitArt.files);
// This AVG revision supplies face cutouts for a few complete character slots.
// Match the full source path so every renderer keeps the exact pose and expression.
const completePortraits = new Map(portraitArt.replacements.files.map(name => [name.split('#')[0] + '/' + name, name]));
const mirroredPortrait = (name: string) =>
  'https://raw.githubusercontent.com/akgcc/arkdata/' + portraitArt.revision + '/assets/avg/characters/' + encodeURIComponent(name);

const archivedLuoArt = 'c3e445e67f358120b445f98e9f59cc3ca65d0a5d';

/** Reject arbitrary remote sources and encode fragment markers in the actual PNG names. */
export function sceneImage(revision?: string, file?: string, character = false): string | undefined {
  if (!revision || !/^[a-f0-9]{40}$/.test(revision) || !file) return;
  // The Luo collaboration's CGs survive at the NPC archive's revision.
  // Never use an arbitrary game filename as an alternate source path.
  if (file === 'images/31_luo_i1.png' || file === 'images/31_luo_i2.png') {
    if (character || revision !== archivedLuoArt) return;
    return 'https://raw.githubusercontent.com/fexli/ArknightsResource/6def0f62d59cbdf42f07046cb0064d07c53be578/avgs/'
      + file.slice('images/'.length);
  }
  // The original seventeen face IDs survive in the script. This image
  // revision lacks their expressions, so display the same static art as
  // the NPC archive. Future AVG revisions can resolve the exact files.
  if (character && revision === archivedLuoArt) {
    if (/^avg_npc_598_1#(?:[1-9]|10)\$1\.png$/.test(file)) return 'https://arknights.wiki.gg/images/Ah_Gen.png?9e5b42';
    if (/^avg_npc_604_1#[1-7]\$1\.png$/.test(file)) return 'https://arknights.wiki.gg/images/Biu.png?db3987';
  }
  if (file.startsWith('cutin/')) {
    if (!character || !/^cutin\/characters\/cutin_char_\d+\.png$/.test(file) || !cutinArt.files.includes(file)) return;
    return 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/' + cutinArt.revision + '/assets/dyn/' + file;
  }
  if (file.startsWith('mirror/')) {
    const png = file.slice(7);
    if (!character || !/^[a-z0-9_-]+(?:#\d+)?(?:\$\d+)?\.png$/.test(png) || !verifiedPortraits.has(png)) return;
    return mirroredPortrait(png);
  }
  if (character && revision === portraitArt.replacements.revision) {
    const complete = completePortraits.get(file);
    if (complete) return mirroredPortrait(complete);
  }
  // Verified PRTS portraits missing from the pinned AVG inventory.
  if (character && /^avg_npc_(?:1271|1272|2046)_1\$1\.png$/.test(file)) {
    return LOCAL_STORY ? '/local-story-sprites-v60/' + file : storyReleaseUrl('story-map/sprites/' + file);
  }
  if (file.startsWith('items/')) {
    if (character || !itemArt.files.includes(file)) return;
    // Items use a separately verified inventory across AVG scene revisions.
    revision = itemArt.revision;
  } else if (character ? !/^(?:[a-z0-9_#$-]+\/)?[a-z0-9_#$-]+\.png$/i.test(file)
    : !/^(?:images|backgrounds)\/[a-z0-9_-]+\.png$/i.test(file)) return;
  return 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/' + revision
    + '/assets/dyn/avg/' + (character ? 'characters/' : '') + file.split('/').map(encodeURIComponent).join('/');
}

/** Expand only the current section. Both forward and reverse movement get the same still. */
export function sceneFrames(lines: StoryLine[]) {
  let frame: StoryFrame = {};
  return lines.map(line => (frame = line.frame ?? frame));
}
