import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Build, type BuildData, calculateBuild, createBuild, gearSlots, levelCosts, skillRank, weaponRanks } from '../../endfield/lib/build';
import { readRecord, snapshotRecords } from '../../endfield/lib/files';
import { emptyQuery, readLoadout, writeLoadout } from '../../endfield/lib/loadout';
import { gearData, operatorBuildData } from '../../endfield/lib/pageData';
import { packPageProps, unpackPageProps } from '../../lib/content/pageRows';
import { packBuildData, unpackBuildData } from '../../lib/edition/endfieldBuildPage';

const data = readRecord<BuildData>('endfield-builds.json');
const kay = 'chr_0040_sweetpie';
const endmin = 'chr_0002_endminm';
const sweetDeal = 'wpn_lance_0017';
const piece = (id: string, artifice = [0, 0, 0]) => ({ id, artifice });
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < .001, actual + ' ≠ ' + expected);
const stats = (build: Build) => Object.fromEntries(calculateBuild(data!, build).stats.map(s => [s.name, s.value]));
const snapshot = { skip: !data && 'Snapshot predates Endfield gear' };

test('the simulator receives every level, upgrade, gear roll and rank after page serialization', snapshot, async () => {
  const props = (await operatorBuildData(snapshotRecords, null))!;
  const before = JSON.stringify(props);
  const tables = { ...props, data: packBuildData(props.data) };
  const wire = JSON.stringify(packPageProps(tables, ['operators', 'weapons']));
  const page = unpackPageProps<typeof tables>(JSON.parse(wire));
  const restored = unpackBuildData(page.data);
  assert.deepEqual(restored, props.data);
  assert.equal(JSON.stringify({ ...page, data: restored }), before);
  assert.equal(JSON.stringify(props), before);
  assert.ok('curves' in tables.data && Array.isArray(tables.data.curves));
  assert.ok(tables.data.curves.some(curve => !Array.isArray(curve)));
});

test('growth curves round-trip exactly alongside irregular arrays and older uncompressed tables', () => {
  const levels = (value: (i: number) => number) => Array.from({ length: 90 }, (_, i) => value(i));
  const curves = [
    levels(i => 100 + Math.floor(i * 2.75)),
    levels(i => (3_000_000 - Math.floor(i * 15.25)) / 1_000_000),
    [1, 2, 3], levels(i => i * i), levels(i => i / 3),
    levels(i => (i + 1) * 1e-8), levels(i => 1e12 + i / 1e4),
    levels(i => Number.MAX_SAFE_INTEGER + 1 + i),
  ];
  const data: BuildData = {
    operators: {}, gear: [], sets: [], essences: [], materials: {}, costs: [],
    weapons: Object.fromEntries(curves.map((atk, i) => [i, { type: 'Sword', atk, skills: [] }])),
  };
  const wire = packBuildData(data);
  assert.ok('curves' in wire && Array.isArray(wire.curves));
  assert.ok(wire.curves.slice(0, 2).every(curve => !Array.isArray(curve)));
  assert.deepEqual(wire.curves.slice(2), curves.slice(2));
  assert.deepEqual(unpackBuildData(JSON.parse(JSON.stringify(wire))), data);
  assert.deepEqual(unpackBuildData({ ...wire, curves }), data);
});

test('shared curves preserve precision and printed ranks including different wording and empty skills', () => {
  const op = { primary: 'Will', secondary: 'Strength', weaponType: 'Sword', levels: [[5, 5], [6.000001, 6.000001]], potentials: [], promotions: {} };
  const weapon = { type: 'Sword', atk: [5, 6.000001], skills: [
    { name: 'Test', tag: 'x', descriptions: ['+02.00%', '+3.1%'], values: [1.99999, 3.1] },
    { name: 'Test', tag: 'y', descriptions: ['+0%', 'ATK +3, DEF +4'], values: [0, 3] },
    { name: 'Test', tag: 'z', descriptions: [], values: [] },
  ] };
  const original: BuildData = {
    gear: [], sets: [], operators: { one: op, two: op }, weapons: { a: weapon, b: weapon },
    essences: [], materials: {}, costs: [],
  };
  const restored = unpackBuildData(JSON.parse(JSON.stringify(packBuildData(original))));
  assert.deepEqual(restored, original);
  assert.notEqual(restored.weapons.a.atk, restored.weapons.b.atk);
  assert.equal(unpackBuildData(original), original);
  op.levels[0].pop();
  assert.equal(packBuildData(original), original);
});

