import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoryEmitter, type StoryEmitter } from '../../lib/story/storyPanelEmitter';
import { storyMaterialPlan } from '../../lib/story/storyPanelMaterials';

const fixed = (scalar:number) => ({ minMaxState:0, scalar, minScalar:scalar });

function fixture() {
  const white = { r:1,g:1,b:1,a:1 };
  const info:StoryEmitter = {
    renderer:{ m_Enabled:false, m_RenderMode:0, m_LengthScale:1, m_Pivot:{ x:0,y:0,z:0 } },
    ui:{ scale:[1,1,1], color:[1,1,1,1], enabled:true },
    material:{ textures:{ _MainTex:{ tex:0, scale:[1,1], offset:[0,0] } } },
    system:{
      lengthInSec:1, simulationSpeed:2, startDelay:fixed(.5), prewarm:false, looping:true,
      InitialModule:{ startLifetime:fixed(.6), startSize:fixed(1), startSizeY:fixed(1), size3D:false,
        startSpeed:fixed(0), startRotation:fixed(0), gravityModifier:fixed(0), maxNumParticles:2,
        startColor:{ minMaxState:0, minColor:white, maxColor:white, minGradient:{}, maxGradient:{} } },
      EmissionModule:{ enabled:true, rateOverTime:fixed(0),
        m_Bursts:[{ time:.1, countCurve:fixed(5), cycleCount:1, repeatInterval:0, probability:1 }] },
      VelocityModule:{ x:fixed(2), y:fixed(1) },
      UVModule:{ tilesX:2, tilesY:1, cycles:1, frameOverTime:fixed(.6), startFrame:fixed(0),
        animationType:0, rowIndex:0, rowMode:0 },
    },
  };
  const marks:number[][] = [], transforms:number[][] = [];
  const ctx = { globalAlpha:1, save(){}, restore(){}, rotate(){}, scale(){},
    translate(x:number,y:number) { transforms.push([x,y]); },
    drawImage(_image:ImageBitmap,...rect:number[]) { marks.push(rect); },
  } as unknown as CanvasRenderingContext2D;
  const image = { width:128, height:64 } as ImageBitmap;
  const build = () => createStoryEmitter(info,new Map([[0,image]]));
  return { info, build, ctx, marks, transforms };
}

test('a UI emitter uses local sheet cells, source delay, speed, loop, cap and velocity', () => {
  const { build,ctx,marks,transforms } = fixture();
  const emitter = build();
  emitter.draw(ctx,.2);
  assert.equal(marks.length,0);
  emitter.draw(ctx,.4);
  assert.equal(marks.length,2);
  assert.deepEqual(marks[0],[64,0,64,64,-.5,-.5,1,1]);
  assert.deepEqual(transforms[0].map(n => Math.round(n*10)),[4,2]);
  emitter.draw(ctx,.7);
  assert.equal(marks.length,2);
  emitter.draw(ctx,.9);
  assert.equal(marks.length,4);
  emitter.close();
  emitter.draw(ctx,.9);
  assert.equal(marks.length,4);
});

test('disabled and missing emission modules remain inert', () => {
  const { info, build,ctx, marks } = fixture();
  delete info.ui;
  build().draw(ctx,.4);
  info.renderer.m_Enabled = true;
  delete info.system.EmissionModule;
  build().draw(ctx,.4);
  assert.deepEqual(marks,[]);
});

test('custom particle materials retain weight and timed masks and respect zero opacity', () => {
  const { info, build,ctx, marks } = fixture();
  const map = { tex:0, scale:[1,1], offset:[0,0] };
  info.material = { textures:{_WeightTex:map, _MainTex:map, _DissolveTex:map},
    floats:{_Opacity:0, _Amount:.35, _BorderWidth:.14, _DissolveUSpeed:.13} };
  const plan = storyMaterialPlan(info.material);
  assert.equal(plan.masks.length,2);
  assert.equal(plan.moving,true);
  assert.equal(plan.masks[1].threshold,.35);
  assert.equal(plan.masks[1].softness,.14);
  build().draw(ctx,.4);
  assert.deepEqual(marks,[]);
});
