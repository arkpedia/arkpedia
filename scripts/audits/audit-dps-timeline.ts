// Run from repo root after data:pull and roster generation. See docs/development/dps-timeline.md.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { attackReview } from './dps-attack-review';
import { castReview } from './dps-cast-review';
import { stanceReview } from './dps-stance-review';
import { reviewUnmodeled, unmodeledReview } from './dps-unmodeled-review';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, openingWindow, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { scenarioOptions } from '../../lib/dps/scenarios';
import { DPS_MODEL_TEXT } from '../../lib/dps/strings';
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
  const incoming = model?.ramp?.reactive && highest
    ? simulateEnemyHp({ build: b, target, maxHp, activation: 0, duration: end, hitInterval: 2 }) : null;
  if (model?.ramp?.reactive && highest)
    assert(incoming?.points.every(point => Number.isFinite(point.hp)), [p.id, slot, rank, stage].join('/'));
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
    highest, coverage: active.coverage, manualTrigger: model?.ramp?.manualTrigger,
    timeline: !active.available ? 'unmodeled' : !active.damage ? 'no-damage' : !model ? 'excluded'
      : !slot ? 'basic' : model.skill ? 'duration' : model.opening ? 'opening' : 'deployment',
    timing: active.timing?.kind ?? null, snapshot: !!skill?.archive?.actions[rank - 1]?.snapshot,
    total, stackStates: steps && distinct(steps.map(step => step.stacks)), rateCount: distinct(rates), releaseCount: releases?.length, releaseAmounts: releases && distinct(releases.map(r => r.damage)),
    hpWindow: hp ? end : undefined, hpLoss: hp && maxHp - hp.points.at(-1)!.hp,
    hpLossWithIncoming: incoming && maxHp - incoming.points.at(-1)!.hp,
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
const utility = reviewUnmodeled(profiles, rows, multiple);
write('unmodeled-basic', utility.probes);
writeFileSync(out + '/unmodeled.md', utility.markdown);
if (process.argv.includes('--write-unmodeled-review'))
  writeFileSync('docs/development/dps-unmodeled-review.md', utility.markdown);
console.log(utility.totals);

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
  reactiveHpRuns: rows.filter(r => r.hpLossWithIncoming !== null).length,
  reactiveHpRunsWithoutLoss: rows.filter(r => r.hpLossWithIncoming === 0).length,
  hpLossOnlyWithIncoming: rows.filter(r => r.hpLoss === 0 && r.hpLossWithIncoming).length,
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

// An exclusion is a priced damage action with no timeline. Unavailable
// actions have no price, so never infer that all of them deal damage.
type Probe = ReturnType<typeof probe>;
const byId = new Map(profiles.map(p => [p.id, p]));
// Bind the three independent reviews to the exact #446 priced exclusions.
// Digest of sorted id:slot lines (no trailing newline) at ed8997283.
const reviewed = new Map([...Object.entries(attackReview), ...Object.entries(castReview), ...Object.entries(stanceReview)]);
assert.deepEqual([attackReview, castReview, stanceReview].map(set => Object.keys(set).length), [95, 77, 53]);
assert.equal(reviewed.size, 225);
assert.equal(createHash('sha256').update([...reviewed.keys()].sort().join('\n')).digest('hex'),
  '7c1d6005311978c0677e03019f7e2a906a945f3478669e63a4e20d65286ebb46');
const reviewedRows = base.filter(r => reviewed.has(r.id + ':' + r.slot));
assert.equal(reviewedRows.length, reviewed.size);
const decisions = reviewedRows.map(r => {
  const id = r.id + ':' + r.slot;
  const [verdict, scope] = reviewed.get(id)!;
  assert.equal(verdict === 'modeled', r.hpLoss !== null, id + ' changed since review');
  const kind = verdict === 'model' ? 'Needs model' : verdict === 'input' ? 'Needs input' : r.manualTrigger ? 'One trigger' : 'Timeline';
  const name = byId.get(r.id)!.skills.find(s => s.slot === r.slot)!.name;
  const cells = [id, r.name, 'S' + r.slot + ' · ' + name, kind, scope].map(cell => cell.replaceAll('|', '&#124;').replace(/\s+/g, ' '));
  return { kind, line: '| ' + cells.join(' | ') + ' |' };
});
const totals = ['Timeline', 'One trigger', 'Needs input', 'Needs model']
  .map(kind => kind + ' ' + decisions.filter(d => d.kind === kind).length);
