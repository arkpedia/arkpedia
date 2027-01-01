/**
 * From the app root, add --fetch --measure on the first run to collect the
 * caches. Add just --measure to an existing timing survey.
 * Repeat offline without flags:
 * node --import tsx scripts/audits/story-particle-timing.ts EN_CHECKOUT STORY_READER_DIR
 *
 * Source snapshot: ArknightsAssets/ArknightsGamedata 40b8daff, reader cd758bf.
 * --measure also collects numerical particle and animator settings, including
 * enabled default states, interval bounds and conditional exits.
 * --fetch surveys Myrtle's public EN particle descriptors, serially, at most
 * once per resource. Keep only scalar timing observations in the local cache.
 * --write regenerates timing, phase and emission tables from reviewed observations.
 * The mirror is a reference for emission times, not a game playback capture.
 * Script controls and particle simulation remain independent of this estimate.
 * No fetch is part of the build, tests or reader. The public mirror can change.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { Emission, ParticleProfile } from '../../lib/story/storyParticles';
import type { EffectPhase } from '../../lib/story/storyMotifs';
import { effectPhase, observations, systemWindow, type Measurements } from './story-particle-animators';

const base = 'https://assets.eltik.net/myrtle/en/spine/avg/effects/';
const cache = '.cache/ops-story-timings.json';
const output = 'lib/story/storyParticleTiming.json';
const emissionsOutput = 'lib/story/storyParticleEmissions.json';
const phasesOutput = 'lib/story/storyParticlePhases.json';
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = (seconds: number) => Math.round(seconds * 10000) / 10000;

type Range = [number, number];
type Curve = { v: number }[];
type Parameter = { mode: 'const'; v: number } | { mode: 'range'; min: number; max: number }
  | { mode: 'curve'; curve: Curve } | { mode: 'rangeCurve'; min: Curve; max: Curve };
type Emitter = {
  duration: number; delay: number; loop: boolean; lifetime: Range;
  emits: boolean; rate: Range; bursts: [number, number][]; stop?:number;
};
type Descriptor = {
  effect: { effectDuration?: number };
  systems: {
    duration: number; delay?: number; looping: boolean; lifetime: Parameter;
    emission: { enabled: boolean; rate: Parameter; bursts: { t: number; count: number }[] };
  }[];
};
type Resource = { dir: 'fx' | 'background' | 'image'; resource: string };
type Observation = Resource & { duration: number | null; status: number; systems: Emitter[]; phase?:EffectPhase };
type Timing = { duration: number; loop: boolean; lifetime?: number; delay?: number };

export function bounds(parameter: Parameter): Range {
  // Some min/max pairs arrive reversed. Curves are sampled values, not a
  // guarantee of the extrema of the original engine's continuous function.
  const values = parameter.mode === 'const' ? [parameter.v] : parameter.mode === 'range'
    ? [parameter.min, parameter.max] : (parameter.mode === 'curve'
      ? parameter.curve : [...parameter.min, ...parameter.max]).map(point => point.v);
  assert(values.length && values.every(Number.isFinite), 'Invalid particle bounds');
  return [Math.min(...values), Math.max(...values)];
}

async function observe(target: Resource): Promise<Observation> {
  const name = target.resource.replaceAll("'", '%27');
  const url = base + target.dir + '/' + name + '/' + name + '%5Bparticles%5D.json';
  await wait(300);
  const response = await fetch(url, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  assert(response.ok && response.headers.get('content-type')?.includes('application/json'),
    'Missing timing metadata for ' + target.resource + ' (' + response.status + ')');
  const data: Descriptor = await response.json();
  return {
    ...target, status: response.status, duration: data.effect.effectDuration ?? null,
    systems: data.systems.map(s => ({
      duration: s.duration, delay: s.delay ?? 0, loop: s.looping, lifetime: bounds(s.lifetime),
      emits: s.emission.enabled, rate: bounds(s.emission.rate),
      bursts: s.emission.bursts.map(b => [b.t, b.count]),
    })),
  };
}

// A browser approximation in seconds. A burst-only emitter releases no
// particles after its final burst. Continuous emission can run the entire
// cycle. Use one cycle plus its tail for a loop, which has no fixed end.
// Script-level delays, fades, clears and reader speed are applied separately.
export function envelope({ duration, systems, phase }: Pick<Observation, 'duration' | 'systems' | 'phase'>): Timing | undefined {
  let start = Infinity, end = 0, lifetime = 0, loop = false;
  for (const system of systems) {
    if (!system.emits) continue;
    const times = system.bursts.filter(([, count]) => count > 0).map(([time]) => time);
    if (system.rate[1] > 0) times.push(0, system.duration);
    if (!times.length || system.lifetime[1] <= 0) continue;
    const delay = system.delay, stop = system.stop ?? Infinity;
    const begins = delay + Math.min(...times);
    if (begins >= stop) continue;
    start = Math.min(start, begins);
    end = Math.max(end, Math.min(stop,delay + Math.max(...times) + system.lifetime[1]));
    lifetime = Math.max(lifetime, Math.min(system.lifetime[1],stop-begins));
    loop ||= system.loop;
  }
  const animation = Math.max(phase?.entry ?? 0,phase?.cycle ?? 0);
  if (end === 0) {
    const seconds = animation || duration;
    return seconds && Number.isFinite(seconds) && seconds > 0
      ? { duration: round(seconds), loop: !!phase?.cycle } : undefined;
  }
  // The host may have visible animation before the first emitter starts.
  if (animation) start = 0;
  end = Math.max(end,animation);
  loop ||= !!phase?.cycle;
  assert(Number.isFinite(end) && start >= 0 && start < end, 'Invalid particle timing');
  return { duration: round(end), loop, lifetime: round(lifetime), ...(round(start) > 0 && { delay: round(start) }) };
}

// Keep indices aligned with the numerical survey, including disabled
// systems. A gated loop ends at deactivation instead of restarting forever.
export function applyActivity(effect:Observation, name:string, facts:Measurements[string]):Observation {
  const systems = effect.systems.map((s,i):Emitter => {
    const window = systemWindow(facts,i);
    if (!window) return s;
    if (!window.enabled) return { ...s, emits:false };
    const delay = s.delay + (window.start ?? 0);
    if (window.stop == null) return { ...s,delay };
    const stop = window.stop;
    const span = stop-delay;
    if (span <= 0) return { ...s,emits:false };
    const bursts:Emitter['bursts'] = [];
    const cycles = s.loop && s.duration > 0 ? Math.ceil(span / s.duration) : 1;
    assert(cycles <= 128,'Unexpected gated burst count');
    for (let cycle=0; cycle<cycles; ++cycle) for (const [t,n] of s.bursts) {
      const time = t + cycle*s.duration;
      if (time < span) bursts.push([time,n]);
    }
    return { ...s,delay,stop,loop:false,duration:s.loop ? span : Math.min(s.duration,span),bursts };
  });
  return { ...effect, phase:effectPhase(facts,name), systems };
}

function inventory(en: string, reader: string) {
  const source = path.join(en, 'en/gamedata/story');
  const variables = read(path.join(source, 'story_variables.json'));
  const keys = new Map<string, Resource['dir']>();
  let sections = 0;
  for (const name of fs.readdirSync(reader)) {
    const file = path.join(reader, name + '.json');
    if (!/^[\w-]+$/.test(name) || !fs.existsSync(file)) continue;
    for (const { path: script } of read(file).sections ?? []) {
      assert(/^[\w/-]+$/.test(script));
      const text = fs.readFileSync(path.join(source, script + '.txt'), 'utf8');
      sections++;
      for (const match of text.matchAll(/^\s*\[(bgeffect|effect|imgeffect|avgdisplay)\b([^\]\r\n]*)/gmi)) {
        const key = /\bname\s*=\s*["']?\$((?:eb|ib|e)_[\w]+)/i.exec(match[2])?.[1];
        if (!key) continue;
        // Two foreground Effect commands use variables starting with eb_.
        // Resolve by actual command / panel style rather than by variable name.
        const type = match[1].toLowerCase() === 'avgdisplay'
          ? /\bstyle\s*=\s*["']?(\w+)/i.exec(match[2])?.[1]?.toLowerCase() : match[1].toLowerCase();
        const dir = type === 'effect' ? 'fx' : type === 'imgeffect' ? 'image' : 'background';
        assert(!keys.has(key) || keys.get(key) === dir, 'Inconsistent effect type for ' + key);
        keys.set(key, dir);
      }
    }
  }
  assert(sections && keys.size, 'Expected a populated reader and English scripts');
  const resources: Record<string, Resource> = {};
  for (const key of [...keys.keys()].sort()) {
    const resource = variables[key]?.toLowerCase();
    assert(resource && /^avg_[a-z0-9_']+$/.test(resource), 'Unexpected effect resource ' + key);
    resources[key] = { resource, dir: keys.get(key)! };
  }
  return { sections, resources };
}

function namedEffects<T>(effects: Record<string, Observation>, map: (effect: Observation, key:string) => T | undefined) {
  const table: Record<string, T> = {};
  const name = (key: string) => key.slice(key.indexOf('_') + 1).toLowerCase();
  const names = Object.keys(effects).map(name);
  for (const [key, effect] of Object.entries(effects)) {
    const motif = name(key);
    const prefix = names.indexOf(motif) === names.lastIndexOf(motif) ? '' : effect.dir === 'fx' ? 'impact/' : 'ambient/';
    const value = map(effect, key);
    if (value) {
      assert(!Object.hasOwn(table, prefix + motif), 'Conflicting effect ' + key);
      table[prefix + motif] = value;
    }
  }
  return table;
}

export function compact(effects: Record<string, Observation>) {
  return namedEffects(effects, envelope);
}

// Collapse emitters with the same schedule. Continuous rates use the
// midpoint of the sampled bounds. Bursts keep their own start and count.
// The outer player handles the initial delay once, including script waits.
export function emissionTable(effects: Record<string, Observation>, profiles?:Record<string,ParticleProfile[]>) {
  return namedEffects(effects, (effect, name) => {
    const delay = envelope(effect)?.delay ?? 0;
    const groups = new Map<string, Emission>();
    for (const [index,s] of effect.systems.entries()) {
      if (!s.emits || s.lifetime[1] <= 0) continue;
      const raw = profiles?.[name]?.[index];
      const profile = s.stop == null ? raw : { ...raw, stop:round(s.stop-delay) };
      function add(time: number, span: number, amount: number) {
        if (amount <= 0) return;
        const group = [s.delay + time - delay, span, ...s.lifetime, s.loop ? s.duration : 0].map(round);
        const key = group.join('/') + JSON.stringify(profile);
        const [start, duration, low, high, period] = group;
        const entry:Emission = groups.get(key) ?? [start, duration, low, high, period, 0, profile];
        entry[5] = round(entry[5] + amount);
        groups.set(key, entry);
      }
      add(0, s.duration, (s.rate[0] + s.rate[1]) / 2);
      for (const [time, count] of s.bursts) add(time, 0, count);
    }
    return groups.size ? Array.from(groups.values()).sort((a, b) => a[0] - b[0]) : undefined;
  });
}

async function main() {
  const [en, reader, ...options] = process.argv.slice(2);
  assert(en && reader && options.every(arg => ['--fetch', '--measure', '--write'].includes(arg)), 'Expected EN checkout, reader directory and optional --fetch, --measure or --write');
  const { sections, resources } = inventory(en, reader);
  if (options.includes('--fetch')) {
    const effects: Record<string, Observation> = {};
    for (const [key, target] of Object.entries(resources)) effects[key] = await observe(target);
    fs.mkdirSync('.cache', { recursive: true });
    fs.writeFileSync(cache, JSON.stringify({ base, sections, effects }, null, 2) + '\n');
  }
  const observation = read(cache);
  assert.equal(observation.base, base);
  assert.equal(observation.sections, sections);
  const effects: Record<string, Observation> = observation.effects;
  assert.deepEqual(Object.keys(effects), Object.keys(resources));
  for (const [key, target] of Object.entries(resources)) {
    const effect = effects[key];
    assert(effect.status === 200 && effect.dir === target.dir && effect.resource === target.resource, key);
  }
  const { collect, measurements, project } = await import('./story-particle-numerics');
  if (options.includes('--measure')) await collect(effects);
  const facts = measurements(), animations = observations();
  const profiles:Record<string,ParticleProfile[]> = {};
  for (const [key,effect] of Object.entries(effects)) {
    assert.equal(facts[key]?.length, effect.systems.length, 'Missing numerical measurements for ' + key);
    assert(Object.hasOwn(animations,key), 'Missing animator measurements for ' + key);
    effects[key] = applyActivity(effect,key,animations[key]);
    profiles[key] = facts[key].map(project);
  }
  const table = compact(effects);
  const phases = namedEffects(effects, effect => effect.phase);
  const missing = Object.keys(effects).filter(key => !envelope(effects[key]));
  console.log({ sections, variables: Object.keys(effects).length, timings: Object.keys(table).length,
    phases:Object.keys(phases).length, emitters:Object.values(table).filter(t => t.lifetime).length, missing });
  assert.equal(missing.length, 0, 'Missing timing observations');
  for (const [file, data] of [[output, table], [phasesOutput,phases], [emissionsOutput, emissionTable(effects,profiles)]] as const) {
    const serialized = JSON.stringify(data) + '\n';
    if (options.includes('--write')) fs.writeFileSync(file, serialized);
    else assert(fs.readFileSync(file, 'utf8') === serialized, file + ' differs from the survey');
  }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
