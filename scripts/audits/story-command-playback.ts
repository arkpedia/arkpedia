/** Semantic checks for the second review. Every alternate run changes just
 * one source line. A new source or behavior needs its own review. */
import assert from 'node:assert/strict';
import type { StoryLine } from '../../lib/story/nativeStory';
import { isStoryAudio } from '../../lib/story/storyAudioCorrections';
import { inferStoryAnswers, storyChoicePath } from '../../lib/story/storyChoices';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import { storyFilmCue } from '../../lib/story/storyFilms';
import { sampleStoryKeyArt, storyFracture, storyKeyArt } from '../../lib/story/storyKeyArt';
import manifest from '../../lib/story/storyEffectPackage';
import { shakeFrames, shakeSpan } from '../../lib/story/storyMotionFrames';
import { storyPictures } from '../../lib/story/storyPicture';
import { storyTextFrame } from '../../lib/story/storyText';
import type { readDirective } from './story-command-coverage';
import type { Occurrence, Place } from './story-command-reconciliation';

type Directive = ReturnType<typeof readDirective>;
type After = Occurrence['after'];
type Sounds = ReadonlyMap<string,string>;

function reachable(lines:StoryLine[], index:number) {
  const path = storyChoicePath(lines, inferStoryAnswers(lines, index));
  const visible = path.indices.indexOf(index);
  assert(visible >= 0, 'Unreachable review position');
  return { path:path.lines, visible, turn:path.lines[visible] };
}

function resolveSound(alias:string, sounds:Sounds) {
  const key = alias?.startsWith('$') ? sounds.get(alias.slice(1)) : undefined;
  assert(key, 'Missing reviewed audio alias ' + alias);
  return key;
}

/** Remove the play from the selected reader timeline. Its own delayed
 * start may be later than a following action. Neither the action nor the
 * words can depend on that start or on the recording's file duration. */
export function playClock(source:Directive, lines:StoryLine[], place:Place, audio:After['audio'], sounds:Sounds) {
  const { fields:f, cmd } = source;
  const { projected:cue, index, lane, start } = place;
  const music = cmd === 'playmusic';
  const loop = music || f.loop === 'true';
  const key = resolveSound(f.key, sounds);
  assert((music || cmd === 'playsound') && f.block === 'true' && cue.kind === (music ? 'music' : 'sound') &&
    !cue.block && cue.key === key && !cue.intro && cue.channel === f.channel &&
    !!cue.loop === loop && (cue.delay ?? 0) === +(f.delay ?? 0) && (cue.volume ?? 1) === +(f.volume ?? 1),
  'Play command differs from its source');
  assert(audio && audio.at === start && audio.key === key && audio.target === (loop ? 'loop' : 'shot') &&
    audio.channel === (music ? 'music' : 'fx:' + (f.channel ?? key)) && audio.volume === (cue.volume ?? 1),
  'Missing or shifted scheduled play');
  const { turn, path, visible } = reachable(lines, index);
  const closing = lane === 'outro';
  if (closing) assert.equal(visible, path.length - 1, 'Closing play before the last turn');
  const cues = closing ? turn.endCues : turn.cues;
  assert(cues && cues.includes(cue), 'Play is absent from the selected turn');
  const row:StoryLine = closing ? { kind:'narration', text:'', cues } : turn;
  const without = { ...row, cues:cues.filter(c => c !== cue) };
  assert.equal(cueTime(row, cue), start, 'Play does not start on the selected clock');
  const following = cues.slice(cues.indexOf(cue) + 1);
  for (const c of following) assert.equal(cueTime(row, c), cueTime(without, c), 'Play holds a later action');
  const action = following.find(c => !isStoryAudio(c));
  const showAt = closing ? undefined : dialogueTiming(row)?.showAt ?? 0;
  if (!closing) assert.deepEqual(dialogueTiming(row), dialogueTiming(without), 'Play holds the text');
  const next = action ? { kind:action.kind, at:cueTime(row, action) } :
    showAt == null ? undefined : { kind:'text', at:showAt };
  assert(next, 'No following visible action or text');
  return { next, showAt, following:following.length };
}

