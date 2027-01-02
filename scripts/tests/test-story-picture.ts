import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { storyReleaseUrl } from '../../lib/story/storyRelease';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import { parseNativeStory, sceneImage, type StoryLine } from '../../lib/story/nativeStory';
import { cueDuration, cueTime } from '../../lib/story/storyCueTiming';
import { viewKeyframes } from '../../lib/story/storyViewTimeline';
import { atmosphere, camera, cameraCover, impact, storyEnding, storyPictures } from '../../lib/story/storyPicture';

const line = (fields: Partial<StoryLine> = {}): StoryLine => ({ text:'Text', kind:'narration', ...fields });

test('zoom-out keeps its authored range and a later static crop replaces the pan', () => {
  const [zoom, continued, crop, reset] = storyPictures([
    line({ frame:{ bg:'images/a.png' }, cues:[{ kind:'pan', zoomFrom:.9, zoom:.8, duration:35 }] }),
    line(),
    line({ frame:{ bg:'images/a.png', crop:{ x:-300, y:0, zoom:1.3 } } }),
    line({ frame:{ bg:'backgrounds/bg_white.png' } }),
  ]);
  assert.equal(zoom.pan, continued.pan);
  assert.match(camera(0, 0, zoom.pan!.zoom), /scale\(0\.8\)/);
  assert.equal(cameraCover(0, 0, zoom.pan!.zoom), 1.25);
  assert.equal(crop.pan!.duration, 0);
  assert.equal(crop.pan!.x, -300);
  assert.equal(reset.pan, undefined);
});

test('transient moves and opacity share their original actor while the incoming portrait stays still', () => {
  const [stage] = storyPictures([line({ frame:{ m:'next.png' }, cues:[
    { kind:'actor', action:'move', slot:'m', opacityFrom:1, opacity:0, duration:1, at:1 },
    { kind:'actor', action:'move', slot:'m', xFrom:0, x:100, duration:1.5, at:1 },
    { kind:'tableau', m:'old.png', duration:2, at:1, mask:{ m:[.3,.6] } },
  ] })]);
  assert.equal(stage.actors.m, undefined);
  assert.equal(stage.opacity.m, 1);
  assert.equal(stage.tableaux[0].actors.m!.x, 100);
  assert.equal(stage.tableaux[0].actors.m!.opacity, 0);
  assert.deepEqual(stage.tableaux[0].cue.mask?.m, [.3,.6]);
});

test('ordered washes settle to the requested matte and end cues stay separate from the final line', () => {
  const last = line({ cues:[
    { kind:'fade', duration:2, opacity:1, style:'slider' },
    { kind:'fade', duration:2, opacity:0, style:'slider', inverse:true, at:1 },
    { kind:'fade', duration:2, opacity:1, at:2.5 },
    { kind:'fade', duration:2, opacity:0, at:3.5 },
  ], endCues:[
    { kind:'shake', duration:3 }, { kind:'fade', duration:.5, opacity:.5, color:'#8a1e3a' },
    { kind:'fade', duration:3, opacity:0 }, { kind:'shake', duration:2.5 },
    { kind:'fade', duration:2, opacity:1, color:'#000000' },
  ] });
  const [still, end] = storyPictures([last, storyEnding(last)!]);
  assert.equal(still.washes.length, 2);
  assert.ok(still.washes[0].inverse && still.washes[0].slider);
  assert.ok(still.washes[0].duration <= still.washes[1].start);
  assert.equal(still.veil.opacity, 0);
  assert.equal(end.shakes.length, 2);
  assert.equal(end.washes[0].color, '#8a1e3a');
  assert.equal(end.veil.opacity, 1);
  assert.equal(end.veil.color, '#000000');
});

test('location, date and bilingual spell captions keep the existing spoken turn and bookmark', () => {
  const rows = parseNativeStory([
    '[name="A"]Earlier',
    '[animtext(id="a")]<p=1>Place</> <p=2>Winter</>',
    '[spellsticker(id="b")]<p=1>One</><p=2>Un</>',
    '[name="B"]Dr. {@nickname}, A{@nbs}B\\r\\n{@Nickname}.',
    '[Sticker(text="\\n\\nNext", width=700)]',
  ].join('\n'));
  assert.equal(rows.length, 3);
  assert.equal(rows[1].caption, 'Place\nWinter\nOne\nUn');
  assert.equal(rows[1].text, 'Doctor, A\u00a0B\nDoctor.');
  assert.equal(rows[2].card, 'sticker');
  assert.equal(rows[2].text, 'Next');
  assert.equal(rows[2].caption, undefined);
});

