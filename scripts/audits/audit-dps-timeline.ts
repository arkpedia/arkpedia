// Run from repo root after data:pull and roster generation. See docs/development/dps-timeline.md.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, openingWindow, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList, type Operator } from '../../lib/operators/operatorTypes';

const profiles = mergeCalculatorProfiles(JSON.parse(readFileSync('public/dps-roster.json', 'utf8')), archive.operators as unknown as Profile[]);
const records = new Map(getAllOperators().map(o => [o.internalName?.split('_').at(-1), o]));
assert.equal(records.size, profiles.length);
const out = '.cache/dps-timeline';
mkdirSync(out, { recursive: true });
const target = { ...initialTarget, def: 400, res: 20 };

// Keep every source row for inspection. Keyword hits are search aids only.
const patterns = {
  stacks: /stack|successive|consecutive attack|same (?:enemy|target)|per (?:attack|hit)|each (?:attack|hit) (?:increases|reduces|grants)/i,
  ramp: /gradual|decay|over time|every [\d.]+\s*s(?:ec)?\b|every [\d.]+ seconds?|remains on the battlefield/i,
  threshold: /(?:attack|hit)s? (?:become|change|switch)|(?:every|after) \d+ (?:normal )?(?:attacks?|hits?)|(?:first|last|final) (?:attack|hit)/i,
  conditional: /when defeated|defeats?|remaining HP|HP (?:is )?(?:above|below)|loses? HP|block(?:ing|ed)|after deployment/i,
  resources: /ammunition|ammo|reload|charge|trigger|recast/i,
  sp: /\bSP\b|skill point/i,
};
function sources(o: Operator) {
  const rows: { source: string; text: string; signals: string[] }[] = [];
  function add(source: string, value: string | null) {
    const text = value?.replace(/\s+/g, ' ').trim() ?? '';
    rows.push({ source, text, signals: Object.entries(patterns).filter(([, test]) => test.test(text)).map(([key]) => key) });
  }
  if (typeof o.trait === 'string') add('trait', o.trait);
  else for (const [stage, text] of Object.entries(o.trait ?? {})) add('trait ' + stage, text);
  o.talents?.forEach((t, i) => t.rows.forEach((r, j) => add(`T${i + 1}.${j + 1}`, r.description)));
  o.modules?.forEach(m => m.stages.forEach((s, i) => add(`${m.name} Lv${i + 1}`, s.effectText)));
  getSkillList(o).forEach((s, i) => s.levels.forEach((r, j) => add(`S${i + 1}.${j + 1}`, r.description)));
  return rows;
}

const distinct = (values: number[]) => new Set(values.map(value => value.toFixed(4))).size;
function probe(p: Profile, o: Operator, slot: number, rank: number, mod: number, stage: number, targetCount?: number) {
  const skill = p.skills.find(s => s.slot === slot);
  const record = getSkillList(o)[slot - 1];
  const b = normalize({ ...createBuild(p, 1), skill: slot, rank, stage, targetCount, alternateModule: mod === 1, thirdModule: mod === 2 });
  assert(b.skill === slot && b.stage === stage && b.rank === rank, [p.id, slot, rank, stage].join('/'));
  const active = calculate(b, target);
  const model = damageTimeline(b, target, active);
  const releases = model?.skill?.releases;
  const total = skill ? damagePerActivation(b, target, active) : null;
  const casts = model && damageCasts(model, 5, 120, true, 2);
  const recovery = record?.recoveryType ?? null;
  if (model?.recovery) assert(recovery && record?.activationType, [p.id, slot].join('/'));
  const expected = recovery === 'Offensive Recovery' ? 'attack' : recovery === 'Defensive Recovery' ? 'hit'
    : recovery === 'Auto Recovery' ? 'time' : null;
  // Start the skill immediately to avoid pre-stacking. Ignore opening bursts.
  const start = model?.opening ? openingWindow(model) : 0;
  const end = Math.min(model?.skill?.duration ?? 120, 120);
  const highest = rank === (skill?.ranks.length ?? 1);
  const maxHp = 100_000_000;
  const hp = model && highest
    ? simulateEnemyHp({ build: b, target, maxHp, activation: 0, duration: end }) : null;
  const single = model && damageCasts(model, 0, end);
  const steps = model && single ? timelineSteps(model, single, end) : undefined;
  const rates = [];
  if (model && single) {
    // Sample at the start and every recorded change, excluding the cast's opening and exit.
    const times = new Set([start, ...(steps ?? []).map(step => step.time)]);
    for (const time of times) {
      if (time >= start && time < end) rates.push(damageAtTime(model, time, single, steps).dps);
    }
  }
  assert(rates.every(Number.isFinite) && (!model || !highest || hp?.points.every(point => Number.isFinite(point.hp))),
    [p.id, slot, rank, stage].join('/'));
  return {
    id: p.id, name: p.name, slot, rank, module: [p.module, p.alternateModule, p.thirdModule][mod]?.name ?? null, stage,
    highest, coverage: active.coverage,
    timeline: !active.available ? 'unmodeled' : !active.damage ? 'no-damage' : !model ? 'excluded'
      : !slot ? 'basic' : model.skill ? 'duration' : model.opening ? 'opening' : 'deployment',
    timing: active.timing?.kind ?? null, snapshot: !!skill?.archive?.actions[rank - 1]?.snapshot,
    total, stackStates: steps && distinct(steps.map(step => step.stacks)), rateCount: distinct(rates), releaseCount: releases?.length, releaseAmounts: releases && distinct(releases.map(r => r.damage)),
    hpWindow: hp ? end : undefined, hpLoss: hp && maxHp - hp.points.at(-1)!.hp,
    targets: active.targetCount, activation: record?.activationType, automatic: model?.recovery?.automatic,
    recovery, clock: model?.recovery?.kind ?? null, casts: casts?.length,
    activationMismatch: !!(record?.activationType && model?.recovery && model.recovery.automatic !== (record.activationType === 'Auto')),
    clockMismatch: !!(expected && model?.recovery && model.recovery.kind !== expected),
  };
}

