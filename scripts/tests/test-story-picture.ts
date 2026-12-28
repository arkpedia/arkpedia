import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { storyReleaseUrl } from '../../lib/story/storyRelease';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import { parseNativeStory, sceneImage, type StoryLine } from '../../lib/story/nativeStory';
import { cueTime } from '../../lib/story/storyCueTiming';
import { atmosphere, camera, impact, storyPictures } from '../../lib/story/storyPicture';

const line = (fields: Partial<StoryLine> = {}): StoryLine => ({ text:'Text', kind:'narration', ...fields });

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

test('audio and motion preserve short delays, then share one scale through longer interludes', () => {
  const sequence = line({ cues:[{ kind:'sound', at:2, delay:1 }, { kind:'shake', at:3 }, { kind:'impact', at:12, motif:'spark_01' }] });
  const [picture] = storyPictures([sequence]);
  assert.equal(cueTime(sequence, sequence.cues![0]), .75);
  assert.equal(picture.shakes[0].start, .75);
  assert.equal(picture.hits[0].cue.start, 3);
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

test('brief effects survive a same-turn clear, dense bursts are bounded and unknown art stays absent', () => {
  const [first, second] = storyPictures([line({ cues:[
    { kind:'ambient', motif:'signalinterference' }, { kind:'ambient' },
    { kind:'filter', effect:'colorinverse', amount:1 }, { kind:'filter', effect:'colorinverse', amount:0 },
    ...Array.from({ length:60 }, (_, i) => ({ kind:'impact' as const, motif:'slash_01_l', at:i / 10 })),
  ] }), line()]);
  assert.equal(first.passing[0].type, 'signal');
  assert.equal(first.ambient.length, 0);
  assert.match(first.from, /invert\(1\)/);
  assert.equal(first.to, 'none');
  assert.equal(first.hits.length, 6);
  assert.equal(first.hits.at(-1)?.cue.start, 3);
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
  assert.equal(flash.start, 3 / 6.5);
  assert.ok(flash.end < pair.start);
  assert.deepEqual([pair.start, pair.end], sound.timeline.filter(s => s.shots.length).map(s => s.at));
  assert.equal(pair.end, 3);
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