test('audio and motion keep original delays throughout longer interludes', () => {
  const sequence = line({ cues:[{ kind:'sound', at:2, delay:1 }, { kind:'shake', at:3 }, { kind:'impact', at:12, motif:'spark_01' }] });
  const [picture] = storyPictures([sequence]);
  assert.equal(cueTime(sequence, sequence.cues![0]), 3);
  assert.equal(picture.shakes[0].start, 3);
  assert.equal(picture.hits[0].cue.start, 12);
  assert.equal(cueTime(line(), { kind:'sound', delay:.45 }), .45);
});

test('seek snapshots separate persistent effects from transients and reset on their own cues', () => {
  const [first, second, clear] = storyPictures([
    line({ frame:{ bg:'backgrounds/night.png', l:'left.png' }, cues:[
      { kind:'curtain', direction:2, amount:.4 }, { kind:'actor', slot:'l', action:'move', opacity:.7 },
      { kind:'focus', target:'bg', amount:.8 }, { kind:'filter', effect:'chaos', amount:1 },
      { kind:'ambient', layer:1, motif:'rain' }, { kind:'ambient', layer:2, motif:'smoke_01' },
      { kind:'shake', duration:.4 }, { kind:'fade', opacity:1 }, { kind:'fade', opacity:.5 },
      { kind:'pan', x:84, y:-20 }, { kind:'impact', motif:'spark_01' },
    ] }),
    line({ cues:[{ kind:'ambient', layer:1 }] }),
    line({ frame:{ bg:'images/new.png', l:'other.png' }, cues:[
      { kind:'curtain' }, { kind:'ambient' }, { kind:'filter', effect:'chaos', amount:0 },
      { kind:'fade', opacity:0 }, { kind:'focus', target:'bg', amount:0 },
    ] }),
  ]);
  assert.equal(first.hits.length, 1);
  assert.equal(first.shakes.length, 1);
  assert.equal(first.ambient.length, 2);
  assert.equal(second.opacity.l, .7);
  assert.equal(second.soft, .8);
  assert.deepEqual(second.ambient.map(a => a.type), ['smoke']);
  assert.equal(second.curtains[0].amount, .4);
  assert.equal(second.veil.opacity, .5);
  assert.equal(second.to, first.to);
  assert.equal(second.pan, first.pan);
  assert.notEqual(camera(second.pan!.x, second.pan!.y), camera());
  assert.deepEqual([second.hits, second.shakes], [[], []]);
  assert.equal(clear.to, 'none');
  assert.equal(clear.opacity.l, 1);
  assert.equal(clear.veil.opacity, 0);
  assert.equal(clear.pan, undefined);
  assert.equal(clear.soft, 0);
  assert.deepEqual([clear.ambient, clear.curtains], [[], []]);
});

test('spaced color inversions hold the previous image until each exact cut', () => {
  const [picture] = storyPictures([line({ cues:[10.5,17.5,24,31].map((at,i) => ({
    kind:'filter', effect:'colorinverse', at, amount:i % 2 ? 0 : 1,
  })) })]);
  const tint = picture.tint!;
  assert.deepEqual(tint.spans.map(s => s.duration), [0,0,0,0]);
  assert.deepEqual([tint.start,tint.duration,picture.to], [0,31,'none']);
  const frames = viewKeyframes(tint, value => ({ opacity:value.colorinverse }));
  assert.deepEqual(frames.map(f => [Number(f.offset) * tint.duration, f.opacity]), [
    [0,0], [10.5,0], [10.5,1], [17.5,1], [17.5,0], [24,0], [24,1], [31,1], [31,0],
  ]);
});

test('rapid inversion ramps soften flashes without advancing the command clock or affecting other turns', () => {
  const inverse = { kind:'filter', effect:'colorinverse', block:true, amount:1 } as const;
  const clear = { ...inverse, at:.03, amount:0 };
  const hit = { kind:'impact', at:.03 } as const;
  const flash = line({ cues:[inverse, clear, hit] });
  assert.equal(cueDuration(inverse), 0);
  assert.equal(cueTime(flash,hit), .03);
  const [first, next, authored] = storyPictures([flash, line({ cues:[inverse] }), line({ cues:[
    { ...inverse, block:false, at:.14, duration:.125 },
    { ...clear, block:false, at:.2, duration:0 },
    { ...inverse, at:1.2 }, { kind:'filter', effect:'grayscale', at:1.4, amount:1 },
  ] })]);
  assert.deepEqual(first.tint!.spans.map(s => [s.start,s.duration]), [[0,.4],[.03,.4]]);
  const peak = first.tint!.spans[1].from.colorinverse;
  assert.ok(peak > .12 && peak < .13);
  assert.equal(first.to, 'none');
  assert.equal(next.tint!.duration, 0);
  assert.deepEqual(authored.tint!.spans.map(s => s.duration), [.125,0,0,.4]);
  assert.equal(cueTime(line({ cues:[{ ...inverse, duration:.125 }, hit] }),hit), .155);
});

