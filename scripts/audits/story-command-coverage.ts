/**
 * Offline audit of the pinned EN scripts and the actual reader supplements.
 * node --import tsx scripts/audits/story-command-coverage.ts EN imports story-reader [story-audio/index.json]
 * Append --sandbox-roundtrip ROOT after the audio index to check Relaunch
 * Anchor under ROOT/{data,public}/story-reader separately from the pin.
 * Append --player-evidence FILE to require matching browser results for
 * both delivery modes in Chromium and WebKit.
 * Redirect stdout to JSON. reconciliation.occurrences follows the original
 * 250 partial and 17 unsupported directives, including resolved ones.
 * Also run build-story-effects.ts --check for byte-level packaging and
 * masked-actor checks. Never requests media.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { StoryCue, StoryFrame, StoryLine, StorySceneCue, StoryStats } from '../../lib/story/nativeStory';
import type { StoryTextCue } from '../../lib/story/storyText';
import { isStoryAudio, pinnedStoryCues, verifyStoryAudio } from '../../lib/story/storyAudioCorrections';
import { clipLevel, storyAudioFrames } from '../../lib/story/storyAudioState';
import { storyDialogue } from '../../lib/story/storyDialogue';
import { dialogueGaps } from '../../lib/story/storyRowAddress';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import { summarizeDefaults, timingDefault } from './story-command-defaults';
import { checkOverlap, sectionClocks, summarizeClocks, type Overlap } from './story-command-overlap';
import { audioEvidence, needsReview, originalIssues, reconcile, waitEvidence, type Disposition, type Occurrence, type Place } from './story-command-reconciliation';
import { reviewPlayback } from './story-command-playback';
import { playerEvidence } from './story-command-evidence';

type Counts = Record<string,number>;
type Fields = Record<string,string>;
type Observation = {
  row:number; line:string; command:string; textIndex:number; at?:number; repair?:string; ignored?:boolean;
  cue?:StoryCue; stage?:StorySceneCue; tableau?:StoryCue; castFocus?:StoryCue;
  overlap?:Overlap;
};
type Replay = { text:string; frames:Record<number,StoryFrame>; cues:Record<number,StoryCue[]> };
type Group = 'motion' | 'panel' | 'audio' | 'scene' | 'metadata' | 'text' | 'branch' | 'timing' | 'unsupported';

// Reviewed vocabulary after normalization. A field in this list has been
// inventoried. Actual cue, frame, text and omission checks follow separately.
const schema:Record<string,[Group,string,string]> = {
  characteraction:['motion', 'actor', 'block delay direction duration fadetime isblock loop name power pwoer scale time times type xpos y ypos'],
  camerashake:['motion', 'shake', 'block delay duration fadeout fadetime focus isblock randomness stop strength vibrato xstrength ystrength'],
  cameraeffect:['motion', 'filter', 'amount block effect fadetime from initamount keep to'],
  imagetween:['motion', 'pan', 'block duration ease fadetime image screenadapt tiled x xfrom xfromscale xscale xscalefrom xscaleto xto y yfrom yfromscale yscale yscalefrom yscaleto yt yto'],
  backgroundtween:['motion', 'pan', 'block duration ease else fadetime image isblock screenadapt x xfrom xscale xscalefrom xscaleto xto y yfrom yscale yscalefrom yscaleto yto'],
  largebgtween:['motion', 'pan', 'block duration ease xfrom xscalefrom xscaleto xto yfrom yscalefrom yscaleto yto'],
  bgeffect:['motion', 'ambient', 'block delay duration fade fadetime flip layer movetime name x xto y yto'],
  effect:['motion', 'impact', 'delay flip layer movetime name rox roy roz x xto y ypos yscale z'],
  curtain:['motion', 'curtain', 'a afrom ato block direction duration fadetime fillfrom fillto grad isblock'],
  focusout:['motion', 'focus', 'block duration fadetime from id to type'],
  blocker:['motion', 'fade', 'a afrom b bfrom block duration ease fadetime g gfrom image initr inverse isblock r rfrom style'],
  charactercutin:['panel', 'cutin', 'block fadestyle fadetime name offsetx povx style widgetid width'],
  timersticker:['panel', 'timer', 'size time width x y'],
  timerclear:['panel', 'timer', 'afrom ato duration'],
  cgitem:['panel', 'cgitem', 'aduration afrom ato block duration ease image layer pdelay pduration pfrom pto rduration rfrom rto sduration sfrom sto style'],
  hidecgitem:['panel', 'cgitem', 'block fadetime image'],
  showitem:['panel', 'item', 'fadestyle fadetime image offsetx style width'],
  hideitem:['panel', 'item', 'block fadetime'],
  avgdisplay:['panel', 'display', 'afrom ato block duration entryfrom entryto id isblock layer name scalex scalexto scaley scaleyto slot style x xto y yto'],
  interlude:['panel', 'interlude', 'aduration afrom ato block channel char clear direction duration fadetime isblock maskid name offset pfrom pto sduration sfrom size slot sto style switch tsduration tsfrom tsto type'],
  theater:['panel', 'theater', 'mode'],
  warp:['panel', 'warp', 'name'],
  focusparam:['panel', 'focusparam', 'blur effect'],
  imgeffect:['panel', 'imgeffect', 'image name'],
  tutorial:['panel', 'trigger', 'waitforsignal'],
  gotopage:['panel', 'trigger', 'dest'],
  startbattle:['panel', 'trigger', 'stageid'],
  video:['panel', 'trigger', 'res'],
  playmusic:['audio', 'music', 'block crossfade crosstime delay fadetime intro key volume'],
  stopmusic:['audio', 'stopMusic', 'block crossfade fadetime time'],
  musicvolume:['audio', 'musicVolume', 'channel fadetime volume'],
  playsound:['audio', 'sound', 'block channel crossfade crosstime delay fadetime key loop volume'],
  soundvolume:['audio', 'soundVolume', 'channel fadetime volume'],
  stopsound:['audio', 'stopSound', 'channel duration fadetime isblock key time volume'],
  character:['scene', '', 'blackend blackend1 blackend2 blackstart blackstart1 blackstart2 block delay duration enter enter2 exit2 fadeout fadetime focus isblock name name1 name2 screenadapt slot time'],
  charslot:['scene', '', 'action aduration afrom ato bend block bstart delay direction duration ease end fadetime focus glitch grad isblock iscopy matname name posfrom posto poszoom power random scale slot time times'],
  background:['scene', '', 'block duration fadetime height image isblock screenadapt tiled time width x xscale xscaleto y yfrom ypos yscale yscaleto'],
  image:['scene', '', 'block ease fadetime height image isblock layer screenadapt tiled time width x xfrom xpos xscale xscalefrom xscaleto xto y yfrom ypos yscale yscalefrom yscaleto yto'],
  largebg:['scene', '', 'block cggroup fadetime imagegroup solidheight solidwidth x xscale y yscale'],
  verticalbg:['scene', '', 'cggroup fadetime imagegroup solidheight solidwidth x xscale y yscale'],
  gridbg:['scene', '', 'block fadetime imagegroup solidheight solidwidth x xscale y yscale'],
  imagerotate:['scene', '', 'angle block ease fadetime image isblock'],
  header:['metadata', '', 'deny_auto_switch_scene fit_mode is_autoable is_skippable is_tutorial key'],
  skipnode:['metadata', '', 'mode'],
  skiptothis:['metadata', '', ''],
  name:['text', '', 'delay name'],
  multiline:['text', '', 'delay end name'],
  sticker:['text', '', 'afrom alignment ato block delay duration fadetime hidelog id multi size text width x y'],
  stickerclear:['text', '', ''],
  spellsticker:['text', '', 'action alpha angle block id style x xscale y yscale'],
  spellstickerclear:['text', '', 'block'],
  subtitle:['text', '', 'afrom alignment ato block delay duration fadetime multi size text width x y'],
  animtext:['text', '', 'block id name pos style'],
  animtextclean:['text', '', ''],
  decision:['branch', '', 'options values'],
  predicate:['branch', '', 'references'],
  dialog:['timing', '', 'block fadetime time'],
  delay:['timing', '', 'block time'],
  invalid:['unsupported', '', ''],
  duration:['unsupported', '', ''],
  fadetime:['unsupported', '', 'fadetime'],
};
const allowed = new Map(Object.entries(schema).map(([key, [, , fields]]) => [key, new Set(fields.split(' '))]));
const read = (file:string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const add = (counts:Counts, name:string, n=1) => { counts[name] = (counts[name] ?? 0) + n; };

// Parse only the directive, never a comma or "key=" inside a quoted label,
// speaker name or the dialogue following a closing bracket.
export function readDirective(line:string) {
  const match = /^\[((?:[^"\]]|"(?:\\.|[^"\\])*")*)\]/.exec(line);
  if (!match) throw Error('Unclosed directive');
  const body = match[1].trim();
  const cmd = body ? /^\w+/.exec(body)?.[0].toLowerCase() : 'invalid';
  if (!cmd || !allowed.has(cmd)) throw Error('Unreviewed command ' + (cmd ?? body));
  const fields:Fields = Object.create(null);
  const duplicates:Record<string,string[]> = Object.create(null);
  const empty:string[] = [], repeated:string[] = [], conflict:string[] = [];
  const args = /^\w+\s*=/.test(body) ? '(' + body + ')' : body.slice(cmd.length).trim();
  if (args && (!args.startsWith('(') || !args.endsWith(')'))) throw Error('Unrecognized ' + cmd + ' syntax');
  const residue = args.replace(/[(,]\s*(\w+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^,)\s]*))/g,
    (_, key:string, quoted?:string, value?:string) => {
      const field = key.toLowerCase();
      if (!allowed.get(cmd)!.has(field)) throw Error('Unreviewed field ' + cmd + '.' + field);
      const text = (quoted ?? value ?? '').trim().toLowerCase();
      if (field in fields) {
        (duplicates[field] ??= [fields[field]]).push(text);
        repeated.push(field);
        if (fields[field] !== text) conflict.push(field);
      }
      if (!value && quoted == null) empty.push(field);
      fields[field] = text;
      return '';
    });
  if (!/^[\s,)]*$/.test(residue)) throw Error('Unparsed arguments in ' + cmd);
  const [group, target] = schema[cmd];
  return { cmd, group, target, fields, empty, repeated, conflict, duplicates };
}

type Directive = ReturnType<typeof readDirective>;
const missing = (name:string) => { throw Error('No reviewed projection for ' + name); };

/** Check the action that survived parsing before counting it as mapped.
 * Object identity in the final cue lists is checked independently. */