writeFileSync(out + '/review.md', [
  '# Review of 225 previously excluded damage skills', '',
  'Baseline ed8997283 (#446), highest skill rank without a module, default conditions. ' +
  'One trigger places an eligible event at the chosen time. It does not simulate normal attacks, placement, SP or a rotation.',
  '', totals.join(' · '), '',
  '| ID and slot | Operator | Skill | Status | Scope or missing requirement |',
  '| --- | --- | --- | --- | --- |', ...decisions.map(d => d.line), '',
].join('\n'));
console.log(totals.join(' · '));

function reason(row: Probe, p: Profile) {
  const decision = reviewed.get(row.id + ':' + row.slot);
  if (decision && decision[0] !== 'modeled') return decision[1];
  const skill = p.skills.find(s => s.slot === row.slot);
  if (row.timeline === 'unmodeled') {
    if (skill) return 'Utility skill without a modeled action. ' + unmodeledReview[row.id + ':' + row.slot][1];
    if (p.subclass === 'Hunter') return 'No supported Basic magazine clock.';
    return 'No ordinary attack in the calculator profile.';
  }
  const b = normalize({ ...createBuild(p, 1), skill: row.slot, rank: row.rank, stage: 0 });
  const active = calculate(b, target);
  const plan = active.timing;
  // Follow the exclusion checks in damageTimeline. Prefer the archive's
  // own description of what a snapshot can price over a generic category.
  if (active.effects.some(e => 'key' in e.label && e.label.key.startsWith('companion.') && e.activation))
    return 'Companion and operator attacks require separate clocks.';
  if (skill?.token || b.plotSummon) return 'Summon damage needs its own attack clock.';
  if (active.hps !== null && p.subclass !== 'Incantation Medic') return 'Mixed healing and damage.';
  if (p.subclass === 'Hunter') return 'Magazine and activation effects lack a shared clock.';
  if (plan?.kind === 'trigger' || active.damageUnit === 'trigger') return 'Damage per trigger. Trigger times are unknown.';
  if (plan?.kind === 'ammo') return 'No live magazine schedule for this skill.';
  if (plan?.kind === 'variable' || plan?.releases) return 'Variable release schedule without a live model.';
  if (p.subclass === 'Liberator') return 'Liberator ATK charge between skills.';
  if (p.subclass === 'Soloblade') return 'Soloblade HP-dependent attack timing.';
  const action = skill?.archive?.actions[row.rank - 1];
  if (action?.snapshot) {
    const scope = action.scope && DPS_MODEL_TEXT.messages[action.scope];
    return scope && !scope.includes('{') ? 'Snapshot. ' + scope : 'Snapshot only. No continuous attack schedule.';
  }
  if (skill?.ranks[row.rank - 1].downtime) return 'Post-skill downtime.';
  switch (row.id + ':' + row.slot) {
    case 'absin:2': return 'Can only attack enemies at or below half HP.';
    case 'nearl2:2': return 'Automatic retreat after the skill.';
    case 'ghost2:2': return 'Defeated at skill end.';
    case 'surtr:3': return 'HP drain determines the end of the skill.';
    case 'bgsnow:1': return 'Unlimited duration with chance-based attacks.';
  }
  return active.interval ? 'No supported duration for the attack window.'
    : 'Damage per ' + active.damageUnit + ' without a supported release schedule.';
}

const gaps = base.filter(r => r.timeline === 'excluded' || r.timeline === 'unmodeled')
  .sort((a, b) => a.name.localeCompare(b.name, 'en') || a.slot - b.slot);
