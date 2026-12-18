// Usage: node --import tsx scripts/audits/audit-dps-gaps.ts REPORT_ROOT /tmp/dps-tools-pinned
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { followUp, moduleGaps, recovery, review } from './dps-gap-review';

const [root, pinned] = process.argv.slice(2);
assert(root && pinned, 'Supply the report root containing scenarios/ and the pinned EN/CN data directory');
const out = join(root, 'gaps');
const hashes: Record<string, string> = {};
function read(path: string, expected?: string) {
  const contents = readFileSync(path, 'utf8');
  hashes[path] = createHash('sha256').update(contents).digest('hex');
  if (expected) assert.equal(hashes[path], expected, path);
  return contents;
}
function rows<T>(file: string, digest: string): T[] {
  return read(join(root, 'scenarios', file + '.jsonl'), digest).trim().split('\n').map(line => JSON.parse(line));
}
function csv(data: unknown[][]) {
  return data.map(row => row.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(',')).join('\n') + '\n';
}
type Rank = { id: string; skillId: string; slot: number; rank: number; notes: string; controls: string[] };
type Skill = Rank & { name: string; region: 'en' | 'cn'; highest: boolean; skill: string; coverage: string };
type Mod = { id: string; slot: number; module: string; stage: number; category: string; limitation: string; groups: unknown[] };
const key = (r: Rank) => r.id.split('_').at(-1) + ':' + r.slot;
const all = rows<Skill>('mechanics-primary/ranks', '3e56dc7598b6e456e821331054991aa62ebd50c5942a82ad9deb4ad8b77f487d');
const cohort = new Map(all.filter(r => r.slot && r.highest && r.coverage === 'partial').map(r => [key(r), r]));
const baseline = rows<Actual>('ranks', '4780dd89a10c4aa0a6aacfba85a8e6deacd7367babece0e2aaa817d6d99c0e70');
const mods = rows<Mod>('modules/modules', 'c359180902501a845aaac3cedf28eda86c275f305e2e40f6f77be62174610a68');
assert.equal(cohort.size, 681);
assert.equal(baseline.length, 6804);
const decisions = new Map<string, { scope: string; reason: string }>();
for (const [scope, reason, ids] of review) for (const id of ids.split(' ')) {
  assert(cohort.has(id) && !decisions.has(id), id);
  decisions.set(id, { scope, reason });
}
assert.equal(decisions.size, cohort.size);
for (const [, ids] of recovery) for (const id of ids.split(' ')) assert(cohort.has(id), id);
const source = (region: string) => {
  const table = (name: string) => JSON.parse(read(join(pinned, region, name + '_table.json')));
  return { skills: table('skill'), chars: { ...table('character'), ...table('char_patch').patchChars } };
};
const tables = { en: source('en'), cn: source('cn') };
type Actual = Rank & { damage: number; dps: number | null; hps: number | null; total: number | null; totalHealing: number | null };
type Details = Actual & { effects: { label: string; amount: number; included: boolean }[]; extras: { kind: string; amount: number; note: string }[] };
const current = <T,>(name: string): T[] => read(join(out, name + '.jsonl')).trim().split('\n').map(s => JSON.parse(s));
const index = <T extends Rank>(rows: T[]) => new Map(rows.map(row => [key(row) + ':' + row.rank, row]));
const scenarios = index(current<Actual>('checks/scenarios/ranks'));
const mechanics = index(current<Details>('runtime/mechanics/ranks'));
const moduleId = (m: Mod) => [m.id, m.slot, m.module, m.stage].join(':');
const equipped = new Map(current<Mod>('runtime/modules/modules').map(m => [moduleId(m), m]));
const resolution = new Map<string, { outcome: string; reason: string }>();
for (const [outcome, reasonIds, reason] of followUp) for (const id of reasonIds.split(' ')) {
  assert(cohort.has(id) && !resolution.has(id), id);
  resolution.set(id, { outcome, reason });
}
const subsequent: string[] = [];
const after: Record<string, number> = {};
const remaining: string[] = [];
const reclassified: Record<string, string> = {};
const revised: Record<string, number> = {};
const ledger: string[] = [];
const evidence: unknown[][] = [['Key', 'Module', 'Stage', 'Review category', 'Known issue', 'Original scope', 'Fields', 'Current scope', 'Current fields']];
const coverage: unknown[][] = [['Key', 'Operator', 'Skill ID', 'Skill', 'Region', 'Branch', 'Before', 'Revised baseline', 'After', 'Resolution or residual issue', 'Subsequent finding', 'Findings',
  'HP costs or barriers', 'Module findings', 'Module stages', 'Controls across builds', 'Evidence', 'Current controls across builds', 'Current evidence', 'Other damage events', 'Recovery and costs', 'Skill text', 'Talent text']];