test('build projects only metric labels and rank values, leaving Gear and older releases independent', snapshot, async () => {
  const icon = '/endfield/skill/chr_0040_sweetpie_ComboSkill.webp';
  const records = { ...snapshotRecords, art: async () => (path: string) => path === icon };
  const props = (await operatorBuildData(records, null))!;
  assert.ok(!('skillRanks' in props.data));
  assert.deepEqual(Object.keys((await gearData(records, null))!), ['gear', 'sets']);
  const op = props.operators.find(op => op.id === kay)!;
  assert.deepEqual(op.skills.map(skill => skill.kind), ['basic', 'battle', 'combo', 'ultimate']);
  assert.deepEqual(op.skills.map(skill => skill.icon), [false, false, true, false]);
  if (!('skillRanks' in data!)) return;
  for (const skill of props.operators.flatMap(op => op.skills)) {
    assert.ok(skill.ranks.length > 1, skill.id);
    assert.ok(skill.ranks.every(row => row.length === skill.metrics.length));
  }
  assert.deepEqual(skillRank(op.skills[2], 1).stats[0], { name: 'DMG Multiplier', value: '31%' });
  const old = (await operatorBuildData({
    ...records, read: async <T>(file: string) => file === 'endfield-builds.json' ? props.data as T : records.read<T>(file),
  }, null))!;
  const original = old.operators.find(o => o.id === kay)!;
  assert.ok(original.skills.every(skill => skill.ranks.length === 0));
  assert.deepEqual(readLoadout(old, { ...emptyQuery, operator: kay, skills: '4,5,6,7' }).skillRanks, [1, 1, 1, 1]);
});

test('shareable ranks round-trip independently, reset cleanly and clamp to available ranks', {
  skip: !data || !('skillRanks' in data),
}, async () => {
  const props = (await operatorBuildData(snapshotRecords, null))!;
  const saved = { ...createBuild(kay), skillRanks: [2, 7, 12, 1], nodes: 4, potential: 5, weapon: sweetDeal };
  const query = writeLoadout(saved);
  assert.equal(query.skills, '2,7,12,1');
  assert.deepEqual(readLoadout(props, query), saved);
  assert.deepEqual(readLoadout(props, { ...query, skills: '0,999,n/a,2.5,3' }).skillRanks, [1, 12, 1, 1]);
  assert.deepEqual(readLoadout(props, { ...query, skills: ',8' }).skillRanks, [1, 8, 1, 1]);
  assert.equal(writeLoadout(createBuild(kay)).skills, '');
  assert.deepEqual(readLoadout(props, { ...emptyQuery, operator: kay }), createBuild(kay));
});

test('Weapon tuning caps constrain matching essence lines independently of potential', () => {
  const weapon = {
    type: 'Sword', atk: [29],
    skills: ['attr_main', 'attr_atk', 'force'].map(tag => ({ tag, name: tag, descriptions: [], values: [] })),
  };
  const build = createBuild(endmin);
  build.essence = weapon.skills.map(({ tag }) => ({ id: tag, etching: 6 }));
  const ranks = (level: number) => weaponRanks(weapon, { ...build, weaponLevel: level });
  assert.deepEqual(ranks(20), [3, 3, 4]);
  assert.deepEqual(ranks(21), [5, 4, 4]);
  assert.deepEqual(ranks(41), [6, 6, 4]);
  assert.deepEqual(ranks(61), [8, 7, 4]);
  assert.deepEqual(ranks(81), [9, 9, 4]);
  build.weaponPotential = 5;
  build.essence[1].id = 'attr_usp';
  assert.deepEqual(ranks(90), [9, 3, 9]);
  weapon.skills.splice(1, 1);
  assert.deepEqual(ranks(40), [5, 9]);
  build.essence = [];
  assert.deepEqual(ranks(90), [5, 6]);
});

test('ATK uses separate attribute multiplication after flat and percentage attack, ignoring incompatible weapons', snapshot, () => {
  const build = createBuild(endmin);
  build.level = 1;
  close(stats(build).ATK, 30 * (1 + .005 * 14.226804 + .002 * 14.742268));
  close(stats(build).HP, 500 + 5 * 14.742268);
  assert.deepEqual(stats({ ...build, weapon: sweetDeal }), stats(build));
  build.level = 90;
  build.gear[2] = piece('item_equip_t1_parts_tundra01_edc_02');
  build.weapon = 'wpn_sword_0003';
  build.weaponLevel = 1;
  close(stats(build).ATK, ((319 + 29) * 1.132 + 12) * (1 + .005 * (140.845361 + 10) + .002 * 123.703135));
});

test('Kay P2, node progression, Sweet Deal ranks, no temporary SP recovery buffs', snapshot, () => {
  const b = createBuild(kay);
  b.nodes = 4;
  b.level = 40;
  close(stats(b).Strength, data!.operators[kay].levels[39][2] + 10);
  b.level = 90;
  b.weapon = sweetDeal;
  b.weaponPotential = 5;
  b.potential = 2;
  b.essence = data!.weapons[sweetDeal].skills.map(({ tag }) => ({ id: tag, etching: 6 }));
  const result = stats(b);
  const str = 171.918367 + 20 + 60 + 156;
  close(result.Strength, str);
  close(result.ATK, (318 + 500) * (1 + str * .005 + 121.499432 * .002));
  close(result.HP, 5495 + 5 * str);
  close(result['Ultimate Gain Efficiency'], 150.4);
  close(result['Nature DMG Bonus'], 53.3333);
  b.gear[2] = piece('item_equip_t4_suit_heal01_edc_03');
  close(stats(b).Strength, str * 1.20701784);
  b.gear[2].artifice[2] = 3;
  close(stats(b).Strength, str * 1.2691232);
  close(stats(b).Will, 96.089628 + 32);
});

