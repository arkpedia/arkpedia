import assert from 'node:assert/strict';
import test from 'node:test';
import { emissionTable } from '../audits/story-particle-timing';
import { project } from '../audits/story-particle-numerics';
import { appearance, emissions, loadParticleData, particleStreams, sampleParticles,
  trajectory, type Emission } from '../../lib/story/storyParticles';
import timings from '../../lib/story/storyParticleTiming.json';
import phases from '../../lib/story/storyParticlePhases.json';

function sample(entries:Emission[], time:number, budget = 100) {
  const result:number[][] = [];
  sampleParticles(particleStreams(entries, budget), time, (seed, progress, age) => result.push([seed, progress, age]));
  return result;
}

test('all observed EN emitters fit the measured envelope and the mobile allocation', async () => {
  const table = await loadParticleData();
  assert.equal(Object.keys(table).length,212);
  assert.equal(Object.keys(timings).filter(key => !(key in table)).length,21);
  for (const [key, entries] of Object.entries(table)) {
    const timing = timings[key as keyof typeof timings];
    assert.ok(timing, key);
    if (entries[0][0] > 0) {
      // The material starts before this emitter.
      assert.ok(key in phases && !('delay' in timing),key);
    }
    const duration = timing.duration - ('delay' in timing ? timing.delay : 0);
    assert.equal(entries.some(e => e[4] > 0), timing.loop, key);
    const limit = 48;
    const streams = particleStreams(entries,limit);
    assert.ok(streams.reduce((sum,s) => sum + s.count,0) <= limit,key);
    for (const [start,span,low,high,period,amount,f] of entries) {
      assert.ok(start >= 0 && span >= 0 && high >= low && high > 0 && period >= 0 && amount > 0,key);
      assert.ok(Math.min(f?.stop ?? Infinity,start+span+high) < duration + .0002,key);
      assert.ok(f?.size && f.tint,key);
      for (const v of Object.values(f)) assert.ok([v].flat().every(Number.isFinite),key);
      const { x,y,direction } = trajectory(f,3,high/2);
      assert.ok([x,y,direction,...Object.values(appearance(f,3,.5,high/2))].every(Number.isFinite),key);
    }
    for (const t of [.1,duration/2,duration+1,7200]) assert.ok(sample(entries,t,limit).length <= limit,key);
    if (!timing.loop) assert.deepEqual(sample(entries,duration+.01),[],key);
  }
  assert.deepEqual(emissions(table,'ambient','__proto__'),[]);
  assert.notDeepEqual(emissions(table,'ambient','sand'),emissions(table,'impact','sand'));
});

test('whole bursts, overlapping cycles and continuous rain retain their clocks', async () => {
  const data = await loadParticleData();
  assert.equal(sample(data.spark_01_mid,.02).length,35);
  assert.equal(sample(data.rain,1.3,180).length,170);
  assert.equal(sample(data.rain,1.3,100).length,100);
  assert.equal(sample(data['068cg_birds'],1).length,16);
  assert.equal(sample(data['068cg_birds'],9.5).length,0);
  assert.equal(sample(data['068cg_birds'],11).length,16);
  assert.deepEqual(sample(data.rain,122.04),sample(data.rain,122.04));
  const burst:Emission = [.5,0,2,2,1,3];
  assert.equal(sample([burst],.49).length,0);
  assert.equal(sample([burst],.51).length,3);
  assert.equal(sample([burst],1.51).length,6);
});

test('disabled emitters disappear, equal timings combine, and observations keep their own origin', () => {
  const source = { emits:true, duration:.5, lifetime:[.2,1] as [number,number], delay:.4,
    bursts:[[.5,2],[1,1]] as [number,number][], rate:[0,0] as [number,number], loop:false };
  const effects = { e_sample:{ dir:'fx' as const, resource:'sample', status:200, duration:7,
    systems:[source,source,{ ...source, emits:false }] } };
  const table = emissionTable(effects);
  assert.deepEqual(table.sample.map(item => item.slice(0,6)),[[0,0,.2,1,0,4],[.5,0,.2,1,0,2]]);
  const distinct = emissionTable(effects,{ e_sample:[{pos:[0,1]},{pos:[1,0]}] });
  assert.equal(distinct.sample.length,4);
});

test('rain drops fall in Y-up space and sampled colour, gravity, velocity and growth affect drawing', async () => {
  const data = await loadParticleData();
  const f = data.rain[1][6]!;
  assert.deepEqual(f.speed,[1500,1500]);
  assert.deepEqual(f.box,[775,0,0,0,0,-100]);
  assert.equal(trajectory(f,42,0).y - trajectory(f,42,.5).y,750);
  const profile = { gravity:[1,1], drift:[15,0], tint:[0,0xff0000ff,1,0x0000ff00], size:[10,10],
    growth:[0,1,1,2], spin:[90,90] };
  const mid = trajectory(profile,9,1);
  assert.equal(mid.x,15);
  assert.equal(mid.y,-4.905);
  assert.deepEqual(appearance(profile,9,.5,1),{ red:128, green:0, blue:128, alpha:128/255, size:15, rotation:Math.PI/2 });
  const metrics = project({ size:[5,9], color:[1,.5,0,.8], tint:[1,.5,1,1], limit:4 } as Parameters<typeof project>[0]);
  assert.equal(metrics.cap,4);
  assert.equal(metrics.speed,undefined);
  assert.equal(appearance(metrics,1,0,0).green,64);
});
