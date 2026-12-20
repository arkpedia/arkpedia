import assert from 'node:assert/strict';
import test from 'node:test';
import opening from '../../data/stronghold-opening.json';
import { packPageProps, restorePageProps, unpackPageProps } from '../../lib/content/pageRows';
import { alliancesForPicker, strongholdData } from '../../lib/gamemodes/stronghold';
import { COPIERS, openingFor, type OpeningBand } from '../../lib/gamemodes/strongholdOpening';
import {
  packStrongholdCompanion, packStrongholdGuide, restoreStrongholdGuide, restoreStrongholdPage, type StrongholdCompanionProps,
} from '../../lib/gamemodes/strongholdPage';
import { buildableAlliances, byTier } from '../../lib/gamemodes/strongholdPlaybook';
import { operatorFunds } from '../../lib/gamemodes/strongholdPrice';

const data = strongholdData();
const picker = alliancesForPicker(data);
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function companionChoices({ data, picker }: StrongholdCompanionProps) {
  return {
    tiers: data.tiers,
    operators: data.operators.slice().sort(byTier).map(op => [
      op.operator, op.tier, op.icon, op.alliances, op.base_attribute, op.promoted_attribute,
      op.stacks, op.stacks_promoted, COPIERS.map(c => c.reads(op)),
    ]),
    alliances: data.alliances.map(a => [a.alliance, a.alliance_type, a.milestones]),
    picker: buildableAlliances(picker).map(a => [a.alliance, a.alliance_type, a.operators_to_activate, a.effect, a.icon]),
    bosses: data.bosses.map(b => [b.name, b.icon, b.hidden, b.hp, b.slug]),
    pools: data.enemyGroups.map(g => [g.group, g.icon]),
    items: data.items.map(i => [i.name, i.icon]),
    strategies: data.strategies.map(s => [s.leader, s.icon, s.effect]),
  };
}

test('the guide keeps its search, facets, prices, dialogs and embedded companion', () => {
  const source = { data, picker, __contentTables: { 'stronghold-opening': opening } };
  const before = JSON.stringify(source);
  const wire = packStrongholdGuide(source);
  assert.ok(JSON.stringify(wire).length < before.length);
  assert.ok('__rowFields' in wire && wire.__rowFields.includes('picker'));
  const guide = restorePageProps({ restorePageProps: restoreStrongholdGuide }, json(wire));
  assert.deepEqual(companionChoices(guide), companionChoices(source));
  for (const key of ['items', 'enemyGroups', 'bosses', 'tacticalDecisions', 'bountyDecisions', 'strategies', 'tierCosts'] as const) {
    assert.deepEqual(guide.data[key], data[key]);
  }
  assert.deepEqual(guide.picker.map(a => [a.alliance, a.operators, a.warning]), picker.map(a => [a.alliance, a.operators, a.warning]));
  for (const [i, op] of guide.data.operators.entries()) {
    assert.deepEqual([op.role, op.in_game_role], [data.operators[i].role, data.operators[i].in_game_role]);
    assert.deepEqual(operatorFunds(op, guide.data.tierCosts), operatorFunds(data.operators[i], data.tierCosts));
  }
  assert.equal(JSON.stringify(source), before);
  assert.deepEqual(restoreStrongholdGuide(source), source);
});

