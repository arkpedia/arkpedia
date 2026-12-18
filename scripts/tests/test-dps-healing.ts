import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Build, type Profile } from '../../lib/dps/calculator';
import { damagePerActivation, damageTimeline } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { healingMeasures } from '../../lib/dps/healing';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);

function heal(id: string, skill: number, options: Partial<Build> = {}, allies = 1, res = 20) {
  const profile = profiles.find(p => p.id === id)!;
  const build = { ...createBuild(profile, 1), stage: 0, skill, ...options };
  const result = calculate(build, { ...initialTarget, res });
  assert.ok(result.healing, id + ' S' + skill + ' R' + build.rank);
  return { ...result, ...healingMeasures(build, result.healing, allies) };
}
function near(value: number | null, expected: number) {
  assert.ok(value != null && Math.abs(value - expected) < 0.00001, String(value) + ' != ' + expected);
}

test('Saria distinguishes next heal, group heal and timed pulses at all ranks and stack counts', () => {
  const first = [1.1, 1.15, 1.2, 1.3, 1.35, 1.4, 1.5, 1.6, 1.7, 1.8];
  const third = [0.1, 0.1, 0.1, 0.15, 0.15, 0.15, 0.2, 0.25, 0.3, 0.35];
  for (let rank = 1; rank <= 10; rank++) {
    for (const stacks of [0, 5]) {
      const options = { rank, healingAtkStacks: stacks };
      const atk = 535 * (1 + stacks * 0.05);
      const one = heal('demkni', 1, options, 5);
      near(one.healingPerHeal, atk * first[rank - 1]);
      assert.equal(one.hps, null);
      assert.equal(one.dps, null);
      const three = heal('demkni', 3, options, 5);
      near(three.hps, 5 * atk * third[rank - 1]);
    }
  }
  const two = heal('demkni', 2, { potential: 5, healingAtkStacks: 5 }, 7);
  near(two.totalHealing, 535 * 1.3 * 1.4 * 7);
  assert.equal(two.hps, null);
  near(heal('demkni', 2, { elite: 1, rank: 7, healingAtkStacks: 5 }).atk,
    heal('demkni', 2, { elite: 1, rank: 7 }).base * 1.1);
});

test('innate medic bonuses follow level, promotion and potential gates', () => {
  for (const [elite, level, boost] of [[0, 40, 0], [1, 54, 0.04], [1, 55, 0.08]]) {
    const hibiscus = heal('hibisc', 0, { elite, level });
    near(hibiscus.healingPerHeal, hibiscus.base * (1 + boost));
  }
  for (const [id, elite, potential, speed] of [
    ['silent', 0, 5, 0], ['silent', 1, 1, 6], ['silent', 2, 5, 14], ['silent', 2, 1, 12],
    ['shining', 1, 3, 0], ['shining', 2, 1, 10], ['shining', 2, 3, 13],
  ] as const) {
    near(heal(id, 0, { elite, potential }).attackInterval, Math.round(8550 / (100 + speed)) / 30);
  }
  const salt = heal('rosesa', 1, {}, 8);
  near(salt.healingPerHeal, salt.base * 0.95 * 1.15 * 1.9 * 3);
  near(heal('silent', 2, {}, 3).totalHealing, 125 * 2 * 10 * 3);
});

test('mixed healing follows mitigation, independent recipients and the correct actor', () => {
  const high = heal('hbisc2', 2, { targetCount: 2 }, 5, 80);
  near(high.dps, high.atk * 1.7 * 2 * 0.2 * 1.12);
  near(high.hps, high.dps! * 0.5);
  const shell = heal('folnic', 2, { targetCount: 2 }, 3, 80);
  near(shell.damage, shell.atk * 2 * 2 * 0.2);
  near(shell.healingPerHeal, shell.atk * 1.5 * 3);
  const primary = heal('blemsh', 3);
  near(primary.healingPerHeal, primary.atk);
  near(primary.damage, primary.atk - 400 + primary.atk * 0.8);
  const shield = heal('hsgma2', 2, {}, 1, 60);
  near(shield.hps, shield.atk * 1.3 * 0.4 * 0.15 / 0.5);
  near(heal('kalts', 2).hps, 490 * 30 / 43);
});