const counts: Record<string, number> = {};
const seen = new Set<string>();
const clean = (s: string | null) => s?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
for (const row of baseline) {
  const id = key(row), decision = decisions.get(id), skill = cohort.get(id);
  const tag = id + ':' + row.rank;
  assert(decision && skill && skill.skillId === row.skillId && row.rank <= skill.rank && !seen.has(tag), tag);
  seen.add(tag);
  const source = tables[skill.region];
  const raw = source.skills[row.skillId].levels[row.rank - 1];
  const actor = source.chars[row.id];
  assert(raw && actor, tag);
  const currentRow = scenarios.get(tag), details = mechanics.get(tag);
  assert(currentRow?.skillId === row.skillId && details?.skillId === row.skillId, tag);
  assert(Math.abs(currentRow.damage - details.damage) < 1e-6, tag + ' refresh both audits');
  const { effects, extras } = details;
  for (const e of [...effects, ...extras]) assert(Number.isFinite(e.amount) && e.amount >= 0, tag);
  ledger.push(JSON.stringify({ key: id, region: skill.region, before: row, after: currentRow, effects, extras,
    raw: raw.blackboard, duration: raw.duration }));
  if (row.rank !== skill.rank) continue;
  const stages = mods.filter(m => m.id + ':' + m.slot === id);
  const limitations = new Set<string>();
  for (const m of stages) {
    const gap = moduleGaps[m.id + ':' + m.module];
    if (gap && (m.module.startsWith('FUN-') || m.stage > 1)) limitations.add(m.module + ' ' + gap);
    const now = equipped.get(moduleId(m));
    assert(now, moduleId(m));
    evidence.push([id, m.module, m.stage, m.category, limitations.has(m.module + ' ' + gap) ? gap : '', m.limitation, JSON.stringify(m.groups), now.limitation, JSON.stringify(now.groups)]);
  }
  const findings = recovery.filter(([, ids]) => ids.split(' ').includes(id));
  const healing = findings.filter(([type]) => type === 'recovery').map(([, , why]) => why);
  const hp = findings.filter(([type]) => type !== 'recovery').map(([, , why]) => why);
  const status = decision.scope === 'missing' || healing.length ? 'missing' : limitations.size ? 'module only' :
    decision.scope === 'uncertain' ? 'uncertain' : hp.length ? 'cost or barrier only' : decision.scope;
  const reviewed = resolution.get(id);
  if (id === 'ray:2') assert(currentRow.controls.includes('Hits in Sandbeast area'), tag);
  if (id === 'leizi2:2') assert(currentRow.controls.includes('Ground tiles in range'), tag);
  if (id === 'amiya2:2') assert(currentRow.controls.includes('Kills in the opening slashes'), tag);
  if (id === 'halo2:1') assert(currentRow.notes.includes('1.7 tiles'), tag);
  if (id === 'greyy2:2') {
    assert.equal(currentRow.damage, row.damage);
    assert(!currentRow.notes.includes('half-strength aftershock'));
  }
  const later = !!reviewed && ['action', 'encounter'].includes(status);
  if (later) subsequent.push(id);
  if (decision.scope === 'missing' || decision.scope === 'uncertain') assert(reviewed, id);
  for (const [type] of findings) {
    if (type === 'recovery') assert(extras.length, tag);
    else assert(extras.some(e => e.kind === (type === 'cost' ? 'drain' : 'barrier')), tag);
  }
  const outcome = reviewed?.outcome ?? (findings.length ? 'event' : status);
  const reason = reviewed?.reason ?? (findings.length ? extras.map(e => e.note).join(' ') :
    decision.reason || currentRow.notes);
  if (outcome === 'state' && id !== 'halo:1') assert(currentRow.controls.length > 0, tag);
  if (outcome === 'event' && id !== 'greyy2:2' && id !== 'ray:2') assert(effects.length + extras.length > 0, tag);
  if (outcome === 'window') assert(currentRow.total != null, tag);
  const classification = outcome === 'wording' ? 'wording' : id === 'mortis:2' ? 'cost or barrier only'
    : later || status === 'uncertain' ? 'missing' : status;
  if (status === 'uncertain') reclassified[id] = classification;
  revised[classification] = (revised[classification] ?? 0) + 1;
  if (outcome === 'remaining') remaining.push(id);
  after[outcome] = (after[outcome] ?? 0) + 1;
  counts[status] = (counts[status] ?? 0) + 1;
  const talents = actor.talents?.map((t: { candidates: { description: string }[] }) => clean(t.candidates?.at(-1)?.description ?? '')).join(' / ');
  coverage.push([id, skill.name, skill.skillId, skill.skill, skill.region, actor.subProfessionId, status, classification, outcome, reason, later,
    [decision.reason, ...healing].filter(Boolean).join(' | '), hp.join(' | '), [...limitations].join(' | '), stages.length,
    row.controls.join(' | '), row.notes, currentRow.controls.join(' | '), currentRow.notes,
    effects.map(e => e.label + ' ' + e.amount + (e.included ? ' included' : ' separate')).join(' | '),
    extras.map(e => e.note).join(' | '), clean(raw.description), talents]);
}
assert.equal(coverage.length - 1, cohort.size);
assert.equal(scenarios.size, seen.size);
assert.equal(evidence.length - 1, 2577);
const variantsFile = join(out, 'checks/scenarios/variants.csv');
read(variantsFile);
const audit = JSON.parse(read(join(out, 'checks/scenarios/summary.json'))).counts;
assert.equal(audit.ranks, seen.size);
mkdirSync(out, { recursive: true });
const summary = { skills: cohort.size, ranks: ledger.length, moduleStages: evidence.length - 1, counts, revised, reclassified, after, subsequent, remaining, audit, hashes };
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
writeFileSync(join(out, 'coverage.csv'), csv(coverage));
writeFileSync(join(out, 'modules.csv'), csv(evidence));
writeFileSync(join(out, 'ranks.jsonl'), ledger.join('\n') + '\n');
const table = (totals: Record<string, number>) =>
  Object.entries(totals).map(([name, n]) => '| ' + name + ' | ' + n + ' |').join('\n');
