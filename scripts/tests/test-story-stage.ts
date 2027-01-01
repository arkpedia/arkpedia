import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parseNativeStory, type StoryLine } from '../../lib/story/nativeStory';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { actorPosition, portraitFrames } from '../../lib/story/storyActorFrames';
import { storyPictures } from '../../lib/story/storyPicture';

const row = (fields:Partial<StoryLine> = {}):StoryLine => ({ kind:'narration', text:'Example', ...fields });
function published(chapter:string, part:number, suffix?:string) {
  const sections = JSON.parse(readFileSync('data/story-reader/' + chapter + '.json', 'utf8')).sections;
  // The reader's stable section numbers include holes for skipped files.
  const { text, frames, cues } = suffix ? sections.find((s:{ path:string }) => s.path.endsWith(suffix)) : sections[part];
  return applyStoryEffects(chapter, part, parseNativeStory(text, frames, cues));
}

test('positions, opacity and independent copies persist through a line and reset on replacement', () => {
  const [pose, still, changed] = storyPictures([
    row({ frame:{ l:'a.png', m:'a.png', copy:['l'] }, cues:[
      { kind:'scene', plane:'l', at:2 },
      { kind:'actor', action:'move', slot:'l', xFrom:250, x:250, opacityFrom:.6, opacity:.6, at:2, copy:true, end:true },
    ] }),
    row(), row({ frame:{ l:'b.png', m:'a.png' } }),
  ]);
  assert.equal(pose.tracks.l!.start, 2);
  assert.equal(pose.tracks.l!.pose.x, 250);
  assert.equal(pose.tracks.m!.pose.x, 0);
  assert.equal(still.opacity.l, .6);
  assert.equal(still.tracks.l!.pose.x, 250);
  assert.equal(still.tracks.l!.actions.length, 0);
  assert.equal(changed.opacity.l, 1);
  assert.equal(changed.tracks.l!.pose.x, 0);
});

test('multiple actions stay on the original timeline with each hold counted once', () => {
  const [turn] = storyPictures([row({ frame:{ m:'actor.png' }, cues:[
    { kind:'scene', plane:'m', delay:.5 },
    { kind:'actor', action:'move', slot:'m', relative:true, x:-60, duration:1, delay:.5, block:true },
    { kind:'actor', action:'move', slot:'m', relative:true, x:-60, duration:1, block:true },
    { kind:'actor', action:'move', slot:'m', opacityFrom:1, opacity:.5, duration:1, at:2 },
    { kind:'actor', action:'move', slot:'m', xFrom:100, x:100, duration:0, at:2 },
  ] })]);
  const track = turn.tracks.m!;
  assert.deepEqual(track.actions.map(a => [a.start, a.x]), [[.5,-60],[1.5,-120],[4.5,undefined],[4.5,100]]);
  const { duration, frames } = portraitFrames(track)!;
  assert.equal(duration, 5);
  assert.ok(frames.every((frame,i) => !i || frame.offset! >= frames[i-1].offset!));
  assert.equal(frames.find(f => f.offset! > .79 && f.offset! < .8)?.translate, actorPosition('m', -120, 0));
  assert.equal(frames.at(-1)?.translate, actorPosition('m', 100, 0));
  assert.equal(frames.at(-1)?.opacity, .5);
});

