import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleStoryKeyArt, storyFracture, storyKeyArtCover } from '../../lib/story/storyKeyArt';
import { storyClientHandoff } from '../../lib/story/storyClient';
import { maskOpacity, storyMaterialPlan } from '../../lib/story/storyPanelMaterials';
import { parseStoryTimeline, projectStoryLayer, sampleStoryTrack } from '../../lib/story/storyPanelTimeline';
import { storyPictures } from '../../lib/story/storyPicture';

test('a child translated in depth projects through a rotated and scaled parent', () => {
  const parent:number[] = [], child:number[] = [];
  projectStoryLayer(parent,[1,0,0,0, 0,1,0,0],5,7,0,1,1,2,0,Math.SQRT1_2,0,Math.SQRT1_2);
  projectStoryLayer(child,parent,0,4,3,1,1,1,0,0,0,1);
  assert.equal(child[3],11);
  assert.equal(child[7],11);
});

test('distortion respects per-axis modes, feature switches and channel controls', () => {
  const map = { tex:0, scale:[.5,2], offset:[.2,-.4], wrap:[0,1] };
  const disabled = storyMaterialPlan({ textures:{_Distortion_Tex:map}, floats:{_Distortion:0,_Dissolve:0} });
  assert.equal(disabled.sampler,false);
  const common = storyMaterialPlan({ textures:{_Distortion_Tex:map,_Dissolve1_Tex:map,_Dissolve2_Tex:map},
    floats:{_Distortion:1,_Dissolve:1,_Distortion_Dir:1,_Distortion_IntensityU:.12,_Distortion_IntensityV:-.3,
      _Dissolve1_Distortion:1,_Dissolve2_Distortion:0,_BaseTex_SpeedU:.09,_BaseTex_SpeedV:-.2} });
  assert.deepEqual(common.masks.map(m => m.distort),[true,false]);
  assert.deepEqual([common.speedU,common.speedV,common.distortion?.u,common.distortion?.v],[.09,-.2,.12,-.3]);
  assert.equal(common.moving,true);
  for (const axis of [0,1]) {
    const plan = storyMaterialPlan({ textures:{_DisturbTex:map,_DisturbMask:map}, floats:{
      _DisturbIntensity:-.5,_DisturbModeCtrl:1,_DirectionCtrl:axis,_DisturbUSpeed:.33,_RgbCtrl:0} });
    assert.deepEqual([plan.distortion?.u,plan.distortion?.v],axis ? [0,-.5] : [-.5,0]);
    assert.equal(plan.distortion?.weight,map);
    assert.equal(plan.distortion?.redControl,true);
  }
  const particle = storyMaterialPlan({textures:{_MainTex:map,_DisturbTex:map,_WeightTex:map,_DissolveTex:map},
    floats:{_Amount:.35,_IntensityU:.2,_IntensityV:.3,_DisturbInfluenceDissolveUV:1} });
  assert.equal(particle.masks[1].distort,true);
  assert.equal(particle.base,map);
});

test('independent mask and dissolve controls ignore disabled maps and stale fields', () => {
  const image = (tex:number) => ({ tex, scale:[1,1], offset:[0,0] });
  const textures = { _Mask_Tex:image(0), _Dissolve1_Tex:image(1), _Dissolve2_Tex:image(2), _DissolveTex:image(3) };
  const disabled = storyMaterialPlan({ textures, floats:{ _Dissolve:0, _Mask:0, _DissolveIntensity:.5 } });
  assert.deepEqual(disabled.masks, []);
  const active = storyMaterialPlan({ textures, colors:{ _Dissolve_Speed:[1,2,-3,4] },
    floats:{ _Dissolve:1, _Mask:1, _Mask_Invert:1, _Dissolve2_Invert:1, _RgbCtrl:1 } });
  assert.equal(active.moving,true);
  assert.deepEqual(active.masks.map(m => [m.texture.tex,m.channel,m.dx,m.dy,m.invert]), [
    [1,1,1,2,false],[2,2,-3,4,true],[0,undefined,undefined,undefined,true],
  ]);
  assert.equal(maskOpacity(1,1,.624),0);
  assert.equal(maskOpacity(.75,.5,.5),.5);
  assert.equal(maskOpacity(.7,.5,0),1);
  const empty = storyMaterialPlan({ floats:{ _Dissolve:1, _Mask:1 } });
  assert.deepEqual(empty.masks,[]);
});