test('caps, regeneration, self healing and elemental recovery are not multiplied by unrelated allies', () => {
  near(heal('ccheal', 1, {}, 5).totalHealing, 480 * 0.35 * 5);
  near(heal('ccheal', 2, { healingTargetBelowHalf: true }, 5).totalHealing, 480 * 0.8 * 10 * 5);
  const drone = heal('lumen', 2, { rank: 7 }, 5);
  near(drone.healingPerHeal, drone.atk * 2 * 2);
  const warfarin = heal('bldsk', 1, { healingAllyMaxHp: 4000 }, 3);
  near(warfarin.healingPerHeal, warfarin.atk + 1000);
  const self = heal('snakek', 2, {}, 6);
  near(self.hps, 3105 * 0.03);
  near(heal('vigil', 2, {}, 5).healingPerHeal, 1100 * 0.2);
  near(heal('philae', 1).injuryBarrier, 1800);
  near(heal('tanya', 1, {}, 8).elementalPerSecond, 120);
  const honey = heal('glider', 1, {}, 9);
  near(honey.totalElementalRecovery, 2 * honey.atk * (0.5 + 3));
  const meal = heal('sensi', 2, {}, 3);
  near(meal.totalHealing, meal.atk * 3 * (1.8 * 1.1 + 10 * 0.45));
});

test('single casts and timed healing skills agree with every rank of the pinned coefficients', () => {
  // skill_table heal_scale, atk and hp_recovery_per_sec_by_max_hp_ratio,
  // expressed as percentages to keep the original decimals independent of the parser.
  const shared = [40, 45, 50, 55, 60, 65, 70, 75, 80, 90];
  const first = [110, 115, 120, 130, 135, 140, 150, 160, 170, 180];
  const buffs: [string, number, number[], number, number, number][] = [
    // ID, slot, skill ATK buffs, talent ATK bonus, maximum targets, base interval
    ['ansel', 1, [5, 10, 15, 20, 25, 30, 40], 0, 1.15, 2.85],
    ['hibisc', 1, [10, 15, 20, 30, 35, 40, 50], 8, 1, 2.85],
    ['silent', 1, shared, 0, 1, 2.85],
    ['cgbird', 1, shared, 0, 3, 2.85],
    ['cgbird', 3, [30, 30, 30, 40, 40, 40, 50, 60, 70, 80], 0, 3, 2.85],
    ['spot', 1, [15, 20, 25, 30, 35, 40, 45], 0, 1, 2.5],
    ['nearl', 2, [20, 25, 30, 35, 40, 45, 50, 60, 70, 80], 0, 1, 83 / 30],
    ['shining', 1, [45, 48, 50, 58, 61, 64, 67, 70, 75, 80], 0, 1, 2.85],
    ['shining', 3, [20, 20, 20, 30, 30, 30, 40, 40, 40, 50], 0, 1, 2.85],
    ['myrrh', 2, [5, 10, 15, 20, 25, 30, 35, 45, 55, 65], 0, 2, 2.85],
    ['glider', 2, [15, 18, 21, 25, 28, 31, 35, 40, 45, 50], 0, 3, 2.85],
  ];
  for (const [id, slot, scales, talent, targets, interval] of buffs) {
    for (const [i, value] of scales.entries()) {
      const r = heal(id, slot, { rank: i + 1 }, 5);
      const speed = id === 'shining' ? 110 + (slot === 3 ? 0 : i < 6 ? 10 : 20) : id === 'silent' ? 112 : 100;
      const expected = r.base * (1 + (value + talent) / 100) * (id === 'nearl' ? 1.1 : 1) * (id === 'glider' && i < 6 ? 2 : targets);
      near(r.healingPerHeal, expected);
      near(r.hps, expected * 30 / Math.round(interval * 3000 / speed));
      assert.equal(r.coverage, 'reviewed');
      assert.equal(r.damage, 0);
    }
  }
  for (const [id, slot, scales, targets] of [
    ['nearl', 1, first, 1], ['baslin', 1, first, 1],
    ['demkni', 2, [80, 85, 90, 95, 100, 105, 110, 120, 130, 140], 7],
    ['myrrh', 1, [100, 102, 104, 106, 108, 110, 112, 116, 120, 125], 2],
    ['hmau', 1, [100, 105, 110, 120, 125, 130, 140, 150, 160, 170], 1],
    ['rdoc', 2, [300, 350, 400, 450, 500, 550, 600, 650, 700, 750], 1],
  ] as const) {
    for (const [i, value] of scales.entries()) {
      const r = heal(id, slot, { rank: i + 1 }, 7);
      near(r.healingPerHeal, r.base * value / 100 * targets * (id === 'nearl' ? 1.1 : 1));
      assert.equal(r.hps, null);
      assert.equal(r.damage, 0);
    }
  }
  for (const [i, value] of [20, 23, 25, 30, 32, 35, 40].entries())
    near(heal('ardign', 1, { rank: i + 1 }, 10).healingPerHeal, 2430 * 1.12 * value / 100);
  for (const [i, value] of [1, 1, 1, 1, 1, 1, 2, 2, 2, 3].entries())
    near(heal('snakek', 2, { rank: i + 1 }, 10).hps, 3105 * value / 100);
});