test('brief effects survive a same-turn clear, dense bursts retain every beat and unknown art stays absent', () => {
  const [first, second] = storyPictures([line({ cues:[
    { kind:'ambient', motif:'signalinterference' }, { kind:'ambient' },
    { kind:'filter', effect:'colorinverse', amount:1 }, { kind:'filter', effect:'colorinverse', amount:0 },
    ...Array.from({ length:60 }, (_, i) => ({ kind:'impact' as const, motif:'slash_01_l', at:i / 10 })),
  ] }), line()]);
  assert.equal(first.passing[0].type, 'signal');
  assert.equal(first.ambient.length, 0);
  assert.match(first.from, /invert\(1\)/);
  assert.equal(first.to, 'none');
  assert.equal(first.hits.length, 60);
  assert.equal(first.hits.at(-1)?.cue.start, 5.9);
  assert.deepEqual([second.passing, second.hits], [[], []]);
  assert.equal(atmosphere('unverified_asset'), undefined);
  assert.equal(impact('unverified_asset'), undefined);
});

const source = 'data/story-reader/main_17.json';
test('Breath of the Land retains the archive opening, obscured view, disappearing portrait and first stamp', {
  skip:!existsSync(source),
}, () => {
  const part = JSON.parse(readFileSync(source, 'utf8')).sections[0];
  const lines = parseNativeStory(part.text, part.frames, part.cues);
  const pictures = storyPictures(lines);
  assert.equal(lines[0].card, 'sticker');
  assert.equal(pictures[5].veil.opacity, .5);
  assert.equal(pictures[10].veil.opacity, .5);
  assert.equal(pictures[11].frame.l, 'avg_npc_082.png');
  assert.equal(pictures[12].portraitSoft, 1);
  assert.equal(pictures[14].frame.l, undefined);
  assert.equal(pictures[35].soft, 1);
  assert.equal(pictures[35].curtains.length, 2);
  assert.equal(pictures[39].curtains.length, 0);
  assert.equal(pictures[39].soft, 0);
  assert.equal(lines[47].caption, 'Chernobog Research Institute, Ursus\nSpring 1077');
});


test('silent portraits share the footstep clock without changing the completed frame or audio', () => {
  const walk = line({ frame:{ m:'explorer.png' }, cues:[
    { kind:'tableau', m:'aphrissa.png', at:1, duration:1.5 },
    { kind:'sound', key:'d_gen_soldiersrun', at:4 },
    { kind:'tableau', l:'left.png', r:'right.png', at:4, duration:2.5 },
    { kind:'sound', key:'d_gen_soldiersrun', at:6.5 },
  ] });
  const [turn, next] = storyPictures([walk, line()]);
  const sound = storyAudioFrames([walk])[0];
  assert.deepEqual(sound, storyAudioFrames([{ ...walk, cues:walk.cues!.filter(c => c.kind !== 'tableau') }])[0]);
  const [flash, pair] = turn.tableaux;
  assert.equal(flash.start, 1);
  assert.ok(flash.end < pair.start);
  assert.deepEqual([pair.start, pair.end], sound.timeline.filter(s => s.shots.length).map(s => s.at));
  assert.equal(pair.end, 6.5);
  assert.deepEqual(turn.frame, { m:'explorer.png' });
  assert.deepEqual(next.frame, turn.frame);
  assert.deepEqual(next.tableaux, []);
});

