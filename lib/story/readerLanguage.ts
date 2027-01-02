import supplement from '../../config/story-supplement.json';
import { nativeScriptUrl, type StoryLine } from './nativeStory';
import { reconcileSpeakers } from './regionalSpeakers';
import { isStoryLanguage, type RegionalLanguage, type StoryLanguage } from './storyLanguages';
import type { StoryTextCue } from './storyText';

export * from './storyLanguages';

// These 27 scripts have no Traditional Chinese file at this revision.
const missingTW = /^(?:activities\/act21mini\/|obt\/(?:roguelike\/ro6|rogue\/rogue_6)\/|obt\/memory\/story_(?:tanya_1|doberm_1|rfalcn_2|turdus_1)_1$)/;

/** Limit opt-in downloads to the native text tree that was compared against
 * the reader package. Other records keep their own English source links. */
export function regionalScriptUrl(revision:string, path:string, language:StoryLanguage) {
  if (!isStoryLanguage(language) || language === 'en' || revision !== supplement.reader.revision ||
    !/^(?:activities|obt)(?:\/[a-zA-Z0-9_-]+)+$/.test(path) || language === 'tw' && missingTW.test(path)) return;
  const url = nativeScriptUrl(revision, path);
  const stem = 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/' + revision;
  if (url === stem + '/en/gamedata/story/' + path + '.txt') return stem + '/' + language + '/gamedata/story/' + path + '.txt';
}

interface Adjustment {
  count:number;
  squares?:[number, number];
  pair?:[number, string, string];
  missing?:Record<number,string>;
  formatting?:number[];
}

// The CN script animates individual squares in three progress labels.
// Two other scenes have extra clear commands but the same text. The
// remaining differences are verified split or missing utterances.
const chineseLayout:Record<string,Adjustment> = {
  'obt/main/level_main_15-08_end':{ count:292, squares:[6,6] },
  'obt/main/level_main_15-11_beg':{ count:180, squares:[170,6] },
  'obt/main/level_main_15-13_beg':{ count:178, squares:[175,12] },
  'activities/act33side/level_act33side_03_end':{ count:228, formatting:[199,200] },
  'activities/act48side/level_act48side_st01':{ count:235, formatting:[5,11] },
  'activities/act45side/level_act45side_04_beg':{ count:153, pair:[138,'Morpheus','莫菲丝'] },
  'activities/act45side/level_act45side_07_beg':{ count:77, missing:{ 20:'Father', 34:'Sakiko Togawa' } },
  'activities/act45side/level_act45side_08_beg':{
    count:232, pair:[217,'Uika Misumi','三角初华'], missing:{ 77:'Sakiko Togawa', 85:'Iris' },
  },
};

function sameValues(a?:string[], b?:string[]) {
  return a?.length === b?.length && (!a || a.every((value, i) => value === b?.[i]));
}

// In this edition two conversations trade places around the same narration.
// The original charslot poses (4184 #4, then 4184 #1 and 4182 #14) identify
// each pair. Their order matters for the portrait, source link and parallel EN.
function alignMujicaOpening(source:StoryLine[], rows:StoryLine[]) {
  if (source.length !== 221 || rows.length !== 221) return;
  const mapped = rows.slice();
  for (const [i, at, speaker, name] of [
    [39,43,'Uika Misumi','三角初华'], [40,44,'Uika Misumi','三角初华'],
    [43,39,'Uika Misumi','三角初华'], [44,40,'Sakiko Togawa','丰川祥子'],
  ] as const) {
    if (source[i]?.speaker !== speaker || rows[at]?.speaker !== name || rows[at].kind !== 'dialogue' ||
        rows[at].branch || rows[at].join !== undefined || rows[at].decision) return;
    mapped[i] = rows[at];
  }
  return mapped;
}

function textShape(line:StoryLine, formatting:boolean) {
  return line.stageText?.filter(t => t.kind !== 'speech' && (!formatting || t.kind !== 'clear')).map(t => t.kind).join() ?? '';
}

