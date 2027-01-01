import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryLine } from '../../lib/story/nativeStory';
import { atmosphere, endingSeconds, impact, storyEnding, storyPictures } from '../../lib/story/storyPicture';
import { storyKeyArt } from '../../lib/story/storyKeyArt';

test('named backgrounds have deliberate effects and future lookalikes stay unrendered', () => {
  const motifs:Record<string,string[]> = {
    smoke:['062cg_phantom_front','062cg_phantom_bihand','wlfmster_01','wlfmster_02','wlfmster_03','wlfmster_04','sheepshow'],
    signal:['064cg_alart','066cg_mantrasoundonly','camara_01','transition'],
    light:['ancestor','church_01','church_02','birth_01','070cg_originium','nearl_showup','066cg_mantraopen','originiumcast_mantra'],
    frost:['icecage'], stage:['stage_01','stage_02'], dust:['068cg_dissolve','craddle'],
    birds:['068cg_birds'], petals:['068cg_flower'], vignette:['tlxy_laugh','066cg_mantracloseup'],
  };
  for (const [family, names] of Object.entries(motifs)) for (const name of names) assert.equal(atmosphere(name), family, name);
  for (const name of ['huanjing','muesys_hide','muesys_show']) assert.equal(impact(name), 'ripple');
  assert.equal(impact('xiangchong'), 'slash');
  assert.equal(impact('route'), 'lattice');
  for (const name of ['unlisted_snow', 'stage_03', 'emoji_future', 'slash_test', 'toString', '__proto__']) {
    assert.equal(atmosphere(name), undefined);
    assert.equal(impact(name), undefined);
  }
});

test('same-turn effects clear independently and retain the correct settled layers', () => {
  const [first, next] = storyPictures([
    { kind:'narration', text:'Start', cues:[
      { kind:'ambient', motif:'stage_01', layer:1 }, { kind:'ambient', motif:'icecage', layer:2 },
      { kind:'ambient', layer:2 }, { kind:'impact', motif:'route' }, { kind:'impact', motif:'fake_fire' },
    ] },
    { kind:'narration', text:'Later' },
  ]);
  assert.equal(first.passing[0].type, 'frost');
  assert.deepEqual(first.hits.map(item => item.type), ['lattice']);
  assert.deepEqual(next.ambient.map(item => item.type), ['stage']);
  assert.deepEqual([next.passing, next.hits], [[], []]);
});

test('Dolly disappears in smoke only after the last line, before the final fade', () => {
  const last:StoryLine = { kind:'dialogue', text:'Bang!', frame:{ m:'dolly.png' }, endCues:[
    { kind:'actor', action:'zoom', slot:'m', zoom:.5, opacityFrom:1, opacity:0, duration:.3 },
    { kind:'shake', duration:.4 }, { kind:'ambient', motif:'sheepshow', layer:1 },
    { kind:'fade', at:1.5, duration:2, opacity:1 },
  ] };
  const [dialogue, end] = storyPictures([last, storyEnding(last)!]);
  assert.equal(dialogue.ambient.length, 0);
  assert.equal(dialogue.opacity.m, 1);
  assert.equal(end.opacity.m, 0);
  assert.equal(end.zooms.m?.zoom, .5);
  assert.equal(end.ambient.length, 0);
  assert.equal(end.passing[0].type, 'smoke');
  assert.equal(end.passing[0].cue.start, end.shakes[0].start);
  assert.equal(end.cover!.start, 1.5);
  assert.equal(endingSeconds(storyEnding(last)!), 3.5);
});

test('a closing impact can lead to a fade without a shake and an unknown effect cannot delay navigation', () => {
  const last:StoryLine = { kind:'narration', text:'Done', endCues:[
    { kind:'impact', motif:'slash_cross', at:1 }, { kind:'fade', at:2, duration:1, opacity:1 },
  ] };
  const [end] = storyPictures([storyEnding(last)!]);
  assert.equal(end.hits[0].cue.start, 1);
  assert.equal(end.cover!.start, 2);
  assert.equal(endingSeconds(storyEnding(last)!), 3);
  assert.equal(storyEnding({ ...last, endCues:[
    { kind:'impact', motif:'unmapped' }, { kind:'fade', duration:1, opacity:1 },
  ] }), undefined);
});

test('only the pinned, complete stills are used at their reviewed timeline positions', () => {
  const revision = 'c3e445e67f358120b445f98e9f59cc3ca65d0a5d';
  const warning = { animeKv:'act4mainss_01', entryFrom:.3, entryTo:.6 } as const;
  assert.match(storyKeyArt(revision, warning)!, /animatedkv\/act4mainss_01\/kv_01\.png$/);
  assert.match(storyKeyArt(revision, { ...warning, entryFrom:.8, entryTo:1 })!, /kv_02\.png$/);
  assert.match(storyKeyArt(revision, { animeKv:'act47side_01', entryFrom:0, entryTo:1 })!, /images\/68_i10\.png$/);
  assert.equal(storyKeyArt(revision, { ...warning, entryTo:.3 }), undefined);
  assert.equal(storyKeyArt('a'.repeat(40), warning), undefined);
  for (const animeKv of ['act49side_02', 'act49side_01', 'act3mainss_01', 'act3mainss_02'] as const) {
    assert.equal(storyKeyArt(revision, { animeKv, entryFrom:0, entryTo:1 }), undefined);
  }
});