writeFileSync(join(out, 'README.md'), `# DPS mechanics review

The cohort is fixed to 681 formerly partial skills. An operator with several skills appears several times. The unit is one skill, even when multiple issues affect it.

## First review

| Disposition | Skills |
| --- | ---: |
${table(counts)}

Missing means a specific damage or recovery mechanic was absent or inconsistent. HP costs and barriers are counted separately unless they overlapped another gap. Uncertain rows needed a closer reading. Encounter rows had a calculation under specified conditions. Action rows had a baseline attack, heal or cast. Neither category certifies complete in-game behavior.

Follow-up review identified ${subsequent.length} additional cases in the initial encounter or action groups (${subsequent.join(', ')}). See the subsequent finding column for their specific changes.

## Revised baseline

| Finding | Skills |
| --- | ---: |
${table(revised)}

Of the seven initially uncertain skills, five had additional damage or healing mechanics (Ch’en the Dawnstreak S1, Iana S2, Mechanist S1, Nasti S3 and Swire the Elegant Wit S2). Wakaba Mutsumi S2 needed a self-hit cost and Necrosis buildup. Greyy the Lightningbearer S2 already calculated a single Arts pulse correctly. It needed a wording correction only.

The revised total includes the four later discoveries. The damage or healing count includes missing alternatives even where the default amount was already reasonable. The cost and barrier group includes only cases with no other damage or recovery omission identified.

## Reconciled scope

| Disposition | Skills |
| --- | ---: |
${table(after)}

The two-target return bounce and optional split or theft scenarios are covered by scripts/tests/test-dps-timing.ts. Window means the reviewed component enters the activation calculation. State means a chosen or assumed scenario determines the result. Event means an amount per trigger or an isolated attack is available. It may be excluded from sustained rates and totals. These categories describe the issue reviewed. Costs, barriers, extra effects and limitations can coexist. Wording marks an explanation-only correction. Unchanged encounter and action entries retain their original scope.

${remaining.length ? 'Still missing in the supplied runtime evidence — ' + remaining.join(', ') + '.' : 'No reviewed omission remains open in this ledger.'} These are estimates. Contact duration, starting stacks, target sequence, attack readiness, actor placement and independent triggers can change a real encounter. Charge, SP and release timing assumptions require separate verification against observed gameplay.

## Evidence

- [Skill decisions](coverage.csv) pairs each keyed judgment with the skill and talent text, prior and current notes, control labels across builds, and separate effect amounts. Controls from different builds may be mutually exclusive.
- [All ranks](ranks.jsonl) joins ${ledger.length} rank calculations by skill ID, slot and rank to pinned source operands, effects and HP adjustments. Amounts are the default build at each rank.
- [Module scope](modules.csv) gives ${evidence.length - 1} skill and module stages. The module issue column records identified original omissions. No separate module-only issue was established. Blank does not certify every possible module interaction.
- [Scenario choices](checks/scenarios/variants.csv) contains highest-rank alternatives. The [scenario audit](checks/scenarios/summary.json) evaluated ${audit.calculations} builds and choices across ranks. Choices are varied independently, without attempting every combination.
- [Input fingerprints](summary.json) identify the frozen reports, refreshed outputs and pinned English and Chinese tables. Classifications are manually keyed in dps-gap-review.ts. The script checks joins, cohort coverage, event and numeric presence, and consistency across audits. A changed number alone does not establish correctness.

Refresh the mechanics, module and scenario reports first. From the worktree, run the following to regenerate this reconciliation.

    node --import tsx scripts/audits/audit-dps-gaps.ts ${root} ${pinned}
`);
console.log({ counts, revised, reclassified, after, subsequent, remaining });