test('Gummy and Nearl S2 use percentage interval modifiers at each rank', () => {
  for (let rank = 1; rank <= 10; rank++) {
    for (const id of ['sunbr', 'nearl']) {
      const r = heal(id, 2, { rank });
      near(r.attackInterval, 83 / 30);
      near(r.hps, r.healingPerHeal! * 30 / 83);
    }
  }
});

test('Mon3tr S3 hits all three blocked enemies but heals once per attack', () => {
  const three = heal('monstr', 3, { targetCount: 6 }, 5);
  assert.equal(three.targetCount, 3);
  near(three.components.True, 7198.2);
  near(three.healingPerHeal, 1199.7);
  near(heal('monstr', 3).damage, 2399.4);
});

test('Harold S2 scales the recovery channel independently of ordinary HP at high injury', () => {
  const modifiers = [1.2, 1.3, 1.4, 1.6, 1.8, 1.9, 2, 2.2, 2.3, 2.5];
  for (const [index, modifier] of modifiers.entries()) {
    const low = heal('harold', 2, { rank: index + 1 });
    const high = heal('harold', 2, { rank: index + 1, highInjury: true });
    near(low.elementalPerHeal, 210);
    near(high.elementalPerHeal, 210 * modifier);
    near(high.healingPerHeal, 420);
    near(high.elementalPerSecond, 210 * modifier / high.attackInterval);
  }
});

test('Hoshiguma S2 keeps the 0.5 second shield separate from the three blocked strikes', () => {
  for (const [rank, attack, shield, drain] of [[1, 0.4, 0.5, 0.1], [10, 0.9, 1.3, 0.15]]) {
    for (const res of [0, 60, 100]) {
      const result = heal('hsgma2', 2, { rank }, 5, res);
      const net = 722 * Math.max(1 - res / 100, 0.05);
      near(result.damage, 3 * net * attack);
      near(result.effects[0].amount, net * shield);
      near(result.hps, net * shield * drain / 0.5);
      assert.equal(result.totalHealing, null);
    }
  }
});

