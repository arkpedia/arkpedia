// Run with: node --import tsx scripts/build/audit-dps-modules.ts <baseline ranks.jsonl> <output directory>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { talentOptions } from '../../lib/dps/baseTalents';
import { calculate, createBuild, initialTarget, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { moduleCondition, moduleData, moduleTalentCondition } from '../../lib/dps/modules';
import { inEnglish } from '../../lib/dps/strings';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { moduleReviews } from './dps-module-review';

const scope = {
  defensive: 'Defense, dodge, resistance, shields or other utility. No separate damage or healing credited for these effects.',
  recovery: 'Conditional recovery, regeneration or healing modifiers. Check the individual recovery trigger and recipient before assuming uptime.',
  utility: 'SP, DP, targeting or control. No automatic cycle change inferred from the upgrade.',
  ally: 'Requires a separately placed device or ally. External buffs excluded.',
  trigger: 'Conditional. Compare both states. This comparison does not infer actual trigger uptime or intervening stack counts.',
  event: 'Inspect secondary packets separately. Trigger frequency and recipient can be independent of the main action.',
  summon: 'Additional actor. Independent targeting, deployment, uptime or extra bodies are outside the primary action.',
  activation: 'Conditional state, resource, counter or transition not fully modeled.',
  partial: 'Additional conditions or secondary effects require independent checks. See the selected stage and action notes.',
  coefficient: 'Direct talent candidate. Only counts when active in the selected skill and conditions.',
};
const review = new Map(Object.entries(moduleReviews).flatMap(([category, names]) =>
  names.map(name => [name, category as keyof typeof scope] as const)));
const [baseline, out] = process.argv.slice(2);
assert(baseline && out, 'Provide the baseline ranks.jsonl and an output directory');
type Row = { id: string; name: string; slot: number; highest: boolean; coverage: string; rank: number };
const rows: Row[] = readFileSync(baseline, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  .filter((r: Row) => r.slot && r.coverage === 'partial');
const roster = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const byId = new Map(roster.map(p => [p.id, p]));
const skills = new Set<string>(), operators = new Set<string>(), modules = new Set<string>(), pairs = new Set<string>();
const detail: unknown[] = [], csv = [['ID', 'Name', 'Skill', 'Module', 'Level', 'Talent review', 'Trait condition',
  'Talent condition', 'P1 damage', 'P1 HPS', 'P1 injury', 'P1 interval', 'P1 events', 'Notes', 'Scope']];
let calculations = 0;
for (const row of rows) {
  const id = row.id.split('_').at(-1)!;
  const p = byId.get(id)!;
  const build = { ...createBuild(p, 1), rank: row.rank, skill: row.slot };
  skills.add(id + ':' + row.slot);
  for (const [index, mod] of [p.module, p.alternateModule, p.thirdModule].entries()) {
    if (!mod) continue;
    for (const stage of [1, 2, 3]) {
      const b = { ...build, stage, alternateModule: index === 1, thirdModule: index === 2 };
      const gear = moduleData(b);
      assert(gear, id + ' ' + mod.name);
      const key = id + ':' + gear.code;
      const category = review.get(key);
      assert(category, 'Missing review for ' + key);
      operators.add(id);
      modules.add(key);
      pairs.add(key + ':' + row.slot);
      const comparisons = [];
      for (const potential of [1, 6]) for (const active of [false, true]) {
        const result = calculate({
          ...b, potential, moduleActive: active, moduleTalentActive: active, traitActive: active,
          talentStacks: active ? 99 : undefined, talentHp: active ? 20 : undefined, talentSecondary: active,
          nearbyAllies: active ? 8 : 0, moduleRoll: active ? 'atk' : 'hp',
          damageCondition: active, healingTargetBelowHalf: active, distantHealingTarget: active,
          reedCinder: active, healingAtkStacks: active ? 5 : 0, strikeHp: active ? 15 : 100,
        }, { ...initialTarget, def: 400, res: 45, tier: 'Boss' });
        calculations++;
        const { damage, hps, injury, attackInterval, healingPerHeal, effects } = result;
        for (const amount of [damage, hps, injury, attackInterval, healingPerHeal, result.healing?.regeneration,
          result.atk, result.dps, ...effects.map(e => e.amount)]) {
          if (amount != null) assert(Number.isFinite(amount) && amount >= 0, key + ' ' + JSON.stringify(row));
        }
        if (row.highest) comparisons.push({
          potential, active, damage, hps, healingPerHeal, injury, attackInterval,
          events: effects.map(e => [inEnglish(e.label), e.amount, inEnglish(e.condition)]), notes: inEnglish(result.note),
        });
      }
      if (!row.highest) continue;
      const options = talentOptions(b, gear);
      const trait = inEnglish(moduleCondition(b));
      const talent = [moduleTalentCondition(b), options?.other, options?.stacks?.label, options?.hp?.label]
        .map(label => inEnglish(label)).filter(Boolean).join(' / ');
      const first = comparisons[0];
      const limitation = stage === 1 ? 'Stage 1. No stage 2 or 3 upgrades.' : scope[category];
      detail.push({ id, name: row.name, slot: row.slot, module: mod.name, stage, category, limitation, trait, talent,
        groups: gear.groups, tokens: gear.tokenStats, comparisons });
      csv.push([id, row.name, String(row.slot), mod.name, String(stage), category, trait, talent,
        ...[first.damage, first.hps, first.injury, first.attackInterval].map(v => v == null ? '' : String(v)),
        first.events.map(([label, amount]) => label + ' ' + amount).join(' / '), first.notes, limitation]);
    }
  }
}
const summary = { skills: skills.size, ranks: rows.length, withModule: operators.size, modules: modules.size,
  pairs: pairs.size, stages: detail.length, calculations };
mkdirSync(out, { recursive: true });
const save = (name: string, data: string) => writeFileSync(join(out, name), data + '\n');
save('modules.csv', csv.map(row => row.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\n'));
save('modules.jsonl', detail.map(item => JSON.stringify(item)).join('\n'));
save('module-summary.json', JSON.stringify(summary, null, 2));
console.log(summary);
