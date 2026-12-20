import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateBuild, createBuild, gearSlots, levelCosts, skillRank, type BuildData } from '@/endfield/lib/build';
import { readRecord, snapshotRecords } from '@/endfield/lib/files';
import { readLoadout, writeLoadout } from '@/endfield/lib/loadout';
import { operatorBuildData, type OperatorBuildProps, type PageRecords } from '@/endfield/lib/pageData';
import { packLoadouts, unpackLoadouts } from '@/endfield/lib/savedLoadouts';
import { compactLoadouts, expandLoadouts } from '@/lib/account/endfieldLoadouts';
import { packPageProps, restorePageProps, type PackedPage } from '@/lib/content/pageRows';
import { buildTables, packBuildData, unpackBuildData } from '@/lib/edition/endfieldBuildPage';
import { packRank, packWeaponText, restoreRank, weaponText } from '@/lib/edition/endfieldBuildRanks';
import { packOperatorBuild, restoreOperatorBuild } from '@/lib/edition/endfieldBuildRows';
import { buildSnapshotReader } from '@/lib/edition/endfieldBuildSnapshot';

const record = readRecord<BuildData>('endfield-builds.json');
const snapshot = { skip: !record?.upgrades?.talents || !record.upgrades.baseSkills };
const page = { restorePageProps: restoreOperatorBuild };
const source = async () => (await operatorBuildData(snapshotRecords, null))!;

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function restore(wire: Parameters<typeof restoreOperatorBuild>[0] | PackedPage): OperatorBuildProps {
  const props = restorePageProps(page, wire);
  return { ...props, data: unpackBuildData(props.data) };
}

function replay(input: OperatorBuildProps, expectedCompact = true) {
  const expected = JSON.stringify(input);
  const wire = freeze(JSON.parse(JSON.stringify(packOperatorBuild(freeze(input)))));
  assert.equal(wire.__buildRows?.version, expectedCompact ? 1 : undefined);
  assert.ok(JSON.stringify(restore(wire)) === expected, 'outer and nested key order');
  const restored = restore(wire);
  assert.deepEqual(restored, input);
  return { restored, wire };
}

test('both cached and current builds restore ordered data, ranks, equipment, share links and account imports', snapshot, async () => {
  const before = await source();
  const { wire, restored } = replay(before);
  const legacy = packPageProps({ ...before, data: packBuildData(before.data) }, ['operators', 'weapons']);
  assert.ok(JSON.stringify(restore(JSON.parse(JSON.stringify(legacy)))) === JSON.stringify(before));
  assert.equal(restoreOperatorBuild(before), before);
  assert.ok(Buffer.byteLength(JSON.stringify(wire)) < Buffer.byteLength(JSON.stringify(legacy)) / 2);
  for (const [i, op] of before.operators.entries()) {
    for (const [j, skill] of op.skills.entries()) {
      for (let rank = 1; rank <= skill.ranks.length; rank++) {
        assert.deepEqual(skillRank(restored.operators[i].skills[j], rank), skillRank(skill, rank));
      }
    }
    const build = { ...createBuild(op.id), skillRanks: [1, 7, 9, 12], nodes: 4, potential: 5,
      weapon: before.weapons.find(w => w.type === op.type)?.id ?? '' };
    for (const [slot, type] of gearSlots.entries()) {
      const items = before.data.gear.filter(row => row.type === type);
      if (items.length) build.gear[slot] = { id: items[i % items.length].id, artifice: [1, 2, 3] };
    }
    const query = writeLoadout(build);
    assert.deepEqual(readLoadout(restored, query), readLoadout(before, query));
    const saved = packLoadouts([{ name: 'Loadout', build }]);
    const imported = JSON.stringify(expandLoadouts(compactLoadouts(JSON.parse(saved))));
    assert.deepEqual(unpackLoadouts(imported, restored), unpackLoadouts(saved, before));
    assert.deepEqual(calculateBuild(restored.data, build), calculateBuild(before.data, build));
    assert.deepEqual(levelCosts(restored.data, op.id, 1, 90), levelCosts(before.data, op.id, 1, 90));
  }
});

test('picker order, nonstandard IDs, missing ranks, art overrides and materials outside the index stay literal', snapshot, async () => {
  const input = await source();
  input.operators.reverse();
  input.weapons.shift();
  const op = input.operators[0];
  op.name = 'Custom / Name';
  op.image = '/custom/portrait.webp';
  op.skills[0].id = 'external';
  op.skills[0].ranks = [['one'], [], ['one', 'two']];
  op.skills[1].ranks = [];
  input.weapons[0].image = '/custom/weapon.webp';
  const { gear, materials, upgrades } = input.data;
  Object.assign(gear[0], { id: 'custom', image: '/gear.webp', set: 'unlisted' });
  Object.assign(gear[1], { id: 'item_equip_t001_other_group_body_00', set: gear[2].set });
  Object.values(materials)[0].image = '/rare.webp';
  upgrades!.recipes.push(Object.fromEntries([['unknown', 3], ['__proto__', 1]]));
  upgrades!.tuning['future-weapon'] = { unique: 50 };
  const { wire } = replay(input);
  assert.deepEqual(wire.__buildRows.operatorIds, Object.keys(input.data.operators));
  assert.deepEqual(wire.__buildRows.weaponIds, Object.keys(input.data.weapons));
});

