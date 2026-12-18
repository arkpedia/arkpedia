import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type BuildData } from '../../endfield/lib/build';
import { readRecord } from '../../endfield/lib/files';
import { materialPlan, type MaterialRanges, requiredPromotion } from '../../endfield/lib/materialCosts';

const data = readRecord<BuildData>('endfield-builds.json')!;
const snapshot = { skip: !data?.upgrades && 'Snapshot predates training and weapon costs' };
const op = 'chr_0040_sweetpie', weapon = 'wpn_lance_0017';
const level = { from: 1, to: 90 }, skill = { from: 1, to: 12 }, nodes = { from: 0, to: 4 };
const all = { level, weapon: level, nodes, basic: skill, battle: skill, combo: skill, ultimate: skill };
const none = { from: 1, to: 1 };
const off = { level: none, weapon: none, nodes: none, basic: none, battle: none, combo: none, ultimate: none };
const plan = (ranges: Partial<MaterialRanges>) => materialPlan(data, op, weapon, { ...off, ...ranges });

test('weapon EXP reuses refunds at tuning boundaries, while T-Creds include tuning only after the cap', snapshot, () => {
  const range = (from: number, to: number) => Object.fromEntries(plan({ weapon: { from, to } }).total.map(item => [item.id, item]));
  const toCap = range(1, 20);
  assert.equal(toCap.item_gold.amount, 640);
  assert.equal(toCap.item_weapon_expcard_high.exp, 8890);
  assert.equal(toCap.item_weapon_break_low, undefined);
  const pastCap = range(20, 21);
  assert.equal(pastCap.item_gold.amount, 2200 + 240);
  assert.equal(pastCap.item_weapon_break_low.amount, 5);
  assert.equal(range(19, 21).item_weapon_expcard_high.amount, 1);
  // Exactly 176 full Sets of raw EXP, plus sub-200 remainders lost at caps.
  const partial = range(5, 85).item_weapon_expcard_high;
  assert.equal(partial.exp, 1760000);
  assert.equal(partial.amount, 177);
  const full = range(1, 90);
  assert.equal(full.item_gold.amount, 467090);
  assert.equal(full.item_weapon_expcard_high.exp, 2524080);
  assert.equal(full.item_weapon_expcard_high.amount, 253);
});