test('guide references reproduce exact printed numbers and handbook exceptions without mutating cached rows', () => {
  const season = structuredClone(data);
  const [first, second] = season.operators;
  first.base_attribute = 'At 5 stacks, gain 1.50% ATK twice.';
  first.promoted_attribute = 'At 07 stacks, gain 2.00% ATK twice.';
  second.promoted_attribute = second.base_attribute + ' And another effect.';
  second.icon = null;
  delete second.stacks;
  season.items[0].advanced_effect = '0.5005, a different effect!';
  season.items[1].advanced_effect = null;
  delete season.bosses[0].slug;
  season.alliances.reverse();
  const enemy = { code: 'T1', name: 'Future Enemy', icon: '/enemies-icons/Future Enemy.webp', slug: 'future_enemy' };
  const variant = { ...enemy, icon: '/icon-override.webp', slug: 'future_enemy_different_id' };
  season.enemyGroups.unshift({ group: 'Custom', description: null, enemies: [enemy, variant] },
    { group: 'Empty', description: null, enemies: [] });
  const decision = season.bountyDecisions[0];
  decision.handbookEnemy = { name: enemy.name, slug: enemy.slug };
  decision.enemy = enemy.name;
  decision.icon = enemy.icon;
  const source = { data: season, picker };
  const before = JSON.stringify(source);
  const wire = json(packStrongholdGuide(source));
  const cached = JSON.stringify(wire);
  const packed = unpackPageProps(wire);
  assert.ok('__guideRefs' in packed.data && packed.data.__guideRefs === 1);
  for (let i = 0; i < 2; i++) {
    const guide = restorePageProps({ restorePageProps: restoreStrongholdGuide }, wire);
    assert.deepEqual(companionChoices(guide), companionChoices(source));
    for (const key of ['items', 'enemyGroups', 'bosses', 'bountyDecisions'] as const) {
      assert.equal(JSON.stringify(guide.data[key]), JSON.stringify(season[key]));
    }
    const legacy = packPageProps(guide.data, ['operators', 'items', 'strategies', 'bountyDecisions', 'tacticalDecisions']);
    assert.deepEqual(restoreStrongholdGuide({ ...guide, data: json(legacy) }), guide);
    assert.equal(JSON.stringify(wire), cached);
  }
  assert.equal(JSON.stringify(source), before);
});

test('a season with ambiguous markers still round-trips using ordinary columns', () => {
  const season = structuredClone(data);
  Reflect.set(season.operators[0], 'icon', 3);
  Reflect.set(season.items[0], 'advanced_effect', ['legacy']);
  const wire = json(packStrongholdGuide({ data: season, picker }));
  assert.ok(!('__guideRefs' in unpackPageProps(wire).data));
  const guide = restorePageProps({ restorePageProps: restoreStrongholdGuide }, wire);
  assert.equal(guide.data.operators[0].icon, 3);
  assert.deepEqual(guide.data.items, season.items);
});

test('standalone and pop-out companions keep choices and opening advice across tiers and bans', () => {
  const source = { data, picker: buildableAlliances(picker) };
  const wire = packStrongholdCompanion(source);
  assert.ok(JSON.stringify(wire).length < JSON.stringify(source).length);
  const companion = restoreStrongholdPage(json(wire));
  assert.deepEqual(companionChoices(companion), companionChoices(source));
  assert.ok(!('tacticalDecisions' in companion.data));
  assert.ok(!('enemies' in companion.data.enemyGroups[0]));
  for (const band of opening.bands as OpeningBand[]) {
    for (const chosen of [[], ['Yan', 'Aid']]) {
      const advice = (data: StrongholdCompanionProps['data']) => {
        const result = openingFor({ data, band, chosen, banned: ['Caper'], bannedAlliances: ['Investor'] });
        const rows = (picks: typeof result.rows) => picks.map(({ op, reasons }) => [op.operator, reasons]);
        return [rows(result.rows), result.fallback.map(op => op.operator),
          result.blocks.map(b => [b.alliance, b.because, rows(b.rows)])];
      };
      assert.deepEqual(advice(companion.data), advice(source.data));
    }
  }
});

test('older seasons keep missing metadata, null icons and their own alliance order', () => {
  const season = structuredClone(data);
  delete season.bosses[0].slug;
  delete season.operators[0].stacks;
  delete season.alliances[0].milestones;
  season.operators[0].icon = null;
  season.alliances.reverse();
  const source = { data: season, picker: buildableAlliances(picker) };
  const restored = restoreStrongholdPage(json(packStrongholdCompanion(source)));
  assert.deepEqual(companionChoices(restored), companionChoices(source));
  assert.equal(restored.data.operators[0].icon, null);
  assert.ok(!Object.hasOwn(restored.data.bosses[0], 'slug'));
  assert.ok(!Object.hasOwn(restored.data.operators[0], 'stacks'));
  assert.ok(!Object.hasOwn(restored.data.alliances.at(-1)!, 'milestones'));
});
