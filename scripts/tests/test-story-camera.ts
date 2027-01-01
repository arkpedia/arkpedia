import assert from 'node:assert/strict';
import test from 'node:test';
import { cueDuration, cueTime } from '../../lib/story/storyCueTiming';
import type { StoryLine } from '../../lib/story/nativeStory';
import { camera, cameraCover, endingSeconds, storyEnding, storyPictures } from '../../lib/story/storyPicture';
import { easing, viewEndDelay, viewKeyframes, viewTimeline } from '../../lib/story/storyViewTimeline';

const row = (fields:Partial<StoryLine> = {}):StoryLine => ({ kind:'narration', text:'Example', ...fields });

test('a later move starts from the actual interrupted position and never restores the old destination', () => {
  const track = viewTimeline({ x:0, y:0 }, [
    { start:2, duration:5, easing:'linear', to:{ x:100, y:50 } },
    { start:3, duration:2, easing:'linear', to:{ x:0 } },
  ])!;
  assert.equal(track.start, 2);
  assert.equal(track.duration, 3);
  assert.equal(viewEndDelay(track, 4), -1000);
  assert.equal(viewEndDelay(track, 9), 0);
  assert.equal(viewEndDelay(track), 0);
  assert.deepEqual(track.spans[1].from, { x:20, y:10 });
  assert.deepEqual(track.final, { x:0, y:10 });
  const frames = viewKeyframes(track, p => ({ left:p.x + 'px' }));
  assert.deepEqual(frames.map(f => f.left), ['0px','20px','20px','0px']);
  const curved = viewTimeline({ amount:0 }, [
    { start:0, duration:4, easing:easing({ ease:'inoutsine' }), to:{ amount:1 } },
    { start:2, duration:1, to:{ amount:0 } },
  ])!;
  assert.ok(Math.abs(curved.spans[1].from.amount - .5) < .00001);
  const clipped = viewKeyframes(curved, p => ({ opacity:p.amount }));
  assert.ok(clipped.length > 4);
  assert.ok(clipped.every((f, i) => !i || f.offset! >= clipped[i-1].offset!));
  assert.equal(clipped.at(-1)!.opacity, 0);
});

test('a delayed change holds the previous value until its source time, including instantaneous cuts', () => {
  const timeline = viewTimeline({ amount:0 }, [
    { start:4, duration:1, from:{ amount:1 }, to:{ amount:.6 } },
    { start:6, duration:0, to:{ amount:0 } },
  ])!;
  assert.equal(timeline.start, 0);
  const frames = viewKeyframes(timeline, p => ({ opacity:p.amount }));
  assert.deepEqual(frames.map(f => f.opacity), [0, 0, 1, .6, .6, 0]);
  assert.deepEqual(frames.map(f => f.offset), [0, 4/6, 4/6, 5/6, 1, 1]);
});

test('global cast and local backdrop blur can play together and local blur expires at replacement', () => {
  const [first, held, replaced, returned] = storyPictures([
    row({ frame:{ bg:'backgrounds/park.png' }, cues:[
      { kind:'focus', target:'bg', focusId:'park', amount:1, duration:1 },
      { kind:'focus', target:'char', amount:1, duration:1 },
      { kind:'focus', target:'bg', focusId:'park', amount:.25, at:2, duration:1 },
      { kind:'focus', target:'bg', focusId:'other', amount:0, at:5, duration:1 },
      { kind:'filter', effect:'grayscale', amount:1, duration:1 },
      { kind:'filter', effect:'grayscale', amount:0, at:3, duration:1 },
    ] }), row(), row({ frame:{ bg:'backgrounds/hall.png' } }), row({ frame:{ bg:'backgrounds/park.png' } }),
  ]);
  assert.deepEqual(first.lenses.get('screen')!.spans.map(s => s.to.amount), [1, .25]);
  assert.equal(first.lenses.get('cast')!.spans.length, 1);
  assert.deepEqual(first.tint!.spans.map(s => s.to.grayscale), [1, 0]);
  assert.equal(first.to, 'none');
  assert.deepEqual([held.soft, held.portraitSoft, held.lenses.size], [.25, 1, 0]);
  assert.deepEqual([replaced.soft, returned.soft, returned.portraitSoft], [0, 0, 1]);
});

test('a moving exposure keeps distinct scale axes and rotates twice without transferring to a replacement', () => {
  const [first, held, replaced] = storyPictures([
    row({ frame:{ bg:'images/a.png', rotate:{ angle:0, duration:1 } }, cues:[
      { kind:'pan', zoomFrom:1.6, scaleYFrom:1.4, zoom:1.2, scaleY:1.1, duration:1 },
      { kind:'scene', plane:'rotation', duration:.1, frame:{ bg:'images/a.png', rotate:{ angle:-5, duration:.1 } } },
      { kind:'scene', plane:'rotation', at:.1, duration:1 },
    ] }), row(), row({ frame:{ bg:'images/b.png' } }),
  ]);
  assert.deepEqual(first.screen.spin!.spans.map(s => s.to.angle), [-5, 0]);
  assert.equal(first.screen.spin!.spans[1].from.angle, -5);
  assert.equal(first.pan!.scaleYFrom, 1.4);
  assert.equal(held.screen.travel, first.screen.travel);
  assert.equal(held.pan!.scaleY, 1.1);
  assert.equal(replaced.screen.travel, undefined);
  assert.equal(replaced.screen.spin, undefined);
  assert.equal(camera(0, 0, 1.2, 1.1), 'translate(0%, 0%) scale(1.2, 1.1)');
  assert.equal(cameraCover(0, 0, 1, .5), 2);
  assert.match(camera(-1500, 800, 3.5), /translate\(-78\.125%, -74\.07.*scale\(3\.5\)/);
  assert.match(camera(0, -700, 8), /scale\(8\)/);
  assert.equal(cameraCover(0, 0, .4), 2.5);
  assert.equal(cameraCover(0, -1000, 1), 1 + 2000 / 1080);
});

test('a missing source duration keeps a matching visual and hold fallback while explicit zero stays instant', () => {
  const line = row({ cues:[
    { kind:'filter', block:true, amount:.8, effect:'grayscale' },
    { kind:'pan', block:true, x:100 },
    { kind:'focus', block:true, target:'char', amount:1, duration:0 },
    { kind:'curtain', block:true, duration:0 },
  ] });
  assert.deepEqual(line.cues!.map(cueDuration), [.4, 3, 0, 0]);
  assert.equal(cueTime(line, line.cues![3]), 3.4);
  const [picture] = storyPictures([line]);
  assert.equal(picture.tint!.duration, .4);
  assert.equal(picture.screen.travel!.start, .4);
  assert.equal(picture.screen.travel!.duration, 3);
  assert.equal(line.cues![0].kind === 'filter' && line.cues![0].duration, undefined);
});

test('a timed dialogue clear finishes even after an opaque cut', () => {
  const end = storyEnding(row({ endCues:[
    { kind:'fade', opacity:1, duration:1 },
    { kind:'dialog', duration:2 },
  ] }));
  assert.equal(endingSeconds(end!), 3);
});

test('a masked temporary pose keeps its specific mask when the same slot later has unmasked art', () => {
  const [p] = storyPictures([row({ frame:{}, cues:[
    { kind:'scene', plane:'m', frame:{ m:'one.png' } },
    { kind:'tableau', m:'one.png', mask:{ m:[.1,.4] }, at:0, duration:1 },
    { kind:'scene', plane:'m', frame:{}, at:1 },
  ] })]);
  assert.deepEqual(p.tableaux[0].tracks.m!.frame.mask?.m, [.1, .4]);
});