function translatedCues(original:StoryLine, translated:StoryLine) {
  const local = translated.stageText ?? [];
  const output:StoryTextCue[] = [];
  // Only emphasis offsets and the number of translated labels belong to
  // the new text. Keep timing, placement and clearing on the reader clock.
  for (const cue of original.stageText ?? []) {
    if (cue.kind === 'clear') output.push(cue);
    else if ('count' in cue) {
      const label = local.find(other => other.kind === cue.kind);
      output.push(label && 'count' in label ? { ...cue, count:label.count } : cue);
    } else {
      const part = local.find(other => other.kind === cue.kind);
      const ink = part && 'ink' in part ? part.ink : undefined;
      output.push({ ...cue, ink });
    }
  }
  const speech = local.find(cue => cue.kind === 'speech');
  if (speech?.kind === 'speech' && speech.ink && !output.some(cue => cue.kind === 'speech')) {
    output.push({ kind:'speech', ink:speech.ink });
  }
  for (const cue of output) {
    if ('ink' in cue && cue.ink) cue.ink = cue.ink
      .map(run => ({ ...run, end:Math.min(translated.text.length, run.end) }))
      .filter(run => run.start < run.end);
  }
  return output.length ? output : undefined;
}

/** Project translated copy onto canonical rows. Validate the complete path,
 * including unchosen replies, before displaying any of the new language. */
export function regionalLines(source:StoryLine[], regional:StoryLine[], language:RegionalLanguage, path:string) {
  const adjust = language === 'cn' ? chineseLayout[path] : undefined;
  if (!source.length || adjust && source.length !== adjust.count) return;
  if (language === 'cn' && path === 'activities/act45side/level_act45side_st01') {
    const mapped = alignMujicaOpening(source, regional);
    if (!mapped) return;
    regional = mapped;
  }
  const lines:StoryLine[] = [];
  const english = new Set<number>();
  const decisions = new Map<number,number>();
  let cursor = 0;
  for (const [i, original] of source.entries()) {
    const missing = adjust?.missing?.[i];
    if (missing) {
      if (original.speaker !== missing || original.kind !== 'dialogue' || original.join !== undefined) return;
      english.add(i);
      lines.push(original);
      continue;
    }
    const at = cursor++;
    let local = regional[at];
    if (!local || local.kind !== original.kind || !!local.speaker !== !!original.speaker || !!local.caption !== !!original.caption) return;
    if (local.decision?.some(reply => typeof reply.label !== 'string' || !reply.label.trim())) return;
    if (adjust?.squares?.[0] === i) {
      const squares = original.text.match(/( ■)+$/u)?.[0];
      if (!squares || local.text !== '预计进度：') return;
      for (let j = 0; j < adjust.squares[1]; j++) {
        const glyph = regional[cursor++];
        if (glyph?.text !== '■' || glyph.card !== 'sticker' || glyph.kind !== 'narration') return;
      }
      local = { ...local, text:local.text + squares };
    }
    if (adjust?.pair?.[0] === i) {
      const second = regional[cursor++];
      if (original.speaker !== adjust.pair[1] || local.speaker !== adjust.pair[2] ||
        second?.speaker !== local.speaker || second.kind !== 'dialogue' || second.stageText || second.join !== undefined) return;
      local = { ...local, text:local.text + '\n' + second.text };
    }
    const formatting = !!adjust?.formatting?.includes(i) || adjust?.squares?.[0] === i - 1;
    if ((!formatting && original.card !== local.card) || textShape(original, formatting) !== textShape(local, formatting)) return;
    if (!sameValues(original.decision?.map(o => o.value), local.decision?.map(o => o.value)) ||
      !sameValues(original.branch?.values, local.branch?.values) ||
      (local.branch ? decisions.get(local.branch.decision) : undefined) !== original.branch?.decision ||
      (local.join !== undefined ? decisions.get(local.join) ?? -1 : undefined) !== original.join) return;
    if (local.decision) decisions.set(at, i);
    lines.push({ ...original, text:local.text, speaker:local.speaker, caption:local.caption,
      decision:original.decision?.map((reply, j) => ({ ...reply, label:local.decision![j].label })),
      stageText:translatedCues(original, local) });
  }
  if (cursor !== regional.length) return;
  return { lines, english, unlinked:reconcileSpeakers(source, lines, language, path) };
}
