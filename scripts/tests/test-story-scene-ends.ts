import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { StoryCue, StoryLine, StoryStats } from '../../lib/story/nativeStory';
import { storyAudioWithOutro } from '../../lib/story/storyAudioOutro';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { storyFilmOpening } from '../../lib/story/storyFilms';
import { dialogueTiming } from '../../lib/story/storyCueTiming';
import { endingSeconds, storyEnding, storyPictures } from '../../lib/story/storyPicture';

const row = (...cues:StoryCue[]):StoryLine => ({ kind:'dialogue', text:'Line', cues });
const channel = { kind:'panel', group:'interlude', id:'3' } as const;
const mask = { ...channel, shape:'square', visible:true, label:'Right Earphone' } as const;
const close = { kind:'fade', color:'#000000', opacity:1, duration:2 } as const;

test('a silent setup, hidden channel, portrait replacement and slot clear never show a stale call', () => {
  const [setup, shown, hidden, restored, portrait, cleared, gone] = storyPictures([
    row(mask, { ...channel, slot:'m', visible:false, duration:.5 }),
    row({ ...channel, visible:true }),
    row({ ...channel, visible:false }),
    row({ ...channel, visible:true }),
    row({ ...channel, slot:'m', sprite:'portrait.png' }),
    row({ ...channel, clear:true, slot:'m' }),
    row({ ...channel, id:'*', clear:true }),
  ]);
  assert.deepEqual([...setup.panels, ...setup.fleeting, ...hidden.panels, ...gone.panels], []);
  for (const { panels } of [shown, restored]) {
    assert.equal(panels[0].label, mask.label);
    assert.equal(panels[0].transmission, true);
    assert.equal(panels[0].sprite, undefined);
  }
  assert.equal(portrait.panels[0].transmission, undefined);
  assert.equal(portrait.panels[0].sprite, 'portrait.png');
  assert.equal(cleared.panels[0].transmission, undefined);
  assert.equal(cleared.panels[0].sprite, undefined);
});

test('only a concurrent transmission identifies a nameless mask, and its dismissal has its own clock', () => {
  const shape = { ...channel, shape:'vertical', visible:true, shapeScaleFrom:0, shapeScale:1, duration:.5 } as const;
  const radio = { kind:'sound', key:'d_gen_transmission' } as const;
  const [none, other, call, held, exit, gone] = storyPictures([
    row(shape), row({ ...radio, at:1 }, shape), row(radio, shape), row(),
    row({ ...channel, clear:true, shapeScaleFrom:1, shapeScale:0, at:.25, duration:.5 }), row(),
  ]);
  for (const picture of [none, other]) assert.equal(picture.panels[0].transmission, undefined);
  assert.equal(call.panels[0].transmission, true);
  assert.equal(call.panels[0].label, undefined);
  assert.equal(held.panels[0], call.panels[0]);
  assert.equal(exit.fleeting[0].shapeExit?.start, .25);
  assert.equal(exit.fleeting[0].shapeExit?.shapeScale, 0);
  assert.equal(exit.fleeting[0].end, .75);
  assert.deepEqual([...exit.panels, ...gone.fleeting, ...gone.panels], []);
});

test('a timed black cut keeps the last pose, backdrop and audio clock but skips repeated cleanup', () => {
  const first:StoryLine = { ...row({ kind:'actor', slot:'m', action:'move', x:80 }),
    frame:{ bg:'images/hall.png', m:'portrait.png' } };
  const last:StoryLine = { ...row(), endCues:[
    { kind:'sound', key:'step', at:.5 },
    { kind:'scene', plane:'cast', frame:{}, at:.5 },
    { ...close, at:.5 }, { kind:'scene', plane:'backdrop', frame:{ bg:'backgrounds/bg_black.png' }, at:.5 },
    { kind:'sound', key:'knock', at:1 }, { ...close, at:1 }, { kind:'stopMusic', fade:3, at:1 },
  ] };
  const lines = [first, last];
  const ending = storyEnding(last, lines)!;
  assert.equal(endingSeconds(ending), 2.5);
  assert.equal(endingSeconds(ending, new Map([['knock', .75]])), 3.75);
  const final = storyPictures([...lines, ending]).at(-1)!;
  assert.equal(final.cover?.start, .5);
  assert.equal(final.cover?.duration, 2);
  assert.equal(final.tracks.m?.pose.x, 80);
  assert.equal(final.screen.frame.bg, first.frame?.bg);
  assert.deepEqual(final.backdrops, []);
  const frames = storyAudioWithOutro(lines);
  assert.equal(frames.length, 3);
  assert.deepEqual(frames[1].shots, []);
  assert.deepEqual(frames[2].shots.map(clip => [clip.key, clip.delay]), [['step', .5], ['knock', 3]]);
});