// These exact duplicates were independently compared with both reference
// parsers. Keep the conflicting raw values and inspect the effective field
// in the selected turn. Some older, contextual exceptions differ.
export function finalFields(source:Directive, after:After, lines:StoryLine[], sounds:Sounds) {
  const { cmd, conflict, duplicates } = source;
  const { cue, audio, index, overlay } = after;
  assert(index != null && conflict.length, 'Expected conflicting fields');
  const { turn, visible, path } = reachable(lines, index);
  if (cue) assert(turn.cues?.includes(cue), 'Duplicate did not reach a visible turn');
  const selected:Record<string,string> = {};
  for (const field of conflict) {
    const value = duplicates[field].at(-1)!;
    const name = cmd + '.' + field;
    switch (name) {
      case 'charslot.duration':
      case 'backgroundtween.duration':
      case 'focusout.duration':
        assert(cue && cue.kind === (cmd === 'charslot' ? 'actor' : cmd === 'focusout' ? 'focus' : 'pan') &&
          cue.duration === +value, 'Wrong final duration');
        break;
      case 'camerashake.ystrength':
        assert(cue?.kind === 'shake' && cue.y === +value, 'Wrong final shake strength');
        break;
      case 'subtitle.x':
      case 'subtitle.y': {
        const card = storyTextFrame(path, visible).cards.find(c => c.parts.at(-1)?.index === visible);
        const axis = field === 'x' ? 'x' : 'y';
        assert(overlay?.kind === 'subtitle' && overlay[axis] === +value && card?.kind === 'subtitle' &&
          card[axis] === +value, 'Wrong final subtitle position');
        break;
      }
      case 'playsound.volume':
        assert(cue?.kind === 'sound' && cue.volume === +value && audio?.volume === +value, 'Wrong final gain');
        break;
      case 'playsound.delay':
        assert(cue?.kind === 'sound' && cue.delay === +value && audio?.at === cueTime(turn, cue), 'Wrong final delay');
        break;
      case 'playmusic.key':
        assert(cue?.kind === 'music' && cue.key === resolveSound(value, sounds) && audio?.key === cue.key &&
          !audio.intro && audio.target === 'loop', 'Wrong final score or invented intro');
        break;
      case 'charslot.focus':
        assert(value === 'm' && cue?.kind === 'scene' && cue.plane === 'm' &&
          cue.frame?.m === 'avg_npc_2128_1/avg_npc_2128_1#1$1.png', 'Wrong temporary center portrait');
        break;
      default: throw Error('Unreviewed duplicate ' + name);
    }
    selected[field] = value;
  }
  return selected;
}

