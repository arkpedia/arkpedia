import assert from 'node:assert/strict';
import test from 'node:test';
import { effectPhase, extrema, observeAnimation, type Source } from '../audits/story-particle-animators';
import { applyActivity, emissionTable, envelope } from '../audits/story-particle-timing';
import { fieldStrength, particlePhase, particleTiming, sustainedAtmosphere } from '../../lib/story/storyMotifs';
import { particleStreams, sampleParticles } from '../../lib/story/storyParticles';
import { storyPictures } from '../../lib/story/storyPicture';
import phases from '../../lib/story/storyParticlePhases.json';
import timings from '../../lib/story/storyParticleTiming.json';

function fixture() {
  const anim:NonNullable<Source['anim']> = {
    nodes:[{ parent:null, active:true },{ parent:0, active:true },{ parent:1, active:true },{ parent:0, active:false }],
    clips:[{ length:2, loop:false, tracks:[{ node:1, prop:'active', segs:[[
      [0,0,0,0,0],[.5,0,0,0,1],[1.6,0,0,0,0],
    ]] }] },{ length:.5, loop:false, tracks:[] }],
    animators:[{ enabled:true, node:0, default:0, any:[], states:[
      { clip:0, speed:2, loop:false, transitions:[{ to:1, duration:.25, fixed:true, offset:0,
        hasExit:true, exitTime:.75, conds:[{ mode:1, threshold:0 }] }] },
      { clip:1, speed:1, loop:false, transitions:[] },
    ] }],
  };
  return { anim,systems:[{ node:2 },{ node:3 }] };
}

test('cubic extrema include a turning point between endpoints and ignore the lead-in sentinel', () => {
  const extremaOnly = extrema([[-3.4e38,0,0,0,1],[0,0,-4,4,0]],1);
  assert.deepEqual(extremaOnly,{ low:0,high:1,atLow:0,atHigh:.5,first:0,last:0 });
  assert.equal(extrema([],1),undefined);
  assert.throws(() => extrema([[0,NaN,0,0,1]],1));
});

test('default speed, unconnected clips, disabled controllers and conditional exits stay distinct', () => {
  const fx = fixture();
  const read = () => effectPhase(observeAnimation(fx),'eb_test');
  assert.deepEqual(read(),{ entry:1, release:.5 });
  const [controller] = fx.anim.animators;
  controller.states[0].transitions[0].conds = [];
  controller.states[1].loop = true;
  assert.deepEqual(read(),{ entry:1, cycle:.5 });
  controller.states[0].transitions = [];
  assert.deepEqual(read(),{ entry:1 });
  controller.enabled = false;
  assert.equal(read(),undefined);
});

test('parent activation gates an emitter, honors its own start delay and removes dormant siblings', () => {
  const fx = fixture();
  const system = { emits:true, duration:1, loop:true, delay:.1, lifetime:[1,1] as [number,number],
    bursts:[[0,1]] as [number,number][], rate:[0,0] as [number,number] };
  const effect = applyActivity({ dir:'fx', resource:'test', duration:5, status:200, systems:[system,system] },
    'e_test',observeAnimation(fx));
  assert.deepEqual(envelope(effect),{ duration:1, loop:false, lifetime:.45 });
  const streams = particleStreams(emissionTable({ e_test:effect }).test,48);
  const draws = (seconds:number) => {
    let n = 0;
    sampleParticles(streams,seconds,() => n++);
    return n;
  };
  assert.deepEqual([.34,.36,.78,.8,11].map(draws),[0,1,1,0,0]);
});

test('a command activates a stored-off root while disabled branches remain off without a controller', () => {
  const fx = fixture();
  fx.anim.nodes[0].active = false;
  assert.equal(observeAnimation(fx).controls?.[0].active,true);
  fx.anim.animators = [];
  const gates = observeAnimation(fx).gates!;
  assert.deepEqual(gates.map(g => [g.systemIndex,g.enabled]),[[1,false]]);
});

test('measured entries replace descriptor padding without swallowing the particle tail', () => {
  assert.equal(particleTiming('impact','slash_02_l').duration,.6667);
  assert.equal(particlePhase('impact','slash_02_l')?.turn,110);
  assert.equal(particleTiming('impact','fist_01').duration,.2333);
  assert.equal(particleTiming('impact','dust_step').duration,.1667);
  assert.equal(particleTiming('ambient','dim_openeye').duration,4);
  assert.equal(particleTiming('ambient','073_blink_01').duration,.6333);
  assert.equal(particleTiming('ambient','073_blink_02').duration,.5);
  assert.equal(particleTiming('impact','magic_shield_02').duration,2.4);
  assert.equal(particlePhase('impact','magic_shield_02')?.entry,1.3333);
  assert.equal(particleTiming('impact','blackmask').lifetime,undefined);
  assert.ok(particleTiming('ambient','blackmask').loop);
  assert.equal(particlePhase('ambient','__proto__'),undefined);
});

test('held layers survive dialogue until their matching replacement or clear', () => {
  const row = { kind:'narration' as const, text:'' };
  assert.ok(sustainedAtmosphere('picturetube'));
  assert.equal(particleTiming('ambient','picturetube').loop,false);
  const [first,still,clear] = storyPictures([
    { ...row, cues:[{ kind:'ambient', motif:'073_blink_02', layer:1 },
      { kind:'ambient', motif:'confusion_loop', layer:2 }] },row,
    { ...row, cues:[{ kind:'ambient', motif:'073_blink_01', layer:1 },{ kind:'ambient', layer:2, at:2 }] },
  ]);
  assert.equal(first.ambient.length,2);
  assert.equal(still.ambient.length,2);
  assert.equal(clear.ambient.length,0);
  assert.equal(clear.passing.find(a => a.cue.motif === 'confusion_loop')?.until,3.8);
  assert.equal(clear.passing.filter(a => a.cue.motif === '073_blink_01').length,1);
});

test('the shipping summaries contain finite controls and bounded strength without tracks or paths', () => {
  for (const [key,phase] of Object.entries(phases)) {
    assert.ok(Object.hasOwn(timings,key));
    for (const [property,value] of Object.entries(phase)) {
      assert.match(property,/^(entry|cycle|release|alpha|scale|turn|travel|tint|hold)$/);
      if (property === 'hold') assert.equal(value,true);
      else assert.ok([value].flat().every(Number.isFinite));
    }
    for (const t of [0,.08,.2,1.2,45,300]) {
      const strength = fieldStrength(phase,t);
      assert.ok(strength >= .6 && strength <= 1,key);
    }
  }
});