test('incomplete older tables and new fields on a shared gear line retain the legacy representation', snapshot, async () => {
  const original = await source();
  for (const alter of [
    (data: BuildData) => delete data.upgrades,
    (data: BuildData) => delete data.upgrades!.baseSkills,
    (data: BuildData) => Object.values(data.operators)[0].levels[0].pop(),
    (data: BuildData) => Object.assign(data.gear[0].stats[0], { future: 'retained' }),
  ]) {
    const input = structuredClone(original);
    alter(input.data);
    replay(input, false);
  }
});

test('periodic, uneven, high-precision and longer growth curves keep every level', () => {
  const levels = (f: (i: number) => number, count = 90) => Array.from({ length: count }, (_, i) => f(i));
  const curves = [
    levels(i => 500 + Math.floor((5 * i + 2) / 3)),
    levels(i => (5_000_000 - Math.floor(i * 1.75)) / 1_000_000),
    levels(i => 1000 + i + Number(i > 11) + Number(i > 13)),
    levels(i => 100 + i, 122), levels(i => i / 3), levels(i => i ** 2), [1, 2],
  ];
  const data: BuildData = {
    operators: {}, gear: [], sets: [], materials: {}, essences: [], costs: [],
    weapons: Object.fromEntries(curves.map((atk, i) => [i, { type: 'Sword', atk, skills: [] }])),
  };
  const packed = buildTables(data, true);
  const [first, second, uneven, long] = packed.curves;
  for (const curve of [first, second]) assert.ok(!Array.isArray(curve) && Array.isArray(curve.bits));
  for (const curve of [uneven, long]) assert.ok(!Array.isArray(curve) && typeof curve.bits === 'string');
  assert.deepEqual(packed.curves.slice(4), curves.slice(4));
  assert.deepEqual(unpackBuildData(JSON.parse(JSON.stringify(packed))), data);
});

test('printed corrections, repeated ranks and trailing zeroes survive independently of damage formulas', () => {
  const standard = [40, 44, 48, 52, 56, 60, 64, 68, 72, 77, 83, 90];
  for (const rows of [
    standard.map(n => n + '%'), standard.map((n, i) => (n + i % 3 - 1) + '%'),
    standard.map((_, i) => i > 6 ? 'C' : i > 1 ? 'B' : 'A'), standard.map(() => ''),
    standard.map(n => '0' + n + '.00%'), ['???', '—'], [],
  ]) assert.deepEqual(restoreRank(packRank(rows)), rows);
  for (const rows of [weaponText('5.00'), weaponText('01'), ['00.5', '2.00'], ['+2.00%'], []]) {
    assert.deepEqual(weaponText(packWeaponText(rows)), rows);
  }
});

test('only successful immutable release reads are reused, excluding listing, sponsor and release props', snapshot, async () => {
  let revision: object | undefined;
  const reader = buildSnapshotReader(async () => revision);
  let reads = 0;
  const records = { ...snapshotRecords, art: async () => { reads++; return () => true; } };
  assert.notEqual(await reader(records), await reader(records));
  revision = {};
  const cached = await reader(records);
  assert.ok(cached);
  assert.equal(await reader(records), cached);
  assert.equal(reads, 3);
  for (const key of ['listed', '__contentRelease', '__contentTables']) assert.ok(!(key in cached));
  revision = {};
  await assert.rejects(reader({ ...records, art: async () => { throw Error('try again'); } }), /try again/);
  const missing: PageRecords = {
    ...records, read: async <T>(file: string) => file === 'endfield-builds.json' ? null : records.read<T>(file),
  };
  assert.equal(await reader(missing), null);
  const replacement = await reader(records);
  assert.ok(replacement);
  assert.notEqual(replacement, cached);
  assert.equal(await reader(records), replacement);
  assert.equal(reads, 5);
});

test('a release change during a cold read retries with the new art, and repeated churn never enters the cache', snapshot, async () => {
  let revision = {};
  const reader = buildSnapshotReader(async () => revision);
  let reads = 0;
  const records = { ...snapshotRecords, art: async () => {
    const switched = ++reads === 1;
    if (switched) revision = {};
    return () => !switched;
  } };
  const fresh = await reader(records);
  assert.ok(fresh);
  assert.equal(reads, 2);
  assert.equal(restore(JSON.parse(JSON.stringify(fresh))).operators[0].skills[0].icon, true);
  assert.equal(await reader(records), fresh);
  revision = {};
  const moving = await reader({ ...records, art: async () => { revision = {}; return () => false; } });
  assert.notEqual(await reader(records), moving);
  assert.equal(reads, 3);
});