test('only the next expression of a continuing pose inherits absolute placement and zoom', () => {
  const start = row({ frame:{ bg:'room', m:'avg/avg_123#1$1.png' }, cues:[
    { kind:'actor', action:'move', slot:'m', x:250, y:-50, opacity:.6 },
    { kind:'actor', action:'zoom', slot:'m', zoom:1.2, pivot:[.5,.6] },
  ] });
  const face = { bg:'room', m:'mirror/avg_123#2$1.png' };
  const [, still, changed, moved] = storyPictures([
    start, row({ frame:face }),
    row({ frame:{ bg:'room', m:'avg/avg_123#3$1.png' }, cues:[{ kind:'scene', plane:'m', duration:.3 }] }),
    row({ frame:face, cues:[{ kind:'scene', plane:'m' }, { kind:'actor', action:'move', slot:'m', x:20, y:0 }] }),
  ]);
  for (const turn of [still, changed]) {
    const { pose, actions } = turn.tracks.m!;
    assert.deepEqual([pose.x,pose.y,pose.zoom?.zoom,pose.opacity], [250,-50,1.2,1]);
    assert.deepEqual(actions, []);
  }
  assert.deepEqual([moved.tracks.m!.pose.x,moved.tracks.m!.pose.y], [20,0]);
  for (const frame of [{ ...face, bg:'elsewhere' }, { ...face, m:'avg/avg_123#2$2.png' },
    { ...face, m:'avg/avg_123_summer#2$1.png' }, { ...face, m:'avg/avg_456#2$1.png' }]) {
    assert.deepEqual(storyPictures([start, row({ frame })])[1].tracks.m!.pose, { x:0, y:0, opacity:1 });
  }
  const reset = storyPictures([start, row({ frame:face, cues:[
    { kind:'scene', plane:'cast', frame:{} }, { kind:'scene', plane:'m' },
  ] })])[1];
  assert.deepEqual(reset.tracks.m!.pose, { x:0, y:0, opacity:1 });
  const relative = storyPictures([row({ frame:start.frame, cues:[
    { kind:'actor', action:'move', slot:'m', relative:true, x:150 },
  ] }), row({ frame:face })])[1];
  assert.equal(relative.tracks.m!.pose.x, 0);
  const [, legacy, skin] = storyPictures([
    row({ ...start, frame:{ m:'char_278_orchid_1/char_278_orchid_3.png' } }),
    row({ frame:{ m:'char_278_orchid_1/char_278_orchid_1.png' } }),
    row({ frame:{ m:'char_278_orchid_summer.png' } }),
  ]);
  assert.equal(legacy.tracks.m!.pose.x, 250);
  assert.equal(skin.tracks.m!.pose.x, 0);
  const [, afterMove] = storyPictures([start, row({ frame:face, cues:[
    { kind:'scene', plane:'m', frame:{ m:start.frame!.m } },
    { kind:'actor', action:'move', slot:'m', x:80, y:0, duration:.5 },
    { kind:'scene', plane:'m', at:1 },
  ] })]);
  assert.equal(afterMove.tracks.m!.pose.x, 80);
});

test('a simultaneous jump from centre to a named side lands once and retains its jump arc', () => {
  for (const side of ['l','r'] as const) {
    const sign = side === 'l' ? -1 : 1;
    const [, turn, still] = storyPictures([
      row({ frame:{ m:'a.png' } }),
      row({ frame:{ l:'b.png', r:'b.png', [side]:'a.png' }, cues:[
        { kind:'actor', action:'jump', slot:'m', relative:true, x:350 * sign, power:10, duration:.5 },
        { kind:'scene', plane:'cast' },
      ] }), row(),
    ]);
    const track = turn.tracks[side]!;
    const { frames } = portraitFrames(track)!;
    assert.deepEqual([track.actions[0].xFrom,track.actions[0].x,still.tracks[side]!.pose.x], [-200 * sign,0,0]);
    assert.equal(frames[0].translate, actorPosition(side, -200 * sign, 0));
    assert.equal(frames[1].translate, actorPosition(side, -100 * sign, 0, 0, 10));
    assert.equal(frames.at(-1)?.translate, '0% 0%');
  }
});

test('a new actor using the same generic art resets the slot, an offscreen reply leaves it alone', () => {
  const frame = { r:'avg_npc_134.png', focus:'r' } as const;
  const start = row({ frame, person:'guard-a', cues:[{ kind:'actor', action:'move', slot:'r', x:120, y:-40 }] });
  const [, reply, same, other] = storyPictures([start, row({ person:'voice' }), row({ frame, person:'guard-a' }),
    row({ frame, person:'guard-b', cues:[{ kind:'scene', plane:'cast', at:1 }] })]);
  assert.equal(reply.tracks.r!.pose.x, 120);
  assert.equal(same.tracks.r!.pose.y, -40);
  assert.deepEqual(other.tracks.r!.pose, { x:0, y:0, opacity:1 });
  assert.equal(other.passingCast[0].pose.x, 120);
  assert.equal(other.passingCast[0].end, 1);
  const fresh = storyPictures([start, row({ frame:{ ...frame, entry:{ r:'right' } } })])[1];
  assert.equal(fresh.tracks.r!.enter, 'right');
  assert.equal(fresh.tracks.r!.pose.x, 0);
  const moving = storyPictures([start, row({ frame, person:'guard-b', cues:[
    { kind:'actor', action:'jump', slot:'r', relative:true, x:30, duration:.5 },
    { kind:'scene', plane:'cast', at:1 },
  ] })])[1];
  assert.equal(moving.tracks.r!.pose.x, 150);
});