test('dissolve direction, softness and mask rotation use the active property table', () => {
  const map = { tex:1, scale:[1,1], offset:[0,0] };
  const plan = storyMaterialPlan({ textures:{ _DissolveTex:map, _DissolveMask:map },
    floats:{ _DissolveIntensity:.4, _DissolveSoftness:.7, _DissolveSpeedU:.3, _DissolveSpeedV:-.4,
      _DissolveMaskRotate:136, _RgbCtrl:1 } });
  assert.deepEqual(plan.masks.map(m => [m.threshold,m.softness,m.dx,m.dy,m.angle]), [
    [.4,.7,.3,-.4,undefined],[undefined,undefined,undefined,undefined,136],
  ]);
});

test('a fully closed warning screen stays hidden even when the wipe starts below zero', () => {
  const { masks:[wipe] } = storyMaterialPlan({
    textures:{ _Dissolve1_Tex:{ tex:10, scale:[1,2], offset:[0,0] } },
    floats:{ _Dissolve:1, _Dissolve1_Threshold:-1, _Dissolve1_Smoothness:1, _RgbCtrl:1 },
  });
  assert.equal(wipe.channel,1);
  const opacity = (green:number) => maskOpacity(.5, wipe.threshold! + green * wipe.influence!, wipe.softness!);
  assert.equal(opacity(1),0);
  assert.equal(opacity(.5),.5);
  assert.equal(opacity(0),1);
});

test('TR-28 fractions stay within the requested entry, before the next character appears', () => {
  const display = { animeKv:'act4mainss_01', start:0, entryFrom:.3, entryTo:.6, duration:1 } as const;
  assert.equal(sampleStoryKeyArt(display, 0).seconds, 8.583333 * .3);
  assert.equal(sampleStoryKeyArt(display).seconds, 8.583333 * .6);
  assert.equal(sampleStoryKeyArt({ ...display, entryTo:1 }).seconds, 8.583333);
  assert.equal(sampleStoryKeyArt({ ...display, entryIndex:1 }).seconds, 2 * .6);
  assert.equal(sampleStoryKeyArt({ ...display, entryIndex:2 }).seconds, undefined);
});

test('named and anonymous camera updates preserve the independent entry duration', () => {
  for (const named of [false, true]) {
    const [frame] = storyPictures([{kind:'narration', text:'Test', cues:[
      { kind:'panel', group:'display', id:'1', animeKv:'act3mainss_01', duration:5, x:-200, y:80,
        zoomFrom:1.2, entryFrom:0, entryTo:.2, block:false },
      { kind:'panel', group:'display', id:'1', animeKv:named ? 'act3mainss_01' : undefined,
        xTo:0, yTo:0, zoom:.9, duration:30 },
    ]}]);
    const [panel] = frame.panels;
    assert.equal(panel.moveTime, 30);
    assert.equal(panel.entryTime, 5);
    assert.equal(panel.xFrom, -200);
    assert.equal(panel.yFrom, 80);
    assert.equal(panel.zoomFrom, 1.2);
    assert.equal(panel.zoom, .9);
    assert.equal(storyKeyArtCover(panel), 1 / .9);
    assert.equal(sampleStoryKeyArt(panel, 2.5).entry, .1);
    assert.equal(sampleStoryKeyArt(panel, 5).seconds, 20.166666 * .2);
    assert.equal(sampleStoryKeyArt(panel).entry, .2);
  }
});