test('an unchanged opaque field, bare black background or instantaneous cut adds no turn', () => {
  const bg = 'images/hall.png';
  const hidden = { ...row(close), frame:{ bg }, endCues:[close] };
  assert.equal(storyEnding(hidden), undefined);
  assert.equal(storyEnding({ ...row(), frame:{ bg:'backgrounds/bg_black.png' }, endCues:[close] }), undefined);
  assert.equal(storyEnding({ ...row(), frame:{ bg }, endCues:[{ ...close, at:1, duration:0 }] }), undefined);
  assert.ok(storyEnding({ ...hidden, endCues:[{ ...close, color:'#ffffff' }] }));
  assert.ok(storyEnding({ ...row(), frame:{ bg:'backgrounds/bg_black.png', l:'actor.png' }, endCues:[close] }));
});

test('a timed curtain reset only needs an ending when an edge is present', () => {
  const reset:StoryCue = { kind:'curtain', duration:.4 };
  const without = { ...row(), endCues:[reset] };
  assert.equal(storyEnding(without), undefined);
  assert.equal(storyAudioWithOutro([without]).length, 1);
  const prior = row({ kind:'curtain', direction:0, amount:.25, duration:.4 });
  const ending = storyEnding(without, [prior, without])!;
  assert.equal(endingSeconds(ending), .4);
  const final = storyPictures([prior, without, ending]).at(-1)!;
  assert.equal(final.edges[0].amountFrom, .25);
  assert.equal(final.edges[0].amount, 0);
  assert.deepEqual(final.curtains, []);
});

test('curtain exits remain available for playback until their direction is replaced or cleared', () => {
  const edge = { kind:'curtain', direction:0, amount:.3, duration:1 } as const;
  const exit = { ...edge, amount:0, duration:8, at:2 };
  const [, closing, carried, replaced, clear, last] = storyPictures([
    row(edge, { ...edge, direction:4 }),
    row(exit, { ...exit, direction:4 }), row(), row(edge),
    row({ kind:'curtain', duration:0 }), row(),
  ]);
  assert.deepEqual(carried.curtains, []);
  assert.deepEqual(carried.edges, []);
  assert.deepEqual(carried.curtainExits, closing.edges);
  assert.equal(carried.curtainExits[0].start, 2);
  assert.deepEqual(replaced.curtainExits.map(c => c.direction), [4]);
  assert.deepEqual(replaced.curtains.map(c => c.direction), [0]);
  assert.deepEqual([...clear.curtainExits,...last.curtainExits], []);
  const [, blocked] = storyPictures([row({ ...exit, amountFrom:1, block:true }), row()]);
  assert.deepEqual(blocked.curtainExits, []);
});

test('a second opaque close clears the image under black, after its first fade', () => {
  const backdrop = { kind:'scene', plane:'backdrop', frame:{}, at:.6 } as const;
  const last = { ...row(), frame:{ bg:'images/avg_ep00.png' }, endCues:[
    backdrop, { ...close, duration:.4, at:.6 }, { ...backdrop },
    { ...close, duration:1, opacityFrom:0, at:.6 },
  ] };
  const ending = storyEnding(last)!;
  assert.equal(endingSeconds(ending), 2);
  const final = storyPictures([last, ending]).at(-1)!;
  assert.deepEqual(final.backdrops.map(b => [b.frame.bg,b.end]), [['images/avg_ep00.png',1]]);
  assert.equal(final.screen.frame.bg, undefined);
  assert.equal(final.washes[0].start, .6);
  assert.equal(final.washes[0].duration, .4);
  assert.equal(final.cover?.start, 1);
});