export function checkProjection(parsed:Directive, item:Pick<Observation,'cue'|'stage'|'command'|'at'|'repair'|'ignored'|'tableau'|'castFocus'|'overlap'>,
  imageActive = false, previous?:Pick<Observation,'row'|'stage'|'repair'|'line'>, location?:string) {
  const { command, cue, stage } = item;
  const { cmd, group, target, fields:f } = parsed;
  if (item.ignored) {
    assert(!cue && !stage && !item.tableau && !item.castFocus && item.at == null && (
      location === 'story_cement_set_1/0:377' && item.repair === 'emptyInstruction' && command === '[]' ||
      location === 'main_14/42:290' && item.repair === 'orphanDuration' && command === '[duration]' ||
      location === 'act15d0/15:357' && item.repair === 'emptyShake' && cmd === 'camerashake' &&
        f.duration === '' && f.xstrength === '0' && f.ystrength === '0' && f.vibrato === '0' && f.randomness === '0'
    ), 'Unexpected ignored command');
    return 'ignored';
  }
  if (group === 'unsupported') {
    if (item.repair === 'breezeExit') {
      assert(location === 'story_breeze_set_1/0:47' && command === '[fadetime=1.5]' && previous?.row === 46 &&
        previous.line === '[character(name="char_empty")]' && previous.repair === item.repair &&
        stage && previous.stage === stage && stage.plane === 'cast' && stage.at === 1 && stage.duration === 1.5,
      'Incorrect attached timing');
      return 'attachedTiming';
    }
    if (!['[]','[duration]','[fadetime=1.5]'].includes(command)) missing(cmd);
    return 'orphan';
  }
  if (group === 'audio' && cmd === 'soundvolume' && !cue && f.volume == null) return 'unspecifiedVolume';
  if (group === 'audio' || group === 'motion') {
    if (!cue || cue.kind !== target) return missing(cmd);
    if (isStoryAudio(cue)) {
      if ((cmd === 'playmusic' || cmd === 'playsound') && !cue.key) missing(cmd + '.key');
      const fade = f.crossfade ?? f.fadetime ?? f.duration ?? f.time;
      if (f.volume && cue.volume !== +f.volume) missing(cmd + '.volume');
      if (fade && cue.fade !== +fade) missing(cmd + '.fade');
      if (f.crosstime && cue.crossTime !== +f.crosstime) missing(cmd + '.crosstime');
      if (f.channel && cue.channel !== f.channel) missing(cmd + '.channel');
      if (f.loop === 'true' && !cue.loop) missing(cmd + '.loop');
    }
    if (f.delay && cue.delay !== +f.delay) missing(cmd + '.delay');
    if ((cue.kind === 'ambient' || cue.kind === 'impact') && f.name && !cue.motif) missing(cmd + '.name');
    if (cue.kind === 'actor' && !cue.action) missing(cmd + '.type');
    return 'cue';
  }
  if (group === 'panel') {
    if (cue?.kind !== 'panel' || cue.group !== target) return missing(cmd);
    if (f.name && cue.clear && f.clear !== 'true') missing(cmd + '.name');
    if (f.style === 'animekv' && (!cue.animeKv || cue.animeKv !== f.name)) missing('avgdisplay.animekv');
    if (f.entryfrom && cue.entryFrom !== +f.entryfrom || f.entryto && cue.entryTo !== +f.entryto) missing(cmd + '.entry');
    if (cue.group === 'trigger') {
      const trigger = cmd === 'startbattle' ? 'battle' : cmd === 'gotopage' ? 'home' : cmd;
      const expected = f.stageid ?? f.waitforsignal ?? f.dest ?? /^video\/(?:\w+\/)?(\w+)\.mp4$/.exec(f.res)?.[1];
      if (cue.trigger !== trigger || !cue.target || cue.target !== expected) missing(cmd + '.target');
    }
    if (cue.group === 'warp' && cue.motif !== 'chiyu01') missing('warp.name');
    if (cmd === 'avgdisplay' && (f.slot && cue.plane !== f.slot || f.layer && cue.layer !== +f.layer)) missing('avgdisplay.layer');
    if (cmd === 'cgitem' && f.ease && cue.ease !== f.ease) missing('cgitem.ease');
    if (cmd === 'timerclear' && f.afrom && (cue.opacityFrom !== +f.afrom || cue.opacity !== +f.ato ||
      cue.duration !== +f.duration || !cue.clear)) missing('timerclear.opacity');
    return 'cue';
  }
  if (group === 'scene') {
    // A background set or cleared underneath an image has no visible
    // transition. The still importer preserves it for the next image clear.
    if (cmd === 'background' && imageActive && !stage && !(+f.fadetime || +f.duration || +f.time)) return 'underlay';
    if (cmd === 'charslot') {
      if (f.action && cue?.kind !== 'actor') missing('charslot.action');
      if (!cue && !stage && 'focus' in f) return 'focusState';
      if (cue?.kind === 'actor') return 'cue';
    }
    if (!stage) return missing(cmd);
    if (f.fadetime && stage.duration == null && !f.duration) missing(cmd + '.fadetime');
    return 'stage';
  }
  if (cmd === 'delay') {
    if (f.time == null || +f.time < 0) return 'unspecifiedWait';
    if (!Number.isFinite(+f.time) || !/^\[delay\(\s*time\s*=\s*"?[\d.]+/i.test(command)) missing('delay.time');
    return 'delay';
  }
  if (cmd === 'dialog') {
    if (!Object.keys(f).length) return 'metadata';
    const shared = item.overlap;
    if (shared && (shared.basis !== 'full' || shared.field !== 'fadetime' || shared.seconds !== +f.fadetime ||
      !(shared.wait >= shared.seconds && shared.seconds > 0) || f.block !== 'true')) missing('dialog.overlap');
    if (cue?.kind !== 'dialog' || cue.duration !== +(f.fadetime ?? f.time) ||
      !!cue.block !== (f.block === 'true' && !shared)) missing('dialog.timing');
    return 'cue';
  }
  if (cmd === 'name') {
    const speaker = storyDialogue(command);
    if (!speaker) return missing('speaker syntax');
    if (!speaker.text) return 'emptySpeaker';
    if (speaker.recovered) return 'restoredDialogue';
  }
  if (cmd === 'multiline' && /^\[multiline\]$/i.test(command)) return 'emptySpeaker';
  if (group === 'text' || group === 'branch' || group === 'metadata') return group;
  return missing(cmd);
}

type Detail = { count:number; sections:Set<string>; examples:string[]; fields:Counts; dispositions:Counts };
function record(map:Map<string,Detail>, name:string, section:string, row:number) {
  const item:Detail = map.get(name) ?? { count:0, sections:new Set(), examples:[], fields:{}, dispositions:{} };
  item.count++;
  item.sections.add(section);
  if (item.examples.length < 24) item.examples.push(section + ':' + row);
  map.set(name, item);
  return item;
}
function summarize(map:Map<string,Detail>) {
  return Object.fromEntries([...map].sort(([a],[b]) => a.localeCompare(b)).map(([key,v]) =>
    [key, { ...v, sections:v.sections.size }]));
}

export function verifyPackage(section:string, expected:StoryLine[], actual:StoryLine[], pinned:StoryLine[]) {
  // People attribution runs after import. Only the canonical person ID
  // is outside this audit. Preserve all numbered transcript addresses.
  const project = (lines:StoryLine[]) => JSON.parse(JSON.stringify(lines.map(({ person:_person, ...line }) => line)));
  assert.deepEqual(project(actual), project(expected), 'Supplement or parser drift in ' + section);
  const additions = dialogueGaps[section]?.count ?? 0;
  assert.equal(actual.length, pinned.length + additions, 'Changed transcript length in ' + section);
  const ids = new Set<number>();
  for (const [i,line] of actual.entries()) {
    const id = line.rowId ?? i;
    assert(Number.isInteger(id) && id >= 0 && id < actual.length && !ids.has(id), 'Invalid public row ID in ' + section);
    ids.add(id);
    if (id >= pinned.length) continue;
    const old = pinned[id];
    if (line.text !== old.text || line.speaker !== old.speaker || line.kind !== old.kind ||
      JSON.stringify([line.decision,line.branch,line.join]) !== JSON.stringify([old.decision,old.branch,old.join])) {
      throw Error('Shifted transcript, branch or bookmark at ' + section + ':' + i);
    }
  }
}

function audioInventory(file?:string) {
  if (!file) return;
  const bytes = fs.readFileSync(file);
  // Same immutable index as the reader. Only inspect the catalogue.
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '1e92217ab2ca2a9cc492c4a1fb78e9ee155e907b56b94cd80f3bf1c7f1705f1a', 'Unknown audio index');
  const bank:Record<'bgm'|'sfx',Record<string,{ duration:number }>> = JSON.parse(bytes.toString());
  return { bgm:new Map(Object.entries(bank.bgm)), sfx:new Map(Object.entries(bank.sfx)) };
}

// A changed disposition, even for an already-known spelling, is a review
// requirement. Keep full locations for omissions affecting transcript or
// timing, instead of treating every occurrence of that command as ignored.
const exceptions:Record<string,string[]> = {
  orphan:['story_cement_set_1/0:377','main_14/42:290','story_breeze_set_1/0:47'],
  unspecifiedVolume:['act38side/16:91','act40side/2:167'],
  unspecifiedWait:['act13side/3:946','act15side/17:939','act16d5/8:378','act17side/23:306',
    'act18d0/0:482','act18side/11:14','act22side/13:119','act38side/16:138','act8mini/1:9',
    'main_10/6:221','main_14/22:317','main_5/2:46'],
};
export function verifyOmission(reason:string, location:string) {
  if (!Object.hasOwn(exceptions, reason) || !exceptions[reason].includes(location)) {
    throw Error('New ignored command ' + reason + ' at ' + location);
  }
}

// The direct archive children are separate from nested UI guides and
// in-battle scripts. Compare against source order before opening any paths.
export function verifySandboxSections(sections:{ index:number; path:string }[],
  table:Record<string,{ id:string; disabled:boolean; trigger?:{ type:string } }>) {
  const expected = Object.entries(table)
    .filter(([id]) => /^obt\/sandboxperm\/sandbox_2\/[^/]+$/i.test(id))
    .map(([id, entry], index) => {
      assert(entry.id === id && entry.disabled === false && entry.trigger?.type === 'CUSTOM_OPERATION',
        'Unreviewed sandbox entry ' + id);
      return { index, path:id.toLowerCase() };
    });
  assert.equal(expected.length, 7, 'Review changed sandbox source inventory');
  assert.deepEqual(sections.map(({ index, path }) => ({ index, path })), expected,
    'Missing, extra or reordered sandbox section');
}

function audit(en:string, importer:string, root:string, audioFile?:string, sandbox?:(Replay & { path:string })[]) {
  if (!root) throw Error('Expected EN checkout, imports directory, reader directory and optional audio index');
  const source = path.join(en, 'en/gamedata/story');
  const revision = execFileSync('git', ['-C', en, 'rev-parse', 'HEAD'], { encoding:'utf8' }).trim();
  const { storySource } = require(path.resolve(importer, 'story-source.mjs'));
  const { characterFile, panorama, backdrop } = require(path.resolve(importer, 'story-illustrations.mjs'));
  const { storyCues } = require(path.resolve(importer, 'story-cues.mjs'));
  const { parseNativeStory }:typeof import('../../lib/story/nativeStory') = require('../../lib/story/nativeStory');
  const { applyStoryEffects, alignedPinnedStory }:typeof import('../../lib/story/storyEffects') = require('../../lib/story/storyEffects');
  const { default:manifest }:typeof import('../../lib/story/storyEffectPackage') = require('../../lib/story/storyEffectPackage');
  const { storyPictures, storyEnding, impact, atmosphere }:typeof import('../../lib/story/storyPicture') = require('../../lib/story/storyPicture');
  const { storyFilmCue, storyFilmOpening }:typeof import('../../lib/story/storyFilms') = require('../../lib/story/storyFilms');
  const { storyMotion }:typeof import('../../lib/story/storyMotion') = require('../../lib/story/storyMotion');
  const { sampleStoryKeyArt }:typeof import('../../lib/story/storyKeyArt') = require('../../lib/story/storyKeyArt');
  const { storyChoicePath, inferStoryAnswers }:typeof import('../../lib/story/storyChoices') = require('../../lib/story/storyChoices');
  const art = read(path.join(importer, 'story-art-index.json'));
  const pictures = new Set(art.backgrounds);
  const variables = read(path.join(source, 'story_variables.json'));
  const sounds = new Map<string,string>();
  for (const [alias, file] of Object.entries(variables)) if (typeof file === 'string' && /^sound_beta_2\//i.test(file)) {
    sounds.set(alias.toLowerCase(), file.split('/').at(-1)!.toLowerCase());
  }
  const readCue = storyCues(variables);
  const bank = audioInventory(audioFile);
  assert.equal(manifest.revision, revision);
  assert.equal(manifest.artRevision, art.revision);
  const commands = new Map<string,Detail>(), notes = new Map<string,Detail>();
  const dispositions = createHash('sha256');
  const scripts = createHash('sha256');
  const occurrences:Occurrence[] = [];
  const clocks:ReturnType<typeof sectionClocks>[] = [];
  const totals:Counts = {}, outcomes:Counts = {}, endings:Counts = {}, branches:Counts = {};
  const derived:Counts = {}, aliases:Counts = {}, media:Counts = {}, projections:Counts = {};
  const audioIds = new Set<string>(), cutinFiles = new Set<string>(), chapters = new Set<string>();
  const originalAudio = new Set<string>(), changedAudio = new Set<string>();
  const audioCorrections:Counts = {}, timing:Counts = {};
  const audioFlags:Record<string,unknown>[] = [];
  const discardedKeys:Record<string,unknown>[] = [];
  const repairs:Record<string,unknown>[] = [];
  const defaults:NonNullable<ReturnType<typeof timingDefault>>[] = [];
  const volumeSteps:Counts = {};
  const queuedLevels:Record<string,unknown>[] = [];
  const longest:{ section:string; index:number; explicit:number; showAt:number }[] = [];
  const locations:Record<string,unknown>[] = [];
  let sections = 0, rows = 0, pinnedRows = 0, supplemented = 0, directives = 0;
  let opening:Record<string,unknown> | undefined;
  const episodes:{ section:string; path:string; rows:number; directives:number }[] = [];
  for (const file of sandbox ? ['sandbox_2.json'] : fs.readdirSync(root).sort()) {
    if (!file.endsWith('.json')) continue;
    const stats:StoryStats = read(path.join(root, file));
    if (sandbox) {
      verifySandboxSections(stats.sections, read(path.join(en, 'en/gamedata/excel/story_table.json')));
      assert.deepEqual(sandbox.map(s => s.path), stats.sections.map(s => s.path), 'Changed imported sandbox paths');
      assert.deepEqual(fs.readdirSync(path.join(root, 'sandbox_2')).filter(f => f.endsWith('.json')).sort(),
        stats.sections.map(s => s.index + '.json'), 'Changed compiled sandbox inventory');
    }
    if (!Array.isArray(stats.sections)) continue;
    if (stats.revision !== revision || stats.artRevision !== art.revision) throw Error('Revision mismatch in ' + file);
    const chapter = file.slice(0,-5);
    chapters.add(chapter);
    for (const [position, part] of stats.sections.entries()) {
      const section = chapter + '/' + part.index;
      const script = fs.readFileSync(path.join(source, part.path + '.txt'), 'utf8').replace(/^\uFEFF/, '');
      scripts.update(section + '\0' + part.path + '\0' + script + '\0');
      const sourceLines = script.split(/\r?\n/);
      const trace:Observation[] = [];
      const replay:Replay = storySource(script, part.path, pictures, undefined, readCue, (item:Observation) => {
        if (!item.line.startsWith('[')) return;
        assert(item.row > (trace.at(-1)?.row ?? 0) && item.line === sourceLines[item.row - 1]?.trim(),
          'Incorrect source location in ' + section + ':' + item.row);
        trace.push(item);
      });
      assert.equal(trace.length, sourceLines.filter(s => s.trim().startsWith('[')).length, 'Skipped raw command in ' + section);
      if (sandbox) {
        const { text, frames, cues } = sandbox[position];
        const replayed = { text:replay.text, frames:replay.frames, cues:replay.cues };
        assert.deepEqual({ text, frames, cues }, JSON.parse(JSON.stringify(replayed)), 'Raw to import drift in ' + section);
      }
      const textRows = replay.text.split('\n');
      const addresses:number[] = [];
      const overlays = new Map<number,StoryTextCue>();
      const expected = parseNativeStory(replay.text, replay.frames, replay.cues, (sourceIndex, nextRow, overlay) => {
        addresses[sourceIndex] = nextRow;
        if (overlay) overlays.set(sourceIndex, overlay);
      });
      let previousStill:string | undefined;
      for (const { inheritPortraits, ...still } of Object.values(replay.frames ?? {})) {
        const signature = JSON.stringify(still);
        if (signature === previousStill) add(derived, 'repeatedStills');
        previousStill = signature;
        if (inheritPortraits) {
          assert(inheritPortraits.length && inheritPortraits.every(s => ['l','m','r'].includes(s)));
          assert.equal(new Set(inheritPortraits).size, inheritPortraits.length);
          add(derived, 'inheritedPortraitFrames');
        }
      }
      addresses[textRows.length] = expected.length;
      const projectedText = new Set(expected.flatMap(row => row.stageText ?? []));
      const pinned:StoryLine[] = read(path.join(root, section + '.json'));
      const base = alignedPinnedStory(chapter, part.index, pinned);
      const lines = applyStoryEffects(chapter, part.index, pinned);
      verifyPackage(section, expected, lines, pinned);
      if (sandbox) episodes.push({ section, path:part.path, rows:lines.length, directives:trace.length });
      sections++;
      rows += lines.length;
      pinnedRows += pinned.length;
      if (lines !== pinned) supplemented++;

      const placements = new Map<StoryCue,Place>();
      const cuts = storyEnding(lines.at(-1)!, lines);
      const frames = storyPictures(cuts ? [...lines, cuts] : lines);
      let playback:ReturnType<typeof storyAudioFrames> | undefined;
      for (const [index, line] of expected.entries()) {
        const projected = lines[index];
        const speech = dialogueTiming(projected);
        const explicit = projected.textAt ?? 0;
        if (explicit) {
          add(timing, 'withExplicitWait');
          if (projected.decision) add(timing, 'explicitChoice');
          if (projected.branch) add(timing, 'hiddenPredicate');
          if (!index) add(timing, 'openings');
          assert(projected.branch || speech && speech.showAt >= explicit, 'Dropped text wait in ' + section);
        }
        if (speech?.showAt) {
          assert(Number.isFinite(speech.showAt) && speech.showAt >= 0);
          add(timing, 'timedText');
          if (projected.decision) add(timing, 'timedChoice');
          if (speech.showAt > explicit) add(timing, 'withHolds');
          if (speech.showAt >= 1.5) add(timing, 'showTextShortcut');
          if (speech.showAt > 10) add(timing, 'overTenSeconds');
          if (speech.showAt > 20) longest.push({ section, index, explicit, showAt:speech.showAt });
        }
        if (line.decision) add(derived,'decisions');
        if (line.branch) add(derived,'predicates');
        if (line.join != null) add(derived,'joins');
        if (line.branch && (line.textAt || line.cues?.length || line.endCues?.length)) {
          // Actions before a predicate belong to the branch that just
          // ran. An outro after the test follows the matching answer.
          const answers = inferStoryAnswers(lines, index - 1);
          const chosen = storyChoicePath(lines, answers);
          const next = chosen.indices.findIndex(n => n > index);
          const carried = next === -1 ? chosen.lines.at(-1)?.endCues : chosen.lines[next].cues;
          if (line.textAt) {
            const timing = next === -1 ? Math.max(...carried?.map(c => c.at ?? 0) ?? []) :
              dialogueTiming(chosen.lines[next])?.showAt;
            assert(timing && timing >= line.textAt, 'Lost branch wait at ' + section + ':' + index);
            add(derived, 'foldedBranchWaits');
          }
          for (const c of projected.cues ?? []) {
            assert(carried?.includes(c), 'Lost predicate action at ' + section + ':' + index);
            add(derived, 'foldedBranchCues');
          }
          if (projected.endCues) {
            const ending = storyChoicePath(lines, inferStoryAnswers(lines, index)).lines.at(-1)?.endCues;
            for (const c of projected.endCues) {
              assert(ending?.includes(c), 'Lost closing branch action at ' + section + ':' + index);
              add(derived, 'foldedBranchCues');
            }
          }
        }
        for (const entry of projected.stageText ?? []) add(outcomes, 'text.' + entry.kind + (entry.kind === 'clear' ? '.' + entry.target : ''));
        for (const key of ['cues','endCues'] as const) {
          const row = section + ':' + (projected.rowId ?? index) + (key === 'endCues' ? '.end' : '');
          const original = base[index][key] ?? [];
          const reviewed = pinnedStoryCues(row, original);
          verifyStoryAudio(row, reviewed, projected[key]);
          for (const cue of original) if (isStoryAudio(cue) && cue.key) originalAudio.add(cue.kind + '/' + cue.key);
          if (original !== reviewed) {
            add(audioCorrections, 'rows');
            add(audioCorrections, 'added', reviewed.length - original.length);
            for (const c of reviewed) if (isStoryAudio(c) && !original.includes(c)) {
              add(audioCorrections, 'reviewed');
              if (c.key) changedAudio.add(c.kind + '/' + c.key);
            }
          }
          const lane = key === 'endCues' ? 'outro' : line.branch ? 'branch' : 'turn';
          const turn:StoryLine = key === 'endCues' ? { kind:'narration', text:'', cues:projected.endCues } : projected;
          for (const [n, cue] of (line[key] ?? []).entries()) {
            const c = turn.cues![n];
            const start = cueTime(turn, c);
            assert(Number.isFinite(start) && start >= 0, 'Invalid time in ' + section + ':' + index);
            assert(!placements.has(cue), 'Cue scheduled more than once in ' + row);
            placements.set(cue, { lane, index, projected:c, start });
            const label = c.kind === 'panel' ? 'panel.' + c.group : c.kind;
            if (lane === 'branch') add(branches, label);
            add(lane === 'outro' ? endings : outcomes, label);
            if (lane === 'outro' && !cuts) add(derived,'withoutVisualOutro.' + label);
            if (isStoryAudio(c)) {
              if (lane === 'outro') add(derived,'outroAudio');
              if (lane === 'turn' && (c.kind === 'soundVolume' || c.kind === 'musicVolume')) {
                playback ??= storyAudioFrames(lines);
                const timeline = playback[index].timeline;
                let at = start;
                const prior = turn.cues!.slice(0,n).findLast(isStoryAudio);
                if (prior?.kind === 'sound' && c.channel && prior.channel === c.channel && prior.delay &&
                    cueTime(turn, prior) > start) {
                  at = cueTime(turn, prior);
                  queuedLevels.push({ section, index, channel:c.channel, start, applied:at });
                }
                const step = timeline.find(s => s.at === at);
                assert(step, 'Missing volume step in ' + row);
                const channel = c.channel ? 'fx:' + c.channel : 'music';
                const track = step.tracks.get(channel);
                const shot = step.shots.find(s => s.channel === channel);
                if (c.channel) assert(step.shotLevels?.has(channel), 'Named shot level unavailable in ' + row);
                if (at > start) {
                  const clip = track ?? shot;
                  assert(clip && clip.volume === clipLevel(c.volume) && clip.fade === c.fade &&
                    clip.startVolume === clipLevel(prior?.volume), 'Lost delayed volume envelope in ' + row);
                }
                // This is the unbranched turn model. A named change can
                // still find a live sample even after its initiating beat.
                const target = track ? track.volume === clipLevel(c.volume) ? 'track' : 'superseded' :
                  step.stops.has(channel) ? 'stopped' : shot ? 'shot' : c.channel ? 'liveChannelOnly' : 'noScore';
                add(volumeSteps, target);
                const active = track ?? shot;
                if (active && active.started === index && active.delay === at && active.startVolume != null &&
                    active.startVolume > 0 && active.startVolume !== active.volume) add(derived, 'nonzeroEntry.' + c.kind);
              }
              const side = c.kind === 'music' ? 'bgm' : 'sfx';
              for (const id of [c.key,c.intro]) if (id) {
                if (bank && !bank[side].has(id)) throw Error('Missing audio index entry ' + side + '/' + id);
                audioIds.add(side + '/' + id);
              }
            }
            if (c.kind === 'dialog') {
              assert(dialogueTiming(turn), 'Inactive dialogue timing in ' + section);
              if (c.block) add(derived,'blockingDialog');
            }
            if (c.kind === 'panel' && c.sprite?.startsWith('cutin/')) cutinFiles.add(c.sprite);
            if (c.kind === 'panel' && (c.animeKv || c.trigger || c.group === 'warp')) {
              let approved:boolean | undefined;
              if (c.animeKv) {
                approved = !!storyMotion?.illustration(c.animeKv);
                const end = sampleStoryKeyArt({ ...c, start }, start + (c.duration ?? 0));
                assert(Number.isFinite(end.seconds), 'Missing key art duration in ' + section);
                add(media,'illustrations');
                add(media, c.entryFrom == null ? 'geometryChanges' : 'entryRanges');
              } else if (c.trigger === 'video') {
                const film = storyFilmCue(turn);
                assert(film && film.film === c.target, 'Unmapped film in ' + section);
                approved = !!storyMotion?.film(film.film);
                add(media,'inlineVideos');
              } else add(media, c.trigger ?? 'warp');
              locations.push({ section, index, lane, start, approved, action:c.animeKv ?? c.trigger ?? c.group,
                target:c.target ?? c.motif, duration:c.duration, from:c.entryFrom, to:c.entryTo });
            }
          }
        }
      }
      for (const frame of frames) {
        if (frame.frame.focusPair) add(derived, 'pairedFocusRows');
        if (frame.castFocus.some(c => c.focus.focusPair)) add(derived, 'pairedFocusTurns');
        if (frame.fleeting.some(c => c.timerExit)) add(derived, 'timerFades');
        for (const panel of frame.panels) if (panel.plane) add(derived, 'planeRows.' + panel.plane);
        if (frame.frame.mask) add(derived, 'maskedRows');
        if (frame.frame.panorama) add(derived, 'panoramaRows');
        add(derived, 'tableaux', frame.tableaux.length);
        add(derived, 'maskedTableaux', frame.tableaux.filter(t => t.cue.mask).length);
        add(derived, 'hits', frame.hits.length);
        for (const panel of [...frame.panels,...frame.fleeting]) add(derived, 'panelRows.' + panel.group);
      }
      if (cuts) add(derived, 'visualOutros');
      const motions:ReturnType<typeof checkOverlap>[] = [];
      const firstIssue = occurrences.length;
      let imageActive = false;
      for (const [ordinal, item] of trace.entries()) {
        const { row, line, command, cue, stage, tableau, castFocus } = item;
        const location = section + ':' + row;
        try {
          const parsed = readDirective(command);
          const { cmd, group, fields:f } = parsed;
          // Old spelling aliases were never part of the 267. A new reviewed
          // repair must still be found by the literal, pre-repair command.
          const original = item.repair ? readDirective(line) : line === command ? parsed : undefined;
          const before = original && originalIssues(original);
          const second = before && needsReview(location, before);
          const zeroWait = item.repair === 'bareDelay' || item.repair === 'negativeDelay';
          const currentImage = item.repair === 'mountainPan';
          const finalFocus = item.repair === 'centerFocus';
          const reasons:string[] = [];
          const previous = trace[ordinal - 1];
          const projection = checkProjection(parsed, item, imageActive, previous, location);
          if (cmd === 'image' || cmd === 'imagetween' && f.image) imageActive = !!f.image;
          if (cmd === 'background' && stage) imageActive = false;
          add(projections, projection);
          const detail = record(commands, cmd, section, row);
          for (const field of [...Object.keys(f), ...parsed.repeated]) add(detail.fields, field);
          let disposition:Disposition = 'mapped';
          function note(reason:string, state:Disposition) {
            record(notes, reason, section, row);
            reasons.push(reason);
            dispositions.update(location + ' ' + state + ' ' + reason + '\n');
            if (state === 'unsupported' || state === 'partial' && disposition !== 'unsupported' || disposition === 'mapped') disposition = state;
          }
          if (line !== command) {
            const name = /^\[(\w+)\b/.exec(line)?.[1].toLowerCase() ?? 'doubleBracket';
            add(aliases, name === cmd ? cmd + '.fields' : name + ' → ' + cmd);
            if (!currentImage && !finalFocus) disposition = 'inferred';
          }
          if (item.repair) {
            if (projection !== 'attachedTiming' && !item.ignored) assert.notEqual(line, command, 'Repair did not change the command');
            if (item.ignored || zeroWait) {
              assert(second, 'Unreviewed ignored command');
              disposition = 'ignored';
            }
            note('repair.' + item.repair, item.ignored || zeroWait ? 'ignored' : currentImage || finalFocus ? 'mapped' : 'inferred');
          }
          if (projection === 'metadata' || projection === 'emptySpeaker') disposition = 'metadata';
          if (projection === 'emptySpeaker') note('emptySpeaker', 'metadata');
          if (Object.hasOwn(exceptions, projection)) {
            verifyOmission(projection, location);
            note(projection, 'unsupported');
          }
          if (['text','branch','delay','restoredDialogue'].includes(projection)) {
            assert.equal(textRows[item.textIndex], command, 'Directive missing from text parser input');
            const index = addresses[item.textIndex];
            const next = addresses[item.textIndex + 1];
            if (index == null || next == null) missing(cmd + '.address');
            const overlay = overlays.get(item.textIndex);
            if (projection === 'restoredDialogue') {
              const recovered = expected[index];
              assert(next === index + 1 && (recovered.rowId ?? index) >= pinned.length &&
                recovered.kind === 'dialogue' && recovered.speaker === storyDialogue(command)?.speaker,
                'Recovered dialogue moved a legacy bookmark');
              note('restoredDialogue', 'inferred');
            }
            if (projection === 'text') {
              if (overlay && !projectedText.has(overlay)) {
                assert(index === expected.length && overlay.kind === 'clear', cmd + '.overlay');
                assert(expected.at(-1)?.endCues?.some(c => c.kind === 'textEnd' && c.target === overlay.target &&
                  c.id === overlay.id && c.at === overlay.at && c.duration === overlay.duration), 'Missing closing text clear');
                add(derived, 'terminalClear.' + overlay.target);
              } else if (overlay) add(derived, 'overlay.' + cmd);
              else if (index === next) missing(cmd + '.text');
              else if (cmd !== 'name' && cmd !== 'multiline') note('transcriptOnly.' + cmd, 'partial');
            }
            if (projection === 'branch') {
              const target = expected[index];
              if (cmd === 'decision' ? !target?.decision : !(target?.branch || target?.join != null)) missing(cmd + '.branch');
            }
            if (projection === 'delay') {
              const turn = expected[index];
              const actions = turn ? turn.cues : expected.at(-1)?.endCues;
              if (!actions?.some(c => (c.at ?? 0) >= (item.at ?? 0) || c.kind === 'dialog' && (c.textAt ?? 0) >= (item.at ?? 0)) &&
                !turn?.stageText?.some(c => 'at' in c && (c.at ?? 0) >= (item.at ?? 0))) {
                assert(turn && (turn.textAt ?? 0) >= (item.at ?? 0), 'Missing delay before text');
                add(derived, turn.decision ? 'waitBeforeChoice' : turn.branch ? 'waitBeforeBranch' : 'waitBeforeText');
              }
            }
          }
          if (cue && !placements.has(cue)) missing('dropped ' + cmd);
          if (tableau && !placements.has(tableau)) missing('dropped tableau');
          if (castFocus && !placements.has(castFocus)) missing('dropped pair focus boundary');
          if (stage && !placements.has(stage)) {
            // The importer coalesces only untimed cast changes into the
            // next still. Never count them as independently timed actions.
            if (!['character','charslot'].includes(cmd) || stage.duration != null || stage.at || stage.block || stage.delay) {
              missing('dropped timed scene');
            }
            add(derived, 'coalescedCast');
          }
          const place = cue && placements.get(cue) || stage && placements.get(stage) || castFocus && placements.get(castFocus);
          if (item.overlap) {
            assert(line === command && !item.repair && !item.ignored, 'Overlap must use the original command');
            motions.push(checkOverlap(location, parsed, item.overlap, place, lines, sourceLines[row]?.trim() ?? '',
              sourceLines[row + 1]?.trim() ?? '', readDirective));
          }
          const audio = before && place && isStoryAudio(place.projected)
            ? audioEvidence(lines, place) : undefined;
          const running = previous?.repair === 'runningChannel' && previous.row + 1 === row;
          const pairedPan = item.repair && cmd === 'imagetween';
          const index = place?.index ?? addresses[item.textIndex];
          const next = trace[ordinal + 1];
          const wait = item.repair && projection === 'delay' && !zeroWait
            ? waitEvidence(lines, index, item.at, next?.cue && placements.get(next.cue)) : undefined;
          const related = wait ? section + ':' + next.row :
            projection === 'attachedTiming' || running || pairedPan ? section + ':' + previous.row :
            item.repair === 'equipmentPan' && cmd === 'image' ? section + ':' + (row + 1) : undefined;
          if (pairedPan) {
            const placed = previous?.stage && placements.get(previous.stage);
            const image = readDirective(previous.command).fields.image;
            assert(previous?.row === row - 1 && placed && place && placed.index === place.index && placed.start === place.start &&
              placed.projected.kind === 'scene' && placed.projected.plane === 'backdrop' &&
              place.projected.kind === 'pan' && place.projected.duration === +f.duration &&
              (currentImage || image === f.image) && frames[place.index].frame.bg === 'images/' + image + '.png',
              'Mismatched paired image and pan');
            if (item.repair === 'equipmentPan') {
              assert.equal(previous.repair, item.repair);
              assert.equal(placed.projected.duration, 1);
            }
            if (currentImage) {
              const { travel } = frames[place.index].screen;
              assert(location === 'act14side/13:728' && original?.fields.image === 'lungmen' && !f.image &&
                !backdrop('lungmen', pictures, 'images') && image === '24_i07' && travel &&
                travel.start === place.start && travel.duration === 20 &&
                travel.initial.y === -270 && travel.initial.zoom === 1.7 && travel.final.zoom === 1.5 &&
                travel.final.x === 490 && travel.final.y === -400, 'Lost current-image tween');
            }
          }
          if (running) {
            assert(location === 'story_asbest_set_1/0:236' && audio?.target === 'shotLevel' &&
              audio.key === 'd_gen_runsand' && audio.startVolume === 1 && audio.volume === 2 && audio.fade === .2,
              'No running shot for the named envelope');
            note('inferredShotChannel', 'inferred');
          }
          if (item.repair === 'rainEntrance' || item.repair === 'soupEntrance') {
            const rain = item.repair === 'rainEntrance';
            assert(audio?.target === 'trackLevel' && audio.key === (rain ? 'd_avg_rainheavy_loop' : 'd_avg_makesoup') &&
              audio.startVolume === 0 && audio.volume === (rain ? .7 : .5) && audio.fade === 2, 'Lost inferred loop entrance');
          }
          if (item.repair) {
            repairs.push({ location, reason:item.repair, related, line, command, index, lane:place?.lane, wait,
              frame:pairedPan && place ? frames[place.index].frame : undefined,
              start:place?.start, cue:place?.projected, countedInOriginalSet:!!before });
          }
          if (place && projection !== 'attachedTiming') add(derived, 'directives.' + place.lane);
          if (cue?.kind === 'panel' && cue.trigger) {
            if (cue.trigger === 'video') {
              const film = storyFilmCue({ kind:'narration', text:'', cues:[cue] });
              if (!film || !storyMotion?.film(film.film)) note('filmRequiresMedia', 'gated');
            } else note('clientAction.' + cue.trigger, 'substitute');
          }
          if (cue?.kind === 'panel' && cue.group === 'warp') note('warpWithNoAuthoredDuration', 'inferred');
          if (cue?.kind === 'panel' && cue.animeKv && !storyMotion?.illustration(cue.animeKv)) {
            note('keyArtRequiresMedia', 'gated');
          }
          if (cue?.kind === 'dialog') note('dialogClearDirection', 'inferred');
          if (cue?.kind === 'ambient' && cue.motif && !atmosphere(cue.motif)) missing('ambient motif');
          if (cue?.kind === 'impact' && !impact(cue.motif)) missing('impact motif');
          if (cue?.kind === 'actor' && cue.groupJump) note('wholeCastJump', 'inferred');
          if (cmd === 'blocker' && !f.a) note('defaultBlockerAlpha', 'inferred');
          const timing = timingDefault(location, parsed, place, lines);
          if (timing) {
            defaults.push(timing);
            const reason = timing.visual ? (timing.visual.duration ? 'smoothedInversion' : 'instantInversion') :
              timing.expected.basis === 'waitFlag' ? 'nonblockingFade' : 'defaultDuration.' + cmd;
            note(reason, 'inferred');
          }
          if (cmd === 'characteraction' && (f.pwoer || f.name === 'lfte')) note('actorAlias', 'inferred');
          if (cmd === 'imagetween' && f.yt || cmd === 'backgroundtween' && f.else) note('tweenAlias', 'inferred');
          if (!item.ignored) for (const field of parsed.empty) note('blank.' + cmd + '.' + field, 'partial');
          for (const field of parsed.conflict) note('lastValue.' + cmd + '.' + field, second ? 'mapped' : 'partial');

          if (group === 'audio' && cue && isStoryAudio(cue)) {
            // Play commands ignore this field. A blocking StopSound with
            // a finite fade is separate. Neither uses file duration.
            const playBlock = f.block === 'true' && (cmd === 'playsound' || cmd === 'playmusic');
            if (parsed.conflict.includes('key')) {
              assert.equal(cmd, 'playmusic');
              for (const alias of parsed.duplicates.key.slice(0, -1)) {
                const key = variables[alias.slice(1)]?.split('/').at(-1)?.toLowerCase();
                assert(key && key !== cue.key && key !== cue.intro, 'Unexpected duplicate audio key');
                discardedKeys.push({ location, alias, key, indexed:bank?.bgm.has(key) });
              }
            }
            const boosted = cue.volume != null && cue.volume > 1;
            if (boosted) assert(audio, 'Missing playback gain');
            const limited = boosted && audio?.volume !== cue.volume;
            const longFade = (cue.fade ?? 0) > 10;
            const channelVolume = cue.kind === 'musicVolume' && !!cue.channel;
            const explicitStop = cue.kind === 'stopSound' && cue.volume != null;
            const cross = cue.crossTime != null;
            if (playBlock) note('unusedPlayBlock.' + cmd, second ? 'mapped' : 'partial');
            if (limited) note('limitedLevel.' + cmd, 'partial');
            if (audio?.target === 'channelOnly') note('noActiveChannel', 'partial');
            if (longFade) add(derived, 'longFade.' + cmd);
            if (cross) note('crossTime.' + cmd, 'inferred');
            if (channelVolume) note('namedEffectVolume', 'inferred');
            if (explicitStop) note('immediateStopLevel', 'inferred');
            if (longFade || cross || explicitStop || channelVolume) {
              assert(place && place.lane === 'turn', 'Missing playback position');
              playback ??= storyAudioFrames(lines);
              const step = playback[place.index].timeline.find(s => s.at === place.start);
              const key = cue.channel ? 'fx:' + cue.channel : 'music';
              const track = step?.tracks.get(key);
              if (cue.kind === 'stopSound') {
                assert.equal(step?.stops.get(key), cue.fade ?? 0);
                assert.equal(step?.stopLevels?.get(key), cue.volume);
              } else {
                assert(track && track.fade === (cue.fade ?? cue.crossTime), 'Incorrect playback fade');
                assert.equal(track.volume, clipLevel(cue.volume));
                assert.equal(track.crossTime, cue.crossTime);
                if (channelVolume) assert.equal(step?.tracks.get('music')?.volume, .6, 'Score affected by named channel');
              }
            }
            if (playBlock || boosted || longFade || cross || explicitStop || channelVolume) {
              audioFlags.push({ location, index:place?.index, lane:place?.lane, at:place?.start, command:cmd, key:cue.key,
                channel:cue.channel, fade:cue.fade, crossTime:cue.crossTime, volume:cue.volume,
                ...(boosted && { level:audio?.volume }), ...(playBlock && { block:true, readerHold:0,
                  fileSeconds:cue.key && bank?.[cue.kind === 'music' ? 'bgm' : 'sfx'].get(cue.key)?.duration }) });
            }
          }
          if (f.screenadapt === 'cvoerall') note('assumedCover', 'inferred');
          if (cmd === 'cameraeffect' && f.to === 'chaos_normal') note('defaultChaos', 'inferred');
          if (cmd === 'camerashake' && f.focus) {
            // The adjacent character move already selects this actor.
            // Nothing in the source specifies a portrait-only shake.
            assert(location === 'act27side/9:196' && place && frames[place.index].frame.focus === f.focus);
            note('redundantShakeFocus', 'inferred');
          }
          if (cmd === 'charslot' && f.focus?.includes(',')) {
            assert(castFocus?.kind === 'castFocus' && castFocus.pair, 'Lost actor focus pair');
            assert.deepEqual(castFocus.pair, f.focus.split(',').map(s => s.trim()[0]));
            add(derived, 'pairedFocus');
          }
          if (cmd === 'charslot' && f.slot === 'n') {
            // Hoederer remains in the same slot and expression during
            // Ulšulah's reply. No new position is inferred from "n".
            const index = addresses[item.textIndex];
            const name = characterFile(f.name);
            assert(location === 'main_13/24:573' && name && frames[index-1].frame.m === name &&
              frames[index].frame.m === name && !frames[index].frame.focus && !frames[index].frame.focusPair);
            note('unchangedActorNoFocus', 'inferred');
          }
          if (cmd === 'avgdisplay' && f.slot) {
            if (cue?.kind === 'panel' && cue.motif && !atmosphere(cue.motif)) missing('display motif');
            add(derived, 'planeCommands.' + f.slot);
          }
          if (cmd === 'cgitem' && f.ease) add(derived, 'itemEasing.' + f.ease);
          if (cmd === 'timerclear' && f.afrom) add(derived, +f.duration ? 'timerFadeCommands' : 'instantTimerClears');
          if (cmd === 'sticker' && f.hidelog) {
            const sticker = overlays.get(item.textIndex);
            assert(sticker?.kind === 'sticker' && sticker.hideLog === (f.hidelog === 'true'), 'Lost game log metadata');
            add(derived, 'hideLog.' + f.hidelog);
          }
          if (cmd === 'character' || cmd === 'charslot') {
            for (const key of [f.name ?? f.name1, f.name2].filter(Boolean)) {
              if (cmd === 'charslot' && !f.slot && key === 'left' && f.posfrom) continue;
              const sprite = characterFile(key);
              if (!sprite) missing('portrait ' + key);
              add(derived, sprite.startsWith('mirror/') ? 'mirrorPortraits' : 'primaryPortraits');
            }
          }
          if ((f.cggroup || f.imagegroup) && !panorama(command, cmd, pictures)) missing(cmd + '.panorama');
          if (['image','imagetween','background','backgroundtween'].includes(cmd) && f.image &&
            !backdrop(f.image, pictures, cmd.startsWith('image') ? 'images' : 'backgrounds')) {
            if (location !== 'act14side/13:728' || f.image !== 'lungmen') missing('backdrop ' + f.image);
            note('previousImageFallback', 'partial');
          }
          if (projection === 'delay' && (item.at ?? 0) < +f.time - .0005) missing('elapsed wait');
          if (before) {
            const visual = ['image','imagetween','charslot','character'].includes(cmd);
            const occurrence:Occurrence = { location, path:part.path, line, before, after:{
              disposition, reasons, command:command !== line ? command : undefined, projection,
              related, wait,
              index, lane:place?.lane, start:place?.start, cue:place?.projected,
              stage:stage && stage !== place?.projected ? placements.get(stage)?.projected : undefined,
              focus:castFocus && placements.get(castFocus)?.projected, frame:visual ? frames[index]?.frame : undefined,
              overlay:projection === 'text' ? overlays.get(item.textIndex) : undefined, audio,
            } };
            if (second && original) {
              occurrence.review = reviewPlayback(occurrence, original, item.repair, lines, place, sounds, replacement => {
                assert.notEqual(replacement, line, 'Unchanged control script');
                const raw = sourceLines.slice();
                raw[row-1] = replacement;
                const alt:Replay = storySource(raw.join('\n'), part.path, pictures, undefined, readCue);
                assert.deepEqual(parseNativeStory(alt.text, alt.frames, alt.cues), expected,
                  'Control script changed the compiled reader');
              });
            }
            occurrences.push(occurrence);
          }
          add(detail.dispositions, disposition);
          if (disposition !== 'mapped' || ['underlay','focusState'].includes(projection)) {
            dispositions.update(location + ' ' + cmd + ' ' + disposition + ' ' + projection + '\n');
          }
          add(totals, disposition);
          directives++;
        } catch (error) {
          throw Error(location + ' ' + (error instanceof Error ? error.message : String(error)));
        }
      }
      if (motions.length || occurrences.length > firstIssue) {
        clocks.push(sectionClocks(section, lines, motions, occurrences.slice(firstIssue)));
      }
      const film = storyFilmOpening(part, stats.sections[position + 1]);
      if (film) {
        assert.equal(chapter, 'main_14');
        assert.equal(opening, undefined);
        const file = 'obt/main/level_main_14-20_beg';
        const raw = fs.readFileSync(path.join(source, file + '.txt'), 'utf8').replace(/^\uFEFF/, '');
        const events:Observation[] = [];
        const standalone = storySource(raw, file, pictures, undefined, readCue, (item:Observation) => events.push(item));
        assert.equal(standalone, undefined, 'Video-only script unexpectedly produced dialogue');
        const sequence = events.map(item => {
          const parsed = readDirective(item.command);
          checkProjection(parsed, item);
          return parsed.cmd;
        });
        assert.deepEqual(sequence, ['header','skipnode','theater','stopmusic','background','dialog','delay','character','video','dialog','theater']);
        const video = events.find(x => x.cue?.kind === 'panel' && x.cue.trigger === 'video')?.cue;
        assert(video);
        assert.deepEqual(storyFilmCue({ kind:'narration', text:'', cues:[video] }), film);
        opening = { script:file, code:'14-22', after:section, before:chapter + '/' + stats.sections[position + 1].index,
          ...film, approved:!!storyMotion?.film(film.film), sequence,
          scope:'Standalone film and lead-in wait only. Other setup and teardown are outside the readable sections.' };
      }
    }
  }
  if (sandbox) {
    assert(!opening && !supplemented && bank, 'Expected a fresh standalone chapter and the reviewed audio index');
  } else {
    assert(opening?.approved, 'Missing the approved 14-22 opening film');
    assert.equal(locations.filter(location => location.approved === true).length, 20, 'Missing approved reader media');
    assert.equal(supplemented, Object.keys(manifest.episodes).length);
    for (const [reason, locations] of Object.entries(exceptions)) {
      const original = occurrences.filter(row => row.before.reasons.includes(reason)).map(row => row.location);
      assert.deepEqual(original.sort(), locations.slice().sort(), 'Review original ' + reason + ' locations');
    }
  }
  assert.equal(directives, Object.values(totals).reduce((a,b) => a+b, 0));
  for (const id of changedAudio) assert(originalAudio.has(id), 'Audio change introduces an unreviewed key ' + id);
  longest.sort((a,b) => b.showAt - a.showAt);
  return {
    ...(sandbox && { episodes }),
    revision, art:art.revision, package:manifest.package, chapters:chapters.size, sections, rows, pinnedRows, supplemented,
    directives, totals, aliases, projections, media, opening, locations, dispositionDigest:dispositions.digest('hex'),
    scriptDigest:scripts.digest('hex'), reconciliation:reconcile(occurrences), repairs,
    audio:{ indexVerified:!!bank, references:audioIds.size, corrections:audioCorrections, flags:audioFlags,
      volumeSteps, queuedLevels, discardedKeys }, cutinFiles:cutinFiles.size,
    timing, longest, defaults:summarizeDefaults(defaults), legacyTiming:summarizeClocks(clocks),
    outcomes, endings, branches, derived, commands:summarize(commands), notes:summarize(notes),
    scope:'EN directives in readable sections. Locations use one-based source lines and zero-based transcript indices. Branch counts are a subset of turn actions. Mapped means the reader has a representation. Inferred choices need client verification. File lengths do not establish script waits. Media approval only describes the release inventory. This audit cannot verify rendering, asset availability or game playback parity.',
  };
}

// Regression controls for this immutable release. Report what was actually
// observed before stopping on review drift. In particular swapping two
// equally common ignored fields cannot slip through a total-count test.
export function verifyCoverage(report:Pick<ReturnType<typeof audit>,
  'sections'|'rows'|'pinnedRows'|'directives'|'media'|'dispositionDigest'|'scriptDigest'|'reconciliation'|'repairs'|'totals'|'chapters'|'commands'|'defaults'|'legacyTiming'>) {
  const { sections, rows, pinnedRows, directives, media, dispositionDigest } = report;
  assert.deepEqual({ sections, rows, pinnedRows, directives }, { sections:1981, rows:411500, pinnedRows:411478, directives:1020182 });
  assert.deepEqual(media, { illustrations:15, entryRanges:13, geometryChanges:2, inlineVideos:5, warp:7,
    battle:1, tutorial:1, home:1 });
  assert.equal(dispositionDigest, '84c3b66d210aca9453415ef2b972b0969e9ffb91e6db15e237da5355cd87ee57',
    'Review changed command dispositions and examples in the report');
  assert.equal(report.chapters, 471);
  assert.equal(Object.keys(report.commands).length, 61);
  assert.equal(report.scriptDigest, '3510ee3c4ea29e9434e0b26a50ecf93adc8dcf724f01285468b2278a04d744dc',
    'Review changes to the pinned EN scripts or their addresses');
  // 1,300 isolated EN probes at Eltik/myrtle f4a9a572. Each digest covers
  // ordered location, command, source omission, block flag, duration,
  // resulting hold and (for Blocker) opacity. The independent visual
  // check below pins the 23 measured inversion spans on their own clock.
  const { reviewed, matched, holds:waits, smoothed, instant, inversions, referenceDigest, readerDigest } = report.defaults;
  assert.deepEqual([reviewed, matched, waits, smoothed.length, instant.length], [1300,1300,232,16,7]);
  assert.equal(referenceDigest, 'e5a6ec2624a442e440e2fd10992e8ad1e29f4f3045ab345b84e925ab2b8ba01f',
    'Default cases diverged from the reviewed Myrtle probes');
  assert.equal(readerDigest, referenceDigest, 'Unexpected command duration or script hold');
  assert.equal(createHash('sha256').update(JSON.stringify(inversions)).digest('hex'),
    '6ae77a91822f70caf860a1341496b92763e504d4025256810eb8e1d7e5937666',
    'Unexpected inversion timing, interruption or endpoint');
  // Restore each former hold on the actual selected route. The previous
  // fingerprints cover all 267 results and the initial 84 independently.
  const clocks = report.legacyTiming;
  assert.deepEqual(clocks.commands, { character:1646, characteraction:966, dialog:2, charslot:4 });
  assert.deepEqual(clocks.reasons, { full:2514, audio:69, speaking:29, opaque:2, slot:4 });
  assert.deepEqual(clocks.lanes, { turn:2402, outro:1 });
  assert.deepEqual([clocks.actions, clocks.positions, clocks.sections, clocks.removedSeconds,
    clocks.shiftedPositions, clocks.shiftedCues, clocks.shiftedAudio], [2618,2403,646,2286.1,1225,3587,467]);
  assert.equal(clocks.motionDigest, '8a80f11d660cadd320bc037e1cef9665df264ad5d0750cbefee452ad3d2535bf',
    'Review changes in the source waits, target actions or sharing rules');
  assert.equal(clocks.scheduleDigest, '692f4fc3b6fef1a95a52e9d366d7d0f72cc806d66393f06b53bd55cd4829857e',
    'Unexpected time change after sharing a wait');
  assert.equal(clocks.previousDigest, 'a94fb822bfad60860518d01fc00904f64201b4a13e452acb40dc3e30ba0b4930');
  assert.equal(clocks.earlierDigest, 'c47c21bd1ac821de6fdc2b4f7a65e80a7c3c502169bf338e7ff320ca19e0383b');
  // Frozen Myrtle f4a9a572 probes use position, lane and elapsed seconds
  // for 124 contiguous dialogue windows and four independent endings.
  assert.equal(clocks.contexts.length, 128);
  assert.equal(clocks.contexts.filter(c => c.lane === 'outro').length, 4);
  assert.equal(clocks.contexts.filter(c => c.before === c.comparison).length, 118);
  assert.equal(clocks.contexts.filter(c => c.after === c.comparison).length, 127);
  assert.equal(clocks.priorContextDigest, 'c08f33025ddb9b086e412b9e97c0483f60f53fbf694f81577232a055739b2e7a');
  assert.equal(clocks.contextDigest, '7e16cbe503b98cbbe26e83f35cc6e7f804d3ebf524a2b0a8484e251a277db067');
  assert.equal(clocks.comparisonDigest, '6b698fdeb4d52bf9b31be1bac099d82dc95951fe833c2186e6190d08001f0c30',
    'Review changes against the 128 reference windows');
  assert.deepEqual(report.totals, { metadata:64292, mapped:954094, inferred:1780, ignored:13, substitute:3 });
  const review = report.reconciliation;
  assert.equal(review.occurrences.length, 267);
  assert.deepEqual(review.before, { partial:250, unsupported:17 });
  assert.equal(review.sourceDigest, '32cfb34ba6754268c10d1aafad8e5aad0a5ab1bf6a951466b7b9bea686c61957',
    'Original flagged locations, raw directives or reasons changed');
  assert.deepEqual(review.after, { mapped:226, inferred:25, ignored:13, substitute:3 });
  assert.deepEqual(review.secondPass, {
    prior:{ partial:171, unsupported:12 },
    outcomes:{ mapped:161, inferred:6, ignored:13, substitute:3 },
    basis:{ unusedPlayBlock:104, lastValue:35, redundantFocus:1, currentImage:1, inferredDefault:6,
      negativeDelay:3, bareDelay:7, emptyInstruction:1, orphanDuration:1, emptyShake:1, approvedMedia:20, clientAction:3 },
    playback:{ scheduled:167, ignored:13, substitute:3 },
    follows:{ text:15, fade:41, scene:32, shake:8, impact:6, actor:2 },
    positions:128, sections:96, chapters:62,
    sourceDigest:'a321d25a49d27ac1ae5c96320c21e671f832496d8827dd6ca57c522af296c9f2',
    earlierResultDigest:'e08a969579a1896508bac8231cdea172e6df2c516738f5a346a05deab7bff340',
  }, 'Review changes to the 183 cases, their bookmarks or the earlier 84 outcomes');
  assert.deepEqual(review.gains, { shot:60, loop:4, shotLevel:1, trackLevel:1, laterSeekRows:154 });
  const { sharedStarts, ...holds } = review.playCommands;
  assert.deepEqual(holds, { shot:103, loop:1, delayed:53, outro:1, clips:27, turns:58, starts:100 });
  assert.equal(sharedStarts.length, 4);
  assert.equal(review.simultaneous.length, 6);
  assert.equal(review.resultDigest, 'fc754a9fda38c70ad4ca10c8fed343d2454b9f2b54a921cfbda01d8d66ade1d4',
    'Review changed per-line corrections, projected values or playback evidence');
  assert.equal(createHash('sha256').update(JSON.stringify(report.repairs)).digest('hex'),
    '83e0b02acecd571e6e992016a7b8f79111abf6c28d6f9616c608067f7be08fb3',
    'Review normalized directives including adjacent commands outside the original set');
}

// Only report the fresh chapter's own evidence. It has no legacy
// supplements and contributes no rows to the 267-location reconciliation.
export function auditSandbox(en:string, importer:string, fresh:string, audio:string) {
  const data = read(path.join(fresh, 'data/story-reader/sandbox_2.json'));
  assert(Array.isArray(data.sections), 'Missing sandbox import');
  const { revision, art, episodes, chapters, sections, rows, directives, scriptDigest, dispositionDigest,
    totals, commands, notes, projections, audio:inventory, timing, reconciliation } =
    audit(en, importer, path.join(fresh, 'public/story-reader'), audio, data.sections);
  return {
    revision, art, episodes, chapters, sections, rows, directives, scriptDigest, dispositionDigest,
    totals, commands, notes, projections, audio:inventory, timing, flags:reconciliation.occurrences,
    scope:'Relaunch Anchor in the fresh EN reader only. Excludes nested guides and battle dialogue.',
  };
}

export function verifySandboxCoverage(report:Pick<ReturnType<typeof auditSandbox>,
  'chapters'|'sections'|'rows'|'directives'|'scriptDigest'|'dispositionDigest'|'totals'|'projections'|'audio'|'flags'|'commands'>) {
  const { chapters, sections, rows, directives, audio } = report;
  assert.deepEqual({ chapters, sections, rows, directives }, { chapters:1, sections:7, rows:286, directives:854 });
  assert.equal(report.scriptDigest, 'f63eb99caa664a2391cf6ce03be483690b2f7435f90130dd007ba786f283b9bd',
    'Review changed sandbox scripts or addresses');
  assert.equal(report.dispositionDigest, '91d9bd34bdb36e70ad61b27b83ea167d2bc91632c423146fe7106750c907b3ee',
    'Review changed sandbox dispositions');
  assert.deepEqual(report.totals, { metadata:76, mapped:778 });
  assert.equal(Object.keys(report.commands).length, 17);
  assert.deepEqual(report.projections, { metadata:76, cue:128, stage:310, delay:62, text:252, branch:26 });
  assert.deepEqual(report.flags, [], 'New sandbox issue outside the pinned 267');
  assert(audio.indexVerified && audio.references === 16 && !audio.flags.length, 'Changed sandbox audio inventory');
}

if (require.main === module) {
  const [en, importer, root, ...options] = process.argv.slice(2);
  const audio = options[0]?.startsWith('--') ? undefined : options.shift();
  let fresh:string | undefined, evidence:string | undefined;
  while (options.length) {
    const option = options.shift(), value = options.shift();
    if (!value || value.startsWith('--')) throw Error('Missing path after ' + option);
    if (option === '--sandbox-roundtrip' && !fresh && audio) fresh = value;
    else if (option === '--player-evidence' && !evidence) evidence = value;
    else throw Error('Expected EN imports story-reader [audio-index [--sandbox-roundtrip ROOT]] [--player-evidence FILE]');
  }
  const report = audit(en, importer, root, audio);
  const sandbox = fresh && audio ? auditSandbox(en, importer, fresh, audio) : undefined;
  const player = playerEvidence(report.reconciliation, evidence);
  console.log(JSON.stringify({ ...report, sandbox, player }, null, 2));
  verifyCoverage(report);
  if (sandbox) verifySandboxCoverage(sandbox);
}
