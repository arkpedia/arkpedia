// Audit the combat conditions on the calculator's frozen partial-skill cohort.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { combatOptions } from '../../components/dps/combatOptions';
import { DPS_TEXT } from '../../components/dps/strings';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damagePerActivation } from '../../lib/dps/damageTimeline';
import { healingMeasures } from '../../lib/dps/healing';
import { isProcAverage } from '../../lib/dps/randomProcs';
import { inEnglish } from '../../lib/dps/strings';
import { mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { formatMessage, SOURCE_LANGUAGE } from '../../lib/i18n/siteText';

type Row = {
  id: string; name: string; skill: string; skillId: string; slot: number; rank: number; highest: boolean;
  coverage: string; damage: number; dps: number | null; hps: number | null; injury: number; healingPerHeal: number | null;
};
const root = process.argv[2];
assert(root, 'Pass the report directory containing the historical mechanics-primary/ranks.jsonl');
const read = (file: string) => readFileSync(file, 'utf8');
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const baseline = join(root, 'mechanics-primary/ranks.jsonl');
const roster = 'public/dps-roster.json';
const hashes = { baseline: hash(baseline), roster: hash(roster), profiles: hash('config/dps-profiles.json') };
assert.equal(hashes.baseline, '065671fc451cd3784d333388ea77f9fc940f80334c430bd76dabf8ffece76cc3', 'Use the frozen ledger');
const profiles = mergeCalculatorProfiles(JSON.parse(read(roster)), archive.operators as unknown as Profile[]);
const byId = new Map(profiles.map(p => [p.id, p]));
const key = (row: Row) => row.id + ':' + row.slot;
const original: Row[] = read(baseline).trim().split('\n').map(line => JSON.parse(line));
const cohort = new Map(original.filter(r => r.slot && r.highest && r.coverage === 'partial').map(r => [key(r), r]));
assert.equal(cohort.size, 681);
const words: Parameters<typeof combatOptions>[1] = {
  word: inEnglish,
  t: (k, values) => formatMessage(DPS_TEXT.messages[k], values, SOURCE_LANGUAGE),
};
const counts = { skills: 0, ranks: 0, builds: 0, calculations: 0, changedRanks: 0, changedSkills: 0,
  withControls: 0, withScenario: 0, withAverages: 0, averageByDefault: 0, withModules: 0, partial: 0 };
const coverage: unknown[][] = [['Operator', 'ID', 'Slot', 'Skill', 'Rank', 'Coverage', 'Default changes',
  'Previous damage', 'Damage', 'Previous DPS', 'DPS', 'Previous HPS', 'HPS', 'Damage total', 'Healing total',
  'Module stages', 'Controls across builds', 'Scenario fields', 'Average by default', 'Any average', 'Notes and limits']];
const variants: unknown[][] = [['Operator', 'Slot', 'Module', 'Control', 'Choice', 'Damage', 'DPS', 'HPS',
  'Per heal', 'Injury', 'Damage total', 'Healing total', 'Elemental recovery total', 'Expected effects', 'Notes and limits']];
const ledger: string[] = [];
const seen = new Set<string>();
const axes = ['position', 'actors', 'contacts'] as const;
function measure(b: Build, context: string) {
  const r = calculate(b, initialTarget);
  assert(r.available && !r.custom && (r.coverage === 'partial' || r.coverage === 'reviewed'), context);
  const total = damagePerActivation(b, initialTarget, r);
  const heal = r.healing && healingMeasures(b, r.healing, 1);
  const amounts = { damage: r.damage, dps: r.dps, hps: r.hps, healingPerHeal: r.healingPerHeal, injury: r.injury,
    total, totalHealing: heal?.totalHealing ?? null, elemental: heal?.totalElementalRecovery ?? null };
  const values = [...Object.values(amounts), r.interval, r.damagePerHit, r.healing?.conditional?.amount,
    ...r.effects.map(e => e.amount), ...r.recoveryEffects.map(e => e.amount), ...Object.values(r.components)];
  for (const v of values) assert(v == null || Number.isFinite(v) && v >= 0, context + ' invalid amount ' + v);
  const averages = r.note.filter(isProcAverage);
  counts.calculations++;
  return { coverage: r.coverage, ...amounts, expected: inEnglish(averages), notes: inEnglish(r.note) };
}
function alternatives(control: ReturnType<typeof combatOptions>[number]) {
  if (control.kind === 'toggle') return [{ label: control.checked ? 'Off' : 'On', value: !control.checked }];
  if (control.kind === 'hp') return [control.min, control.max].map(value => ({ label: String(value), value }));
  assert(control.options.some(o => o.value === String(control.value)), control.label + ' invalid selection ' + control.value);
  return control.options.filter(o => o.value !== String(control.value)).map(o => ({ label: o.label, value: control.decode(o.value) }));
}

for (const row of original) {
  const highest = cohort.get(key(row));
  if (!highest) continue;
  const label = key(row) + ':' + row.rank;
  const p = byId.get(row.id.split('_').at(-1)!);
  const skill = p?.skills.find(s => s.slot === row.slot);
  assert(p && skill && skill.name === row.skill && highest.skillId === row.skillId && skill.ranks.length === highest.rank, label);
  assert(!seen.has(label), label);
  seen.add(label);
  const b = normalize({ ...createBuild(p, 1), stage: 0, skill: row.slot, rank: row.rank, trust: 100, potential: 1 });
  assert(b.skill === row.slot && b.rank === row.rank, label);
  const base = measure(b, label);
  const changed = (['damage', 'dps', 'hps', 'healingPerHeal', 'injury'] as const).filter(k =>
    base[k] == null || row[k] == null ? base[k] !== row[k] : Math.abs(base[k] - row[k]) > 1e-6);
  const builds = [{ build: b, module: 'None' }];
  for (const [index, mod] of [p.module, p.alternateModule, p.thirdModule].entries()) {
    if (!mod) continue;
    for (let stage = 1; stage <= mod.stages.length; stage++) {
      const build = normalize({ ...b, stage, alternateModule: index === 1, thirdModule: index === 2 });
      assert.equal(build.stage, stage, label);
      builds.push({ build, module: mod.name + ' ' + stage });
    }
  }
  const labels = new Set<string>();
  const scenarios = new Set<string>();
  let averaged = false;
  const before = counts.calculations - 1;
  for (const { build, module } of builds) {
    const context = label + ' ' + module;
    const controls = combatOptions(build, words);
    const fields = new Set(controls.map(c => c.field));
    assert.equal(fields.size, controls.length, context + ' repeated field');
    for (const field of axes) {
      if (!fields.has(field)) continue;
      scenarios.add(field);
      for (const invalid of [-1, .5, 1000, NaN]) assert.equal(normalize({ ...build, [field]: invalid })[field], 0, context + ' ' + field);
    }
    function record(name: string, choice: string, result: ReturnType<typeof measure>) {
      if (result.expected) averaged = true;
      if (row.highest) variants.push([row.name, row.slot, module, name, choice, result.damage, result.dps, result.hps,
        result.healingPerHeal, result.injury, result.total, result.totalHealing, result.elemental, result.expected, result.notes]);
    }
    record('Default', controls.map(c => c.summary).filter(Boolean).join(' · '), build === b ? base : measure(build, context));
    for (const control of controls) {
      labels.add(control.label);
      for (const { value, label: choice } of alternatives(control)) {
        const alt = normalize({ ...build, [control.field]: value });
        assert.equal(alt[control.field], value, context + ' ' + control.field);
        record(control.label, choice, measure(alt, context + ' ' + control.label + ' ' + choice));
      }
    }
    counts.builds++;
  }
  ledger.push(JSON.stringify({ id: row.id, slot: row.slot, rank: row.rank, skillId: row.skillId, changed, ...base,
    controls: [...labels], scenarios: [...scenarios], averaged, builds: builds.length, calculations: counts.calculations - before }));
  counts.ranks++;
  if (changed.length) counts.changedRanks++;
  if (!row.highest) continue;
  counts.skills++;
  if (base.coverage === 'partial') counts.partial++;
  if (changed.length) counts.changedSkills++;
  if (labels.size) counts.withControls++;
  if (scenarios.size) counts.withScenario++;
  if (averaged) counts.withAverages++;
  if (base.expected) counts.averageByDefault++;
  if (builds.length > 1) counts.withModules++;
  coverage.push([row.name, row.id, row.slot, row.skill, row.rank, base.coverage, changed.join(', '),
    row.damage, base.damage, row.dps, base.dps, row.hps, base.hps, base.total, base.totalHealing,
    builds.length - 1, [...labels].join(' / '), [...scenarios].join(' / '), base.expected, averaged, base.notes]);
}
assert.equal(counts.skills, 681);
assert.equal(counts.ranks, 6804);
assert.equal(counts.ranks, [...cohort.values()].reduce((n, r) => n + r.rank, 0));
const out = join(root, 'scenarios');
mkdirSync(out, { recursive: true });
const save = (file: string, body: string) => writeFileSync(join(out, file), body + '\n');
const csv = (data: unknown[][]) => data.map(row => row.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(',')).join('\n');
save('coverage.csv', csv(coverage));
save('variants.csv', csv(variants));
save('ranks.jsonl', ledger.join('\n'));
save('summary.json', JSON.stringify({ hashes, counts, target: initialTarget }, null, 2));
save('README.md', [
  '# DPS combat conditions', '',
  'Open [coverage.csv](coverage.csv) for all ' + counts.skills + ' previously partial skills. Default values changed for ' +
    counts.changedSkills + ' at maximum rank. ' + counts.partial + ' remain partial estimates.',
  '',
  'At maximum rank, ' + counts.withControls + ' skills offer combat controls on at least one build, including ' +
    counts.withScenario + ' with position, actor or contact choices. ' + counts.withAverages + ' have expected-value cues in at least one case, ' +
    counts.averageByDefault + ' by default. Categories overlap and include previously implemented effects.',
  '',
  'See [variants.csv](variants.csv) for each maximum-rank outcome and its model notes. Blank amounts mean unavailable or inapplicable. ' +
    'Each row changes one control at a time from the defaults for its module stage. A proc may affect a secondary event or an activation total alone.',
  '',
  'The [rank ledger](ranks.jsonl) covers ' + counts.ranks + ' ranks and ' + counts.builds + ' builds, including each standard module stage. ' +
    'The [summary](summary.json) records inputs and ' + counts.calculations + ' checks at max promotion and level, P1, 100% trust, one target ' +
    'at 400 DEF and 20 RES, and one injured ally. Baseline changes compare no-module damage, DPS, HPS, healing per heal and Injury.',
  '',
  'Checks cover selection bounds, eligibility and finite nonnegative outputs. They cannot verify real placement, uptime, movement or individual random outcomes. ' +
    'See docs/development/dps-audit.md for the command and scope.',
].join('\n'));
console.log(counts);