// Test the canonical command with only the final assignment. Preserve all
// other source bytes, including quoted names, punctuation and key casing.
export function keepFinalFields(line:string, source:Directive) {
  const remaining = new Map(source.conflict.map(k => [k, source.duplicates[k].length]));
  const result = line.replace(/[(,]\s*(\w+)\s*=\s*(?:"(?:\\.|[^"\\])*"|[^,)\s\]]*)/g, (token, key:string) => {
    const field = key.toLowerCase();
    const count = remaining.get(field);
    if (!count) return token;
    remaining.set(field, count - 1);
    return count === 1 ? token : token.startsWith('(') ? '(' : '';
  }).replace(/^\[(\w+)\(,/, '[$1(');
  assert(result !== line && [...remaining.values()].every(n => !n), 'Duplicate removal failed');
  return result;
}

export function verifyNoOp(location:string, repair:string, source:Directive, after:After, lines:StoryLine[]) {
  const { index, cue, stage, focus, overlay, command, projection } = after;
  assert(index != null && !cue && !stage && !focus && !overlay, 'Ignored command emitted an action');
  const { path, visible, turn } = reachable(lines, index);
  const time = source.fields.time;
  if (source.cmd === 'delay') {
    assert(projection === 'delay' && command === '[delay(time=0)]' &&
      (repair === 'bareDelay' && time == null || repair === 'negativeDelay' && +time < 0), 'Unexpected zero wait');
  } else if (repair === 'emptyShake') {
    assert(location === 'act15d0/15:357' && projection === 'ignored', 'Unexpected empty shake');
    const shakes = storyPictures(path)[visible].shakes;
    const [hit] = shakes;
    assert(shakes.length === 1 && hit.start === 0 && hit.x === 50 && hit.y === 50 && shakeSpan(hit) === .5 &&
      shakeFrames(hit).some(frame => Number.parseFloat(String(frame.translate))), 'Shield impact was masked');
  } else assert(projection === 'ignored' &&
    (source.cmd === 'duration' && repair === 'orphanDuration' || source.cmd === 'invalid' && repair === 'emptyInstruction'),
  'Unreviewed ignored command');
  return { showAt:dialogueTiming(turn)?.showAt ?? 0, contextOnly:true };
}

export function verifyBlank(repair:string, after:After, lines:StoryLine[]) {
  const { index, cue, audio, frame } = after;
  assert(index != null && cue, 'Missing reviewed blank-field cue');
  const { turn } = reachable(lines, index);
  assert(turn.cues && turn.cues.includes(cue), 'Blank-field correction was dropped');
  const start = cueTime(turn, cue);
  switch (repair) {
    case 'instantReveal':
      assert(cue.kind === 'fade' && cue.opacity === 0 && cue.duration === 0, 'Expected explicit instant reveal');
      break;
    case 'closeBeforeStrike':
      assert(cue.kind === 'fade' && cue.opacity === 1 && cue.duration === .3 &&
        turn.cues.some(c => c.kind === 'shake' && cueTime(turn,c) === start + .3), 'Lost pre-strike close');
      break;
    case 'horizontalMove':
      assert(cue.kind === 'actor' && cue.relative && cue.x === 100 && cue.y == null, 'Unexpected vertical motion');
      break;
    case 'immediateHit':
      assert(cue.kind === 'sound' && !cue.delay && audio?.key === 'd_gen_fightgeneral' && audio.at === start &&
        turn.cues.some(c => c.kind === 'shake' && cueTime(turn,c) === start), 'Hit missed the shake');
      break;
    case 'centeredBlade':
      assert(cue.kind === 'impact' && cue.y == null && cue.x === 300 && cue.delay === .5, 'Incorrect blade placement');
      break;
    case 'centeredImage':
      assert(cue.kind === 'scene' && cue.plane === 'backdrop' && frame?.bg === 'images/avg_8_19.png' &&
        (frame.crop?.x ?? 0) === 0, 'Incorrect centered image');
      break;
    default: throw Error('Unreviewed blank-field rule ' + repair);
  }
  return { showAt:dialogueTiming(turn)?.showAt ?? 0 };
}

/** A trigger must reach the player's input. This cannot prove that a
 * particular browser played media or exposed a working action. */
export function panelTarget(lines:StoryLine[], place:Place) {
  const { projected:cue, index, lane, start } = place;
  const { turn, visible, path } = reachable(lines, index);
  const closing = lane === 'outro';
  const row:StoryLine = closing ? { kind:'narration', text:'', cues:turn.endCues } : turn;
  assert(cue.kind === 'panel' && row.cues && row.cues.includes(cue) && cueTime(row, cue) === start &&
    (!closing || visible === path.length - 1), 'Unreachable media or action cue');
  if (cue.trigger === 'video') {
    const film = storyFilmCue(row);
    assert(film && film.at === start && film.film === cue.target, 'Wrong film or start time');
    return { kind:'film', target:film.film };
  }
  if (cue.trigger) {
    const group = row.cues.flatMap(c => c.kind === 'panel' && c.trigger ? [c.target] : []);
    assert(closing && cue.target, 'Expected a closing action');
    assert.deepEqual(group, cue.trigger === 'home' ? ['home'] : ['guide_01','battle_start'], 'Unexpected action group');
    return { kind:'action', target:cue.target };
  }
  const picture = storyPictures(path)[visible];
  const panel = [...picture.panels, ...picture.fleeting].find(p =>
    p.line === visible && p.start === start && p.id === cue.id && p.animeKv === cue.animeKv);
  assert(cue.animeKv && panel && panel.plane === cue.plane, 'Lost illustration panel');
  if (cue.entryFrom == null) {
    assert(panel.xTo === cue.xTo && panel.yTo === cue.yTo && panel.zoom === cue.zoom &&
      panel.moveTime === cue.duration && panel.zoomTime === cue.duration, 'Lost illustration movement');
  } else {
    assert(panel.entryTime != null && panel.entryTime === cue.duration && cue.entryTo != null &&
      panel.entryFrom === cue.entryFrom && panel.entryTo === cue.entryTo &&
      sampleStoryKeyArt(panel, start).entry === cue.entryFrom &&
      Math.abs(sampleStoryKeyArt(panel, start + panel.entryTime).entry - cue.entryTo) < 1e-10,
    'Incorrect illustration interval');
  }
  // The static console before the error is the existing scene image.
  // Geometry-only commands keep the entry interval of their live panel.
  const fracture = storyFracture(manifest.artRevision, panel);
  const still = storyKeyArt(manifest.artRevision, panel) ?? (panel.animeKv === 'act4mainss_01' &&
    panel.entryFrom === .3 && panel.entryTo === .3 ? picture.screen.frame.bg : undefined);
  const fallback = fracture ? 'procedural' : still?.split('/').at(-1);
  assert(fallback && panel.entryFrom != null && panel.entryTo != null, 'No reviewed illustration fallback');
  return { kind:'illustration', target:cue.animeKv, fallback, from:panel.entryFrom, to:panel.entryTo };
}

export function reviewPlayback(row:Occurrence, source:Directive, repair:string | undefined, lines:StoryLine[],
  place:Place | undefined, sounds:Sounds, equivalent:(replacement:string) => void):NonNullable<Occurrence['review']> {
  const { location, before, line, after } = row;
  const { index, disposition } = after;
  assert(index != null && lines[index], 'Lost review position');
  const base = { prior:before.disposition, readerId:lines[index].rowId ?? index };
  const media = before.reasons.some(reason => reason === 'filmRequiresMedia' || reason === 'keyArtRequiresMedia');
  if (media || disposition === 'substitute') {
    assert(place, 'Missing media or action');
    const panel = panelTarget(lines, place);
    assert.equal(disposition === 'substitute', panel.kind === 'action', 'Incorrect delivery scope');
    if (media && disposition === 'mapped') return { ...base, basis:'approvedMedia', playback:'scheduled', panel };
    assert(disposition === 'gated' || disposition === 'substitute', 'Unexpected media disposition');
    return { ...base, basis:panel.kind === 'action' ? 'clientAction' : 'privateMedia', playback:disposition, panel };
  }
  if (disposition === 'ignored' && repair) {
    const details = verifyNoOp(location, repair, source, after, lines);
    equivalent('');
    return { ...base, basis:repair, playback:'ignored', ...details };
  }
  if (disposition === 'inferred' && source.empty.length && repair && after.command) {
    const details = verifyBlank(repair, after, lines);
    equivalent(after.command);
    return { ...base, basis:'inferredDefault', playback:'scheduled', ...details };
  }
  assert.equal(disposition, 'mapped', 'Unresolved review case');
  if (before.reasons.some(reason => reason.startsWith('unknownClipHold.'))) {
    assert(place, 'Missing play');
    const clock = playClock(source, lines, place, after.audio, sounds);
    equivalent(line.replace(/,\s*block\s*=\s*true\s*\)\]$/i, ')]'));
    return { ...base, basis:'unusedPlayBlock', playback:'scheduled', clock };
  }
  if (source.conflict.length) {
    const fields = finalFields(source, after, lines, sounds);
    equivalent(keepFinalFields(line, source));
    if (repair === 'centerFocus') {
      // The next two slots immediately establish center focus too. This
      // directive cannot supply evidence of a separate visible transition.
      assert(location === 'act49side/6:416' && fields.focus === 'm' && after.command?.includes('focus="m"'));
      equivalent(line.replace(',focus="m"', ''));
      return { ...base, basis:'redundantFocus', playback:'scheduled', fields };
    }
    return { ...base, basis:'lastValue', playback:'scheduled', fields };
  }
  if (repair === 'mountainPan' && source.fields.image === 'lungmen') {
    equivalent(line.replace('image="lungmen", ', ''));
    return { ...base, basis:'currentImage', playback:'scheduled' };
  }
  throw Error('Unreviewed source interpretation');
}