const unavailable = gaps.filter(r => r.timeline === 'unmodeled');
const priced = gaps.filter(r => r.timeline === 'excluded');
const unlocks = new Map<string, Map<string, number>>();
for (const r of rows) {
  if (!r.highest || !r.stage || !r.module || r.hpLoss === null) continue;
  const key = r.id + ':' + r.slot;
  const levels = unlocks.get(key) ?? new Map<string, number>();
  levels.set(r.module, Math.min(levels.get(r.module) ?? Infinity, r.stage));
  unlocks.set(key, levels);
}
function table(title: string, subset: Probe[]) {
  const result = [
    '## ' + title + ' (' + subset.length + ')', '',
    '| Operator | Slot | Action | Reason | Timeline available with |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const r of subset) {
    const p = byId.get(r.id)!;
    const modules = [...(unlocks.get(r.id + ':' + r.slot) ?? [])].map(([name, level]) => name + ' Lv ' + level);
    const cells = [r.name, r.slot ? 'S' + r.slot : 'Basic', p.skills.find(s => s.slot === r.slot)?.name ?? '—',
      reason(r, p), modules.join(', ') || '—'];
    result.push('| ' + cells.map(text => text.replaceAll('|', '&#124;').replace(/\s+/g, ' ')).join(' | ') + ' |');
  }
  return result.join('\n');
}
writeFileSync(out + '/gaps.md', [
  '# Damage Timeline gaps',
  'Highest rank, no module, default conditions, one enemy with 400 DEF and 20 RES. The module column lists the first tested level that enables Timeline.',
  priced.length + ' damaging actions across ' + new Set(priced.map(r => r.id)).size + ' operators lack a Timeline. '
    + 'Healing-only and zero-damage results are omitted. Unavailable actions are listed separately and do not count as missing damage.',
  table('Damaging actions without Timeline', priced),
  table('Unavailable or unmodeled skills', unavailable.filter(r => r.slot)),
  table('Unavailable or unmodeled basic attacks', unavailable.filter(r => !r.slot)),
].join('\n\n') + '\n');