test('only direct potential modifiers apply and attribute nodes respect their promotion gates', snapshot, () => {
  const arcane = createBuild('chr_0032_lizhiyan');
  const naked = stats(arcane);
  arcane.nodes = 4;
  arcane.potential = 2;
  close(stats(arcane).Intellect, naked.Intellect + 43 + 15);
  close(stats(arcane).Will, naked.Will + 43 + 15);
  const si = createBuild('chr_0036_jsspsi');
  const before = stats(si);
  si.potential = 5;
  assert.deepEqual(stats(si), before);
  assert.equal(calculateBuild(data!, si).effects.length, 5);
});

test('artifice per line, duplicate kits, one permanent set bonus and no triggered stacks', snapshot, () => {
  const b = createBuild(kay);
  const prefix = 'item_equip_t4_suit_criti01_';
  b.gear[0] = piece(prefix + 'body_01', [1, 2, 3]);
  b.gear[1] = piece(prefix + 'hand_01');
  close(stats(b)['Critical Rate'], 5);
  b.gear[2] = piece(prefix + 'edc_01');
  close(stats(b)['Critical Rate'], 10);
  b.gear[3] = piece(prefix + 'edc_01');
  const row = stats(b);
  close(row['Critical Rate'], 10);
  close(row.Strength, 171.918367 + 69 + 43 + 32 * 2);
  close(row.Agility, 121.499432 + 95 + 65);
  close(row['Arts Intensity'], 26.91);
  close(row.ATK, 318 * (1 + row.Strength * .005 + row.Agility * .002));
  close(row['Cryo DMG Bonus'], 46);
  close(row['Electric DMG Bonus'], 46);
  close(row.DEF, 140);
  close(row['Final DMG Reduction'], 100 - 100 / 2.4);
  b.level = 69;
  assert.equal(stats(b).DEF, 0);
  assert.deepEqual(calculateBuild(data!, b).sets, []);
});

test('EXP drops at each cap, promotions include Outfitting, and a target cap does not charge for its promotion', snapshot, () => {
  const costs = (from: number, to: number) => Object.fromEntries(levelCosts(data!, kay, from, to).map(c => [c.id, c]));
  const all = costs(1, 90);
  assert.equal(all.item_gold.amount, 385420 + 1600 + 6500 + 18000 + 100000 + 1600 + 6500 + 18000);
  assert.equal(all.item_expcard_stage1_high.exp, 747110);
  assert.equal(all.item_expcard_stage1_high.amount, 3 + 25 + 48);
  assert.equal(all.item_expcard_stage2_high.exp, 1045180);
  assert.equal(all.item_expcard_stage2_high.amount, 47 + 58);
  assert.equal(costs(1, 20).item_gold.amount, 820);
  assert.equal(costs(1, 20).item_char_break_stage_1_2, undefined);
  assert.equal(costs(1, 80).item_char_skill_specialize_1, undefined);
  assert.equal(costs(80, 81).item_char_skill_specialize_1.amount, 20);
  assert.deepEqual(costs(70, 70), {});
  assert.deepEqual(costs(70, 60), {});
});

test('each operator, weapon, gear and set has finite effects using the hydrated data', snapshot, () => {
  const d = data!;
  const check = (b: Build) => {
    const result = calculateBuild(d, b);
    assert.ok(result.stats.length && result.stats.every(s => Number.isFinite(s.value) && Number.isFinite(s.base)), JSON.stringify(b));
    return result;
  };
  for (const id of Object.keys(d.operators)) {
    const b = { ...createBuild(id), potential: 5, nodes: 4 };
    assert.equal(check(b).effects.length, 5);
    assert.ok(levelCosts(d, id, 1, 90).every(c => c.name && c.amount > 0));
  }
  for (const [id, weapon] of Object.entries(d.weapons)) {
    const operator = Object.keys(d.operators).find(key => d.operators[key].weaponType === weapon.type)!;
    const b = { ...createBuild(operator), weapon: id, weaponPotential: 5 };
    for (const { tag } of weapon.skills) b.essence[d.essences.find(e => e.id === tag)!.slot] = { id: tag, etching: 6 };
    const result = check(b);
    assert.equal(result.skills.length, weapon.skills.length);
    assert.ok(result.skills.every(skill => skill.rank === 9 && skill.description));
  }
  for (const item of d.gear) {
    const b = createBuild(kay);
    b.gear[gearSlots.findIndex(type => type === item.type)] = piece(item.id, [3, 3, 3]);
    assert.equal(check(b).stats.find(s => s.name === 'DEF')!.value, item.def);
  }
  for (const set of d.sets) {
    const b = createBuild(kay);
    b.gear = gearSlots.map(type => piece(d.gear.find(g => g.type === type && g.set === set.id)!.id));
    const result = check(b);
    assert.equal(result.sets[0].count, 4);
    const without = calculateBuild({ ...d, sets: [] }, b);
    assert.notDeepEqual(result.stats, without.stats, set.id);
  }
});