test('a placeholder presets a later move and an invisible re-entry restores the actor', () => {
  const [stage, back] = storyPictures([
    row({ frame:{ m:'a.png' }, cues:[
      { kind:'scene', plane:'cast', frame:{ m:'char_empty/char_empty.png' } },
      { kind:'actor', action:'move', slot:'m', relative:true, y:200, duration:.3, block:true },
      { kind:'actor', action:'move', slot:'m', relative:true, y:-200, duration:.5, at:.5 },
      { kind:'scene', plane:'cast', duration:.7, at:.5 },
    ] }),
    row({ cues:[
      { kind:'actor', action:'move', slot:'m', opacityFrom:1, opacity:0, duration:1, block:true },
      { kind:'scene', plane:'m', at:2 },
      { kind:'actor', action:'move', slot:'m', xFrom:-300, x:0, duration:1, at:2 },
    ] }),
  ]);
  assert.equal(stage.tracks.m!.start, .8);
  assert.equal(stage.tracks.m!.actions[1].yFrom, 200);
  assert.equal(stage.tracks.m!.pose.y, 0);
  assert.equal(back.passingCast[0].pose.opacity, 0);
  assert.equal(back.tracks.m!.start, 3);
  assert.equal(back.opacity.m, 1);
});

test('sequential scene changes retain intermediate pictures and only their completed state survives', () => {
  const [turn, next] = storyPictures([row({ frame:{ bg:'images/final.png' }, cues:[
    { kind:'scene', plane:'backdrop', frame:{ bg:'images/a.png', crop:{ x:0, y:0, zoom:1.8 } }, duration:1, block:true },
    { kind:'fade', opacity:0, duration:1 },
    { kind:'scene', plane:'backdrop', frame:{ bg:'images/b.png' }, at:2 },
    { kind:'scene', plane:'backdrop', duration:1, at:4 },
  ] }), row()]);
  assert.deepEqual(turn.backdrops.map(s => [s.start, s.end, s.frame.bg]), [[0,4,'images/a.png'],[4,7,'images/b.png']]);
  assert.equal(turn.backdrops[0].pan?.zoom, 1.8);
  assert.equal(turn.screen.start, 6);
  assert.equal(next.screen.frame.bg, 'images/final.png');
  assert.deepEqual(next.backdrops, []);
  assert.equal(next.screen.start, 0);
});

test('EN cutaways, tracked scenes, masks and exits remain in their original dialogue rows', {
  skip:!existsSync('data/story-reader/act10d5.json'),
}, () => {
  const photo = storyPictures(published('act10d5',1))[57];
  assert.deepEqual([...photo.backdrops, photo.screen].filter(s => s.frame.bg).map(s => [s.start,s.frame.bg]),
    [[2,'backgrounds/bg_cher_0.png'],[6,'backgrounds/bg_cher_5.png'],[10,'backgrounds/bg_school.png'],[14,'backgrounds/bg_schoolyard.png']]);
  const montage = storyPictures(published('act12side',0))[18];
  const detail = montage.backdrops.find(b => b.frame.bg === 'images/20_i01.png')!;
  assert.deepEqual([detail.start,detail.end,detail.pan?.zoom], [4.87,5.87,1.8]);
  const dissolve = storyPictures(published('act14side',13))[302];
  assert.equal(dissolve.backdrops.at(-1)?.frame.bg, 'images/24_i07.png');
  assert.equal(dissolve.screen.frame.bg, 'images/24_i08.png');
  assert.deepEqual([dissolve.screen.start,dissolve.screen.entrance], [3,1]);
  const exit = storyPictures(published('main_9',17,'/level_main_09-17_beg'))[73];
  const right = exit.passingCast.find(t => t.slot === 'r')!;
  assert.deepEqual([right.exit,right.end,exit.tracks.m!.start], ['right',1,1.5]);
  const material = storyPictures(published('main_16',20,'/level_main_16-17_beg'))[18];
  assert.equal(material.frame.material?.m, 'greenscreen_middle');
  assert.deepEqual(material.frame.mask?.m, [.2,.7]);
});

test('EN multi-actor turn keeps every intermediate action on its original portrait', {
  skip:!existsSync('data/story-reader/act46side.json'),
}, () => {
  const lines = published('act46side',21,'/level_act46side_09_end');
  const turn = storyPictures(lines)[52];
  const tracks = [...turn.passingCast,...Object.values(turn.tracks),...turn.tableaux.flatMap(t => Object.values(t.tracks))];
  const actions = tracks.flatMap(t => t.actions);
  assert.equal(actions.length, lines[52].cues!.filter(c => c.kind === 'actor').length);
  assert.ok(actions.length >= 40);
  const first = tracks.find(t => t.slot === 'r' && t.start === 1)!;
  assert.deepEqual(first.actions.map(c => [c.start,c.x]), [[1,100],[1.35,-50],[2.2,-120],[5.3,-20]]);
  assert.equal(turn.tracks.m!.pose.x, 0);
  assert.equal(turn.tracks.m!.start, 27.7);
});
