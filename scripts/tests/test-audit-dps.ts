import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Profile } from '../../lib/dps/calculator';
import { inspectOutput, inspectProjection, inspectRank, reviewDisposition } from '../audits/audit-dps';

const exusiai = (archive.operators as unknown as Profile[]).find(p => p.id === 'angel')!;
const skill = exusiai.skills.find(s => s.slot === 3)!;
const raw = {
  description: 'Five shots', skillType: 'AUTO', duration: 15,
  spData: { spType: 'INCREASE_WITH_TIME', spCost: 30, initSp: 20 },
  blackboard: [{ key: 'attack@times', value: 5 }, { key: 'attack@atk_scale', value: 1.1 }],
};

test('the DPS audit rejects SP, trigger and dedicated coefficient drift', () => {
  assert.deepEqual(inspectRank(skill, 9, raw, true), { errors: [], review: [] });
  const changed = inspectRank(skill, 9, {
    ...raw, skillType: 'MANUAL', spData: { ...raw.spData, spCost: 23 }, blackboard: [{ key: 'attack@times', value: 4 }],
  }, true);
  assert.equal(changed.errors.length, 3);
});

test('archived actions flag missed hits and scales, and an unrelated flag reopens an adjudicated case', () => {
  const generated = {
    ...skill, useArchiveAction: true as const, ranks: [{ duration: 15, sp: 30, initialSp: 20 }],
    archive: { actions: [{ kind: 'attack' as const }], descriptions: ['Standard attack'] },
  };
  assert.deepEqual(inspectRank(generated, 0, raw, true).review, ['hit count', 'damage scale']);
  assert.ok(reviewDisposition('gnosis', 3, ['event timing', 'damage scale']));
  assert.equal(reviewDisposition('gnosis', 3, ['event timing', 'hit count']), undefined);
});

test('the DPS audit catches a missing packet, an invalid rate and output on an unavailable skill', () => {
  const result = calculate(createBuild(exusiai, 1), initialTarget);
  assert.deepEqual(inspectOutput(result), []);
  assert.ok(inspectOutput({ ...result, damage: 1 }).includes('packet sum'));
  assert.ok(inspectOutput({ ...result, dps: NaN }).includes('invalid value'));
  assert.ok(inspectOutput({ ...result, dps: 123 }).includes('DPS cadence'));
  assert.ok(inspectOutput({ ...result, available: false }).includes('unavailable source produces output'));
});

test('scope includes trait changes and hybrids, keeps allies separate and never drops unknown skills into utility', async () => {
  const { skillScope, compareSkills } = await import('../audits/dps-skill-scope');
  assert.equal(skillScope('char_378_asbest', 1), 'damage');
  assert.equal(skillScope('blemsh', 3), 'hybrid');
  assert.equal(skillScope('demkni', 2), 'recovery');
  assert.equal(skillScope('haak', 2), 'friendlyFire');
  assert.equal(skillScope('myrtle', 1), 'utility');
  assert.equal(skillScope('unknown', 3), undefined);
  assert.throws(() => compareSkills([], []), /874 unique/);
});

test('projection audit checks numeric rank fields, including renamed ones, on both sides of the cache', () => {
  const original = { atk: 1.2, base_attack_time: 0.7, block_cnt: 1 };
  const rank = { atk: 1.2, base_attack_time: 0.7, block: 1 };
  assert.deepEqual(inspectProjection('bpipe:3', 9, original, rank), { errors: [], checked: 3 });
  assert.deepEqual(inspectProjection('bpipe:3', 9, original, { ...rank, block: 2 }).errors, ['compiled block']);
  const newer = { ...original, atk: 1.4 };
  assert.deepEqual(inspectProjection('bpipe:3', 9, newer, { ...rank, atk: 1.4 }).errors, ['projection atk']);
});

test('the original cohort requires both channels on hybrids and keeps ally damage separate', async () => {
  const { hasReference } = await import('../audits/dps-skill-scope');
  assert.equal(hasReference('hybrid', { dps: 150 }), false);
  assert.equal(hasReference('hybrid', { damage: 500, healingPerHeal: 65 }), true);
  assert.equal(hasReference('recovery', { injuryBarrier: 100 }), true);
  assert.equal(hasReference('friendlyFire', { damage: 7500 }), false);
  assert.equal(hasReference('friendlyFire', { allyDamage: 7500 }), true);
  assert.equal(hasReference('damage', { allyDamage: 7500 }), false);
});

test('independent references mitigate each ally shot and each Bibeak strike separately', async () => {
  const { allyShotTotal, damageReference } = await import('../audits/dps-damage-reference');
  assert.deepEqual([0, 400, 1000].map(def => allyShotTotal(500, def)), [7500, 1500, 375]);
  const source = {
    profession: 'WARRIOR', subProfessionId: 'sword', isNotObtainable: false,
    trait: { candidates: [] }, talents: [], potentialRanks: [], skills: [],
    phases: [{ maxLevel: 80, attributesKeyFrames: [{ data: { maxHp: 1000, atk: 600, def: 150, baseAttackTime: 1.3 } }] }],
  };
  const rank = { ...raw, blackboard: [{ key: 'atk_scale', value: 1.5 }, { key: 'ranged@atk_scale', value: 1.8 }] };
  assert.deepEqual(damageReference('bibeak', source, 1, rank, 600, {}), { damage: 1000 });
  assert.deepEqual(damageReference('bibeak', source, 1, rank, 100, {}), { damage: 15 });
  assert.equal(damageReference('unrecognized', source, 1, rank, 600, {}), undefined);
});