test('moving illustrations cover the limiting camera endpoint without resizing static art or fades', () => {
  const pan = { kind:'panel', group:'display', id:'1', animeKv:'act3mainss_01',
    xFrom:-50, yFrom:-30, zoomFrom:1.05, xTo:0, yTo:0, zoom:1, moveTime:20, zoomTime:20 } as const;
  assert.equal(storyKeyArtCover(pan), (1 + 60 / 720) / 1.05);
  assert.equal(storyKeyArtCover({ ...pan, xFrom:200 }), (1 + 400 / 1280) / 1.05);
  assert.equal(storyKeyArtCover({ ...pan, animeKv:undefined }), undefined);
  assert.equal(storyKeyArtCover({ ...pan, moveTime:0, zoomTime:0 }), undefined);
  assert.equal(storyKeyArtCover({ ...pan, xFrom:0, yFrom:0, zoomFrom:1, opacityFrom:1, opacity:0 }), undefined);
});

test('blocking intervals on one holder keep their separate clocks and settle to the second endpoint', () => {
  const [frame] = storyPictures([{kind:'narration', text:'Test', cues:[
    {kind:'panel', group:'display', id:'1', animeKv:'act49side_02', duration:.3, block:true, entryFrom:0, entryTo:.3},
    {kind:'panel', group:'display', id:'1', animeKv:'act49side_02', duration:3, block:true, entryFrom:.3, entryTo:1},
  ]}]);
  assert.equal(frame.fleeting[0].end, .3);
  assert.equal(frame.panels[0].start, .3);
  assert.equal(sampleStoryKeyArt(frame.panels[0], .2).entry, .3);
  assert.equal(sampleStoryKeyArt(frame.panels[0]).seconds, 1.75);
});

test('only the three reviewed TA-11 fracture intervals have a procedural replacement', () => {
  const revision = 'c3e445e67f358120b445f98e9f59cc3ca65d0a5d';
  for (const [entryFrom, entryTo] of [[0,.3],[.3,1],[0,1]]) {
    const cue = { animeKv:'act49side_02', entryFrom, entryTo } as const;
    assert.ok(storyFracture(revision, cue));
    assert.ok(!storyFracture('a'.repeat(40), cue));
    assert.ok(!storyFracture(revision, { ...cue, animeKv:'act49side_01' }));
    assert.ok(!storyFracture(revision, { ...cue, entryTo:.7 }));
  }
});

test('tutorial waits for battle_start and home follows the blocking fade without creating a turn', () => {
  const line = { kind:'narration', text:'' } as const;
  const trigger = { kind:'panel', group:'trigger', id:'1', at:.6 } as const;
  const battle = { ...trigger, trigger:'battle', target:'guide_01' } as const;
  const wait = { ...trigger, trigger:'tutorial', target:'battle_start' } as const;
  assert.deepEqual(storyClientHandoff({ ...line, cues:[battle, wait] }), { kind:'tutorial', at:.6 });
  assert.deepEqual(storyClientHandoff({ ...line, cues:[battle, { ...wait, at:1 }] }), { kind:'tutorial', at:1 });
  assert.equal(storyClientHandoff({ ...line, cues:[battle, { ...wait, target:'other' }] }), undefined);
  assert.equal(storyClientHandoff({ ...line, cues:[wait] }), undefined);
  assert.deepEqual(storyClientHandoff({ ...line, cues:[
    { kind:'fade', at:.6, block:true, duration:1, opacity:1 }, { ...trigger, trigger:'home', target:'home' },
  ] }), { kind:'home', at:1.6 });
  assert.equal(storyClientHandoff({ ...line, cues:[{ ...trigger, trigger:'home', target:'other' }] }), undefined);
});

test('local curves honor stepped, weighted and linear changes and reject mismatched inputs', () => {
  assert.equal(sampleStoryTrack([[0,1,null,null],[1,0,null,null]], .99), 1);
  assert.equal(sampleStoryTrack([[0,1,null,null],[1,0,null,null]], 1), 0);
  assert.ok(Math.abs(sampleStoryTrack([[0,0,1,1,3,.2,.3],[1,1,1,1,3,.2,.3]], .7) - .7) < .001);
  assert.equal(sampleStoryTrack([[0,0,1,1],[1,1,1,1]], .5), .5);
  assert.throws(() => parseStoryTimeline('{"name":"other"}', 'act3mainss_01'));
});