test('interrupting a nonblocking wash limits short flashes and a same-beat tint replaces a reveal', () => {
  const white = { ...close, duration:.03, color:'#ffffff' };
  const orange = { ...close, duration:.5, opacity:.4, color:'#ff994d' };
  const [hit] = storyPictures([row(
    white, { ...white, opacity:0, duration:.5, block:false },
    { ...close, duration:0, opacity:0 }, { ...orange, duration:0 },
  )]);
  assert.equal(hit.washes[0].duration, .03);
  assert.equal(hit.washes[0].peak, .32);
  const [, next] = storyPictures([
    row({ ...close, opacity:.6 }), row({ ...close, opacity:0, block:false }, orange),
  ]);
  assert.deepEqual(next.washes, []);
  assert.equal(next.cover?.opacityFrom, .6);
  assert.equal(next.cover?.start, 0);
  assert.equal(next.veil.opacity, .4);
});

test('a long nonblocking veil spans dialogue until another blocker replaces it', () => {
  const start = row({ ...close, opacity:.4, duration:40, block:false });
  assert.equal(dialogueTiming(start), undefined);
  const [first, next, clear] = storyPictures([start, row(), row({ ...close, opacity:0, duration:0 })]);
  assert.equal(first.cover?.duration, 40);
  assert.equal(next.blockerLine, 0);
  assert.equal(next.veil.opacity, .4);
  assert.equal(clear.blockerLine, undefined);
  assert.equal(clear.veil.opacity, 0);
});

test('a late strike and its sound retain the same delay after a covered command is removed', () => {
  const last:StoryLine = { ...row(), frame:{ bg:'images/hall.png' }, endCues:[
    close, { kind:'scene', plane:'cast', frame:{}, duration:1, block:true },
    { kind:'impact', motif:'slash_cross' }, { kind:'sound', key:'hit' },
  ] };
  const final = storyPictures([last, storyEnding(last)!]).at(-1)!;
  assert.equal(final.hits[0].cue.start, 3);
  assert.equal(storyAudioWithOutro([last])[1].shots[0].delay, final.hits[0].cue.start);
});

const root = process.env.STORY_READER_FIXTURE_DIR;
function episode(chapter:string, part:number) {
  const rows = JSON.parse(readFileSync(join(root!, chapter, part + '.json'), 'utf8'));
  return applyStoryEffects(chapter, part, rows);
}

test('pinned Chapter 14 keeps its last CG for six seconds and Near Light opens the inherited veil before closing', { skip:!root }, () => {
  const chapter = episode('main_14', 43);
  const white = storyEnding(chapter.at(-1)!, chapter)!;
  const still = storyPictures([...chapter, white]).at(-1)!;
  assert.equal(endingSeconds(white), 6);
  assert.equal(still.screen.frame.bg, 'images/50_i34.png');
  assert.equal(still.veil.color, '#ffffff');
  assert.equal(still.ambient.length, 1);
  const near = episode('act13side', 3);
  const black = storyEnding(near.at(-1)!, near)!;
  const final = storyPictures([...near, black]).at(-1)!;
  assert.equal(endingSeconds(black), 4);
  assert.equal(final.washes[0].peak, .6);
  assert.equal(final.washes[0].duration, .5);
  assert.equal(final.cover?.start, 2);
  assert.equal(final.cover?.duration, 2);
});

test('the 14-22 opening follows the four-second 14-21 cut and its own two-second wait', { skip:!root }, () => {
  const lines = episode('main_14', 38);
  const { sections }:StoryStats = JSON.parse(readFileSync(join(root!, 'main_14.json'), 'utf8'));
  const index = sections.findIndex(section => section.index === 38);
  const opening = storyFilmOpening(sections[index], sections[index + 1])!;
  const outro = storyEnding(lines.at(-1)!, lines)!;
  assert.equal(endingSeconds(outro), 4);
  assert.equal(endingSeconds(outro) + opening.at, 6);
  assert.equal(sections[index + 1].index, 41);
});