const rows = [];
const multiple = [];
const evidence = [];
for (const p of profiles) {
  const o = records.get(p.id);
  assert(o, p.id);
  assert.equal(getSkillList(o).length, p.skills.length, p.id);
  for (const skill of p.skills) multiple.push(probe(p, o, skill.slot, skill.ranks.length, -1, 0, 5));
  evidence.push({ id: p.id, name: p.name, sources: sources(o) });
  const variants = [{ mod: -1, stage: 0 }];
  [p.module, p.alternateModule, p.thirdModule].forEach((m, mod) => m?.stages.forEach((_, i) => variants.push({ mod, stage: i + 1 })));
  for (const { mod, stage } of variants) {
    rows.push(probe(p, o, 0, 1, mod, stage));
    for (const skill of p.skills) {
      for (let rank = 1; rank <= skill.ranks.length; rank++) rows.push(probe(p, o, skill.slot, rank, mod, stage));
    }
  }
}
const write = (name: string, items: unknown[]) =>
  writeFileSync(`${out}/${name}.jsonl`, items.map(item => JSON.stringify(item)).join('\n') + '\n');
write('builds', rows);
write('records', evidence);
write('multiple', multiple);

const base = rows.filter(row => row.highest && !row.stage);
const varied = [...rows, ...multiple].filter(r => r.rateCount > 1);
const summary = {
  operators: profiles.length, builds: rows.length, sources: evidence.reduce((n, o) => n + o.sources.length, 0),
  severalTargets: multiple.length,
  moduleStages: rows.filter(r => !r.slot && r.stage).length,
  operatorsWithMultipleRates: [...new Set(varied.map(r => r.name))].sort(),
  slotsWithMultipleRates: new Set(varied.map(r => r.id + ':' + r.slot)).size,
  hpRuns: rows.filter(r => r.hpLoss !== null).length,
  hpRunsWithoutLoss: rows.filter(r => r.hpLoss === 0).length,
  spMismatches: rows.filter(r => r.activationMismatch || r.clockMismatch).length,
  repeatBuilds: rows.filter(r => r.clock).length,
  noModuleHighestRank: ['basic', 'skills'].map(group => {
    const subset = base.filter(row => !!row.slot === (group === 'skills'));
    return {
      group, slots: subset.length,
      timeline: Object.fromEntries([...new Set(subset.map(row => row.timeline))].map(key => [key, subset.filter(row => row.timeline === key).length])),
      varyingStacks: subset.filter(row => (row.stackStates ?? 0) > 1).length,
      multipleRates: subset.filter(row => row.rateCount > 1).length,
      unequalReleases: subset.filter(row => (row.releaseAmounts ?? 0) > 1).length,
      activationsOnly: subset.filter(row => row.timeline === 'excluded' && row.total != null).length,
      activationMismatch: subset.filter(row => row.activationMismatch).length,
      repeatClock: subset.filter(row => row.clock).length, clockMismatch: subset.filter(row => row.clockMismatch).length,
    };
  }),
};
writeFileSync(`${out}/summary.json`, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