test('only the three verified extra characters use packaged sprite paths', () => {
  const revision = 'a'.repeat(40);
  for (const id of [1271, 1272, 2046]) {
    const file = 'avg_npc_' + id + '_1$1.png';
    assert.equal(sceneImage(revision, file, true), process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1'
      ? '/local-story-sprites-v60/' + file : storyReleaseUrl('story-map/sprites/' + file));
    assert.equal(sceneImage(revision, file), undefined);
    assert.equal(sceneImage(revision, '../' + file, true), undefined);
  }
  assert.match(sceneImage(revision, 'avg_npc_2046_1$2.png', true)!, /^https:\/\/raw\.githubusercontent\.com\//);
});

test('panels keep their own contents through hiding, delayed clears and wildcard removal', () => {
  const panel = { kind:'panel', group:'interlude', id:'2' } as const;
  const item = { kind:'panel', group:'cgitem', id:'one' } as const;
  const [shown, hidden, restored, cleared] = storyPictures([
    line({ cues:[{ ...panel, shape:'vertical', width:240 }, { ...panel, bg:'images/a.png' },
      { ...panel, sprite:'a.png', slot:'m' }, { ...item, item:'items/a.png', layer:3 },
      { ...item, id:'two', item:'items/b.png', layer:1 }] }),
    line({ cues:[{ ...panel, visible:false, at:1 }] }),
    line({ cues:[{ ...panel, visible:true }, { ...panel, clear:true, slot:'m' }] }),
    line({ cues:[{ ...item, id:'*', clear:true }] }),
  ]);
  assert.deepEqual(shown.panels.map(p => p.id), ['two','one','2']);
  assert.equal(hidden.panels.length, 2);
  assert.equal(hidden.fleeting[0].end, 1);
  assert.equal(hidden.fleeting[0].sprite, 'a.png');
  assert.equal(restored.panels.at(-1)?.bg, 'images/a.png');
  assert.equal(restored.panels.at(-1)?.sprite, undefined);
  assert.equal(cleared.panels.length, 1);
  assert.equal(cleared.panels[0].width, 240);
});

test('actor zoom and pivot persist on the same actor only and cannot leak to a replacement', () => {
  const [start, settled, replaced] = storyPictures([
    line({ frame:{ m:'a.png' }, cues:[{ kind:'actor', action:'zoom', slot:'m', zoom:1.5, pivot:[.3,.7] }] }),
    line({ frame:{ m:'a.png', focus:'m' } }),
    line({ frame:{ m:'b.png' } }),
  ]);
  assert.equal(start.zooms.m?.zoomFrom, 1);
  assert.equal(settled.zooms.m?.zoom, 1.5);
  assert.deepEqual(settled.zooms.m?.pivot, [.3,.7]);
  assert.equal(settled.actors.m, undefined);
  assert.equal(replaced.zooms.m, undefined);
});

test('file-specific focus affects only that background or CG layer and resets on replacement', () => {
  const panel = { kind:'panel', group:'cgitem', id:'lamp' } as const;
  const [start, other, returned] = storyPictures([
    line({ frame:{ bg:'images/hall.png' }, cues:[
      { ...panel, item:'items/lamp.png' }, { ...panel, id:'desk', item:'items/desk.png' },
      { kind:'focus', target:'cg', focusId:'hall', amount:.7 },
      { kind:'focus', target:'cgitem', focusId:'desk', amount:.4 },
    ] }),
    line({ frame:{ bg:'images/room.png' }, cues:[{ ...panel, id:'*', clear:true }] }),
    line({ frame:{ bg:'images/hall.png' }, cues:[{ ...panel, id:'desk', item:'items/desk.png' }] }),
  ]);
  assert.equal(start.soft, .7);
  assert.equal(start.itemFocus.get('desk'), .4);
  assert.equal(start.itemFocus.get('lamp'), 0);
  assert.equal(other.soft, 0);
  assert.equal(returned.soft, 0);
  assert.equal(returned.itemFocus.get('desk'), 0);
});

test('only an active timed dismissal starts an ending along with a fade', () => {
  const panel = { kind:'panel', group:'cutin', id:'2' } as const;
  const last = line({ endCues:[{ ...panel, clear:true, duration:.5 }, { kind:'fade', opacity:1, duration:3 }] });
  assert.equal(storyEnding(last), undefined);
  const lines = [line({ cues:[{ ...panel, sprite:'a.png' }] }), last];
  const end = storyEnding(last, lines)!;
  const final = storyPictures([...lines, end]).at(-1)!;
  assert.equal(final.panels.length, 0);
  assert.equal(final.fleeting[0].sprite, 'a.png');
  assert.equal(final.veil.opacity, 1);
});

const landslide = 'data/story-reader/act46side.json';
test('OS-ST-1 keeps the Duke offscreen until the illustration and introduces portraits in the main hall', {
  skip:!existsSync(landslide),
}, () => {
  const part = JSON.parse(readFileSync(landslide, 'utf8')).sections[0];
  const lines = parseNativeStory(part.text, part.frames, part.cues);
  const pictures = storyPictures(lines);
  assert.equal(lines[15].speaker, 'Duke of Caster');
  assert.equal(pictures[15].frame.bg, 'backgrounds/bg_manorindoor.png');
  assert.equal(pictures[15].soft, 1);
  assert.equal(pictures.findIndex(p => p.frame.bg === 'images/67_i01.png'), 21);
  assert.equal(pictures[21].pan?.duration, 25);
  assert.equal(pictures.findIndex(p => Object.keys(p.tracks).length > 0), 51);
  assert.equal(pictures[51].frame.bg, 'backgrounds/24_g3_mainhall.png');
  assert.equal(pictures[51].tracks.m?.frame.m, 'avg_npc_1998_1/avg_npc_1998_1#4$1.png');
  assert.equal(pictures[52].tracks.m?.frame.m, 'avg_174_slbell_1/avg_174_slbell_1#6$1.png');
});