test('rank windows, skill-specific mastery, and attribute node sequences are independent', snapshot, () => {
  assert.deepEqual([1, 2, 3, 4, 6, 7, 9, 10, 12].map(rank => requiredPromotion(data, rank)), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const last = { from: 11, to: 12 };
  const result = plan({ basic: last, battle: last, nodes: { from: 1, to: 2 } });
  assert.deepEqual(result.groups.map(g => g.key), ['nodes', 'basic', 'battle']);
  const amounts = Object.fromEntries(result.total.map(x => [x.id, x.amount]));
  assert.equal(amounts.item_char_skill_specialize_5, 36);
  assert.equal(amounts.item_char_skill_specialize_6, 36);
  assert.equal(amounts.item_char_skill_crown, 6);
  assert.equal(amounts.item_char_skill_level_1_6, 10);
  assert.equal(amounts.item_gold, 65000 * 2 + 1800);
});

test('total combines identical items without mutating the separate groups', snapshot, () => {
  const result = plan(all);
  assert.deepEqual(result.missing, []);
  assert.equal(result.groups.length, 7);
  assert.equal(result.total.find(i => i.id === 'item_gold')!.amount, 1714310);
  assert.equal(result.total.find(i => i.id === 'item_char_skill_crown')!.amount, 24);
  const parts = result.groups.flatMap(g => g.items);
  assert.equal(result.total.length, new Set(parts.map(i => i.id)).size);
  for (const item of result.total) {
    assert.equal(item.amount, parts.filter(i => i.id === item.id).reduce((n, i) => n + i.amount, 0));
  }
  assert.deepEqual(plan({}), { groups: [], total: [], missing: [] });
});

test('older snapshots retain level costs, with unavailable selections explicitly marked', snapshot, () => {
  const previous = materialPlan({ ...data, upgrades: undefined }, op, weapon, all);
  assert.deepEqual(previous.groups.map(group => group.key), ['level']);
  assert.deepEqual(previous.missing, ['weapon', 'nodes', 'basic', 'battle', 'combo', 'ultimate']);
  assert.deepEqual(materialPlan(data, op, '', all).missing, ['weapon']);
});

test('Dijiang skills are opt-in and can be unlocked and upgraded independently', {
  skip: !data?.upgrades?.baseSkills && 'Snapshot predates Dijiang skills',
}, () => {
  const unlock = { from: 0, to: 1 }, full = { from: 0, to: 2 };
  const partial = plan({ base1: { from: 1, to: 2 }, base2: unlock });
  assert.deepEqual(partial.groups.map(g => [g.key, g.items[0].amount]), [['base1', 8000], ['base2', 3000]]);
  assert.deepEqual(Object.fromEntries(partial.total.map(i => [i.id, i.amount])), {
    item_gold: 11000, item_char_skill_level_1_6: 12, item_char_skill_level_7_12: 12,
  });
  const result = plan({ ...all, base1: full, base2: full });
  assert.deepEqual(result.missing, []);
  assert.equal(result.groups.length, 9);
  assert.equal(result.total[0].id, 'item_gold');
  assert.ok(result.groups.every(g => g.items[0].id === 'item_gold'));
  assert.equal(result.total[0].amount, 1746910);
  assert.deepEqual(plan({ base1: { from: 0, to: 3 } }).missing, ['base1']);
  assert.deepEqual(materialPlan(data, 'chr_0002_endminm', '', { ...off, base1: unlock }).missing, ['base1']);
  const previous = { ...data, upgrades: { ...data.upgrades!, baseSkills: undefined } };
  assert.deepEqual(materialPlan(previous, op, weapon, all), plan(all));
  assert.deepEqual(materialPlan(previous, op, weapon, { ...all, base2: full }).missing, ['base2']);
});

test('passive talents price only the paid ranks, including one-rank unlocks and shared kits', {
  skip: !data?.upgrades?.talents && 'Snapshot predates combat talents',
}, () => {
  const max = { talent1: { from: 1, to: 3 }, talent2: { from: 0, to: 2 } };
  const result = plan(max);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.groups.map(g => [g.key, g.items[0].amount]), [['talent1', 18400], ['talent2', 26800]]);
  assert.deepEqual(Object.fromEntries(result.total.map(i => [i.id, i.amount])), {
    item_gold: 45200, item_char_skill_level_1_6: 60, item_char_skill_level_7_12: 36,
  });
  assert.equal(plan({ talent1: { from: 1, to: 2 } }).total[0].amount, 2400);
  assert.equal(plan({ talent1: { from: 2, to: 3 } }).total[0].amount, 16000);
  assert.deepEqual(plan({ talent1: none }), plan({}));
  const ardelia = materialPlan(data, 'chr_0025_ardelia', '', { ...off, talent2: { from: 0, to: 1 } });
  assert.equal(ardelia.total[0].amount, 26000);
  assert.deepEqual(materialPlan(data, 'chr_0025_ardelia', '', { ...off, ...max }).missing, ['talent2']);
  for (const id of ['chr_0002_endminm', 'chr_0003_endminf']) {
    const both = { from: 0, to: 2 };
    const kit = materialPlan(data, id, '', { ...off, talent1: both, talent2: both });
    assert.equal(kit.total[0].amount, 45000);
  }
  const previous = { ...data, upgrades: { ...data.upgrades!, talents: undefined } };
  assert.deepEqual(materialPlan(previous, op, weapon, { ...all, ...max }).missing, ['talent1', 'talent2']);
  assert.deepEqual(materialPlan(previous, op, weapon, all), plan(all));
});