test('Reed normal and S1 attacks respect Cinder and promotion, S2 assigns each fireball to its host', () => {
  near(heal('reed2', 0).hps, 150);
  near(heal('reed2', 1, { reedCinder: false }).damage, 870 * 0.8);
  near(heal('reed2', 1, { reedCinder: true }).damage, 870 * 0.8 * 1.3);
  const e1 = heal('reed2', 1, { elite: 1, potential: 3, rank: 7, reedCinder: true });
  near(e1.damage, e1.base * 1.34 * 0.8 * 1.17);
  const scales = [1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.2, 2.4];
  for (const [index, ratio] of scales.entries()) {
    const single = 600 * 0.8 * ratio;
    for (let contacts = 1; contacts <= 6; contacts++) {
      const build = { rank: index + 1, reedContacts: contacts, reedCinder: false };
      const all = heal('reed2', 2, build, 2);
      const n = Math.min(contacts, index < 6 ? 3 : 6);
      near(all.damage, single * n);
      near(all.hps, single * n * 0.5 / 1.5);
      near(all.totalHealing, single * n * 0.5 * (index < 3 ? 10 : 14));
      near(heal('reed2', 2, build, 1).hps, single * Math.min(n, 3) * 0.5 / 1.5);
    }
  }
});

test('Reed S3 Cinder amplifies direct attacks, DOT, healing and conditional explosions separately', () => {
  const buff = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6];
  const dot = [0.1, 0.1, 0.1, 0.2, 0.2, 0.2, 0.3, 0.4, 0.5, 0.6];
  const blast = [0.9, 0.9, 0.9, 1, 1, 1, 1.1, 1.2, 1.3, 1.4];
  for (let i = 0; i < 10; i++) {
    const net = 600 * (1 + buff[i]) * 0.8 * 1.3;
    const result = heal('reed2', 3, { rank: i + 1, targetCount: 5 }, 3);
    near(result.dps, (net / 1.6 + net * dot[i]) * 2);
    near(result.effects[0].amount, net);
    near(result.effects[1].amount, net * dot[i]);
    near(result.effects[2].amount, net * blast[i]);
    near(result.healingPerHeal, net);
    near(result.hps, net / 1.6 + net * dot[i]);
  }
  const upgraded = heal('reed2', 3, { potential: 3 });
  near(upgraded.dps, upgraded.base * 1.6 * 0.8 * 1.32 * (1 / 1.6 + 0.6));
});

test('Amiya Medic S2 counts the pre-stack Arts burst once and caps subsequent True attacks at two targets', () => {
  const character = profiles.find(p => p.id === 'amiya3')!;
  const target = { ...initialTarget, res: 20 };
  near(heal('amiya3', 0).hps, 577 * 0.8 * 0.5 / 1.6);
  for (const targetCount of [1, 2, 5, 7]) {
    const b = { ...createBuild(character, 1), stage: 0, skill: 2, targetCount };
    const r = calculate(b, target);
    const burst = 577 * 2 * 0.8 * targetCount;
    const hits = 577 * (1 + Math.min(5, targetCount) * 0.3) * Math.min(2, targetCount);
    near(r.components.True, hits);
    near(r.effects[0].amount, burst);
    near(damageTimeline(b, target, r, true)!.opening!.damage, 577 * 2 * 0.8);
    near(damagePerActivation(b, target, r), burst + 32 * hits / 1.6);
    near(healingMeasures(b, r.healing!, 1).totalHealing, burst / 2 + (hits / 1.6 / 2 + 75) * 32);
  }
});

test('Titi damage and trait healing match enemy state, vigor and sleep uptime', () => {
  const moving = heal('titi', 1);
  near(moving.attackInterval, 40 / 30);
  near(heal('titi', 1, { titiVigor: false }).attackInterval, 1.6);
  near(heal('titi', 1, { titiTarget: 'stationary' }).damage, 598 * 2 * 1.15 * 0.8);
  const sleeping = heal('titi', 3, { titiTarget: 'asleep' });
  near(sleeping.dps, 598 * 2.8 * 0.8 * (1.15 * 30 / 40 + 0.3));
  near(sleeping.hps, sleeping.dps! / 2);
  near(sleeping.effects[2].amount, 598 * 2.8 * 0.8 * 4.6);
  const s2 = heal('titi', 2, { targetCount: 3 });
  near(s2.dps, 598 * 2.8 * 0.8 * 0.3 * 3.3 * 3);
  near(s2.hps, s2.dps! / 2);
});