// Search every rank, trait, talent and module stage, then probe the
// highest-rank default action. A source match is not a claim that the
// default action actually consumes ammo or uses the matching talent.
const ammunition = /\bammo\b|ammunition|\breload|bullets?|dragon arrows?|弹药|弩箭|装填/i;
const reactive = /counter.?attack|is attacked|when attacked|when hit\b|attack taken|(?:taking|receiv(?:e[sd]?|ing)) (?:damage|.{0,15}attack)|(?:targets|enemies) (?:that|who) attack|attacker|retaliat|reflects? |受到攻击|反击/i;
const labels = ['Ammo and reloads', 'Liberators', 'Soloblades', 'Summoners', 'Tokens and actors', 'Incoming hits and triggers', 'Projectile mentions without a magazine'];
const reports = labels.map(() => [] as string[]);
const limits: Record<string, string> = {
  ash: 'Solo Stun on activation. Later magazines lose one round.',
  aurora: 'Cold and Freeze on a susceptible enemy, no allied freeze.',
  chen2: 'No random ammo savings. Sticky field uses the selected ground condition.',
  angel2: 'Selected shots or expected bombardments. No manual discharge, delivery or ally simulation.',
  excu2: 'Expected talent strikes. No dodge refills or extra SP from random strikes.',
  rmixer: 'No allied reloads. S2 assumes no lethal hit. S3 needs incoming attacks.',
  ray: 'One target, no kill refunds. Timed Sandbeast returns are excluded.',
  snhunt: 'Cloudbeast follows activation by 0.1 s. S2 uses one stored cast.',
  wisdel: 'Aftershocks grouped on release. Independent Shadows are separate.',
  veen: 'Selected attack state without changing stored charges mid-cast.',
  lemuen: 'S2 uses ordinary or full-aim shots. S3 assumes repeat locks on one stationary enemy.',
  toddi: 'S2 explosion after 1.5 s on a surviving target.',
  jesca2: 'No shield deployment event.',
  blaze2: 'No ammo refunds from external elemental bursts.',
  ela: 'No independent mine placements.',
  clemnt: 'Ammo use requires an external Corrosion burst.',
  'mcnist:2': 'Barrier destruction times are unknown.',
  'wang:3': 'Manual stone placements and stone triggers are unknown.',
  'ling:3': 'Summon aura only. No ordinary Thunderer or owner attack.',
  'mgllan:2': 'Deployed drones only. Recall at skill end.',
  'mgllan:3': 'Deployed drones only. Recall at skill end.',
  'otter:2': 'One detonation. No auto-redeployment.',
  'blkngt:1': 'Starts at the selected wake-up event.',
  'blkngt:2': 'One charge against sleeping enemies.',
  'vigil:1': 'Selected Wolf Shadow count held fixed.',
  'vigil:2': 'Selected Wolf Shadow count. One empowered attack.',
  'lumen:3': 'Healing only. Status removals determine ammo use.',
};
const indexed = new Map(evidence.map(o => [o.id, o.sources]));
for (const r of [...base].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.slot - b.slot)) {
  const p = byId.get(r.id)!;
  const skill = p.skills.find(s => s.slot === r.slot);
  const rank = skill?.ranks[r.rank - 1];
  const branch = p.subclass ?? p.branch;
  const b = normalize({ ...createBuild(p, 1), skill: r.slot, rank: r.rank, stage: 0 });
  const active = calculate(b, target);
  const model = damageTimeline(b, target, active);
  const live = model?.ramp;
  const texts = indexed.get(r.id)!.filter(x => !/^S\d+\./.test(x.source) || x.source.startsWith('S' + r.slot + '.'));
  const actor = !!skill?.token || rank?.token_case || scenarioOptions(b).some(o => o.field === 'actors')
    || active.effects.some(e => 'key' in e.label && e.label.key.startsWith('companion.'));
  const key = r.id + ':' + r.slot;
  const projectile = key === 'radian:2' || key === 'phenxi:2';
  const groups = [live?.ammoCap || r.timing === 'ammo' || !projectile && texts.some(x => ammunition.test(x.text)),
    branch === 'Liberator', branch === 'Soloblade', branch === 'Summoner', actor,
    live?.reactive || r.timing === 'trigger' || r.clock === 'hit' || texts.some(x => reactive.test(x.text)), projectile];
  const types = [live?.summon && 'summon only', live?.ammoCap && 'ammo ' + live.ammoCap, live?.reactive && 'incoming hit',
    live?.idleCharge && 'charge', live?.self && 'own HP', live?.cap && 'stacks', live?.delayed && 'delayed hit',
    (live?.finishDamage || live?.finishSequence) && 'closing hit', model?.skill?.releases && 'scheduled hits',
    live && 'attack clock'].filter(Boolean);
  const status = model ? r.timeline + ' · ' + (types.join(', ') || 'baseline only') : r.timeline;
  const note = projectile ? 'Projectile description only, no ammo stock.' : limits[key] ?? limits[r.id];
  const reactiveNote = groups[5] && !live?.reactive ? 'Incoming-hit candidate. No live reaction assumed.' : undefined;
  const cells = [r.name, r.slot ? 'S' + r.slot : 'Basic', skill?.name ?? '—', status,
    !model ? note ?? (r.timeline === 'no-damage' ? 'No enemy damage in this build.' : reason(r, p))
      : (r.slot && note) || reactiveNote || (live?.reactive ? 'Needs incoming hits.' : actor ? 'Selected source only. Check actor conditions.' :
        live?.ammoCap ? 'No external refills or early cancellation.' : 'Default build only.')];
  groups.forEach((include, i) => {
    if (include) reports[i].push('| ' + cells.map(s => s.replaceAll('|', '&#124;').replace(/\s+/g, ' ')).join(' | ') + ' |');
  });
}
writeFileSync(out + '/mechanics.md', [
  '# Damage Timeline mechanics review',
  'Highest rank, no module, default conditions, one enemy. Source mentions across all ranks and modules are candidates only. Operator-wide mentions include Basic and every skill. Categories overlap. A Timeline entry identifies the modeled clock, without certifying full mechanic coverage.',
  ...labels.map((label, i) => [
    '## ' + label + ' (' + reports[i].length + ')', '',
    '| Operator | Slot | Action | Timeline | Scope or limitation |',
    '| --- | --- | --- | --- | --- |', ...reports[i],
  ].join('\n')),
].join('\n\n') + '\n');
