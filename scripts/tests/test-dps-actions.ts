import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Profile } from '../../lib/dps/calculator';
import { chartControls, targetControls, usesEnemyTarget } from '../../lib/dps/controls';
import { damageTimeline } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { damageRules } from '../../lib/dps/damageRules';

const operators = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
function build(key: string, rank?: number, targetCount = 1) {
  const [id, slot] = key.split(':');
  const p = operators.find(x => x.id === id)!;
  return { ...createBuild(p, 1), stage: 0, skill: Number(slot), rank: rank ?? 10, targetCount };
}
function near(actual: number | null, expected: number, label = '') {
  assert.ok(actual !== null && Math.abs(expected - actual) < 1e-6, label + ' ' + actual + ' != ' + expected);
}
const physical = (raw: number, def = 400) => Math.max(raw * 0.05, raw - def);

test('pinned damage actions resolve on every rank with finite packets and valid timing', () => {
  for (const [key, rule] of Object.entries(damageRules)) {
    const b = build(key);
    const s = b.character.skills.find(x => x.slot === b.skill)!;
    for (let rank = 1; rank <= s.ranks.length; rank++) {
      const result = calculate({ ...b, rank }, initialTarget);
      assert.ok(result.available && Number.isFinite(result.damage), key + ' rank ' + rank);
      if (rule.rank.ally_only) {
        assert.equal(result.damage, 0, key);
        assert.equal(result.friendlyFire?.damage, 7500, key);
      } else assert.ok(result.damage > 0, key + ' rank ' + rank);
      if (rule.complete) assert.equal(result.coverage, 'reviewed', key);
      if (rule.kind === 'next' || rule.kind === 'cast' || rule.kind === 'trigger') assert.equal(result.dps, null, key);
    }
  }
});

test('direct actions use per-impact floors and separate primary and secondary targets', () => {
  for (const def of [0, 400, 1200, 9000]) {
    const target = { ...initialTarget, def };
    const hit = (atk: number) => physical(atk, def);
    const damage = (key: string, targets = 1, rank = 10) => calculate(build(key, rank, targets), target).damage;
    near(damage('archet:1', 4), hit(618 * 2.3) + 3 * hit(618 * 1.8));
    near(damage('ash:3'), hit(624 * 3) + hit(624 * 4));
    near(damage('cutter:1'), 4 * hit(641 * 3.4));
    near(damage('fang2:1'), 2 * hit(640 * 1.8));
    near(damage('fuze:2'), 5 * hit(835 * 4.8));
    near(damage('panda:1'), hit(685));
    near(damage('peacok:1'), 0.95 * hit(951 * 2) + 0.05 * hit(951 * 8));
    near(damage('peacok:2'), 0.5 * 951 * 3.5 * 0.8);
    near(damage('kroos:1', 1, 7), 2 * (0.8 * hit(425 * 1.4) + 0.2 * hit(425 * 1.4 * 1.5)));
    near(damage('glacus:2'), 540 * 4 * 0.8);
    near(damage('sddrag:2'), hit(632 * 1.8) + 632 * 1.8 * 0.35 * 0.8);
  }
});

test('percent interval changes are applied to the original attack time before rounding', () => {
  const rate = (key: string) => calculate(build(key), initialTarget).dps;
  near(rate('asbest:1'), 673 * 0.8 / 1.6);
  near(rate('asbest:2'), 673 * 1.9 * 0.8 * 30 / 67);
  near(rate('liskam:2'), 470 * 3 * 0.8 * 30 / 61);
  near(rate('ash:2'), physical(624 * 2.5) / 0.2);
  near(rate('chen2:1'), physical(853 * 2 * 1.5) * 30 / 64);
  near(rate('chen2:2'), physical(853 * 1.8, 230) * 30 / 64);
  near(rate('chen2:3'), 2 * physical(853 * 2 * 1.5, 180) * 30 / 64);
});

test('Horn keeps both Overload phases separate through mitigation, including the DEF crossover', () => {
  const buffs = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7];
  const intervals = [2.2, 2.2, 2.2, 1.6, 1.6, 1.6, 1, 1, 1, 1];
  for (const def of [400, 1700, 2200, 3000]) {
    const target = { ...initialTarget, def };
    for (const [index, bonus] of buffs.entries()) {
      const result = calculate(build('horn:3', index + 1), target);
      near(result.dps, (physical(1006 * (1.2 + bonus), def) + physical(1006 * (1.2 + 2 * bonus), def)) / 2 / intervals[index]);
    }
    near(calculate(build('horn:2'), target).damage,
      physical(1006 * 1.2 * 2.4, def) + 1006 * 1.2 * 0.6 * 0.8 / 2);
  }
});

test('summons, ammunition and other contextual damage are not extended into unsupported battle timelines', () => {
  const gg = build('gdglow:3');
  const r = calculate({ ...gg, variableMode: 1 }, initialTarget);
  near(r.damage, 3 * r.base * 1.8 * 1.1 * 0.95);
  assert.equal(r.coverage, 'partial');
  const bomb = calculate(build('wisdel:3'), initialTarget);
  const main = (687 + 90) * 2.8 * 2.2 * 1.15;
  near(bomb.damage, physical(main) + physical(main / 2) + physical((687 + 90) * 2.8 * 1.5));
  const ray = calculate(build('ray:3'), initialTarget);
  assert.equal(ray.dps, null);
  near(ray.damage, physical(ray.base * 1.2 * 3.3));
  assert.ok(damageTimeline(gg, initialTarget)?.ramp);
  assert.equal(damageTimeline({ ...gg, variableMode: 1 }, initialTarget), null);
  for (const key of ['wisdel:3', 'ash:2']) assert.ok(damageTimeline(build(key), initialTarget)?.ramp?.ammoCap);
});

test('opening strikes, finishers, shield deployments and deliveries stay out of repeating DPS', () => {
  const qiu = calculate({ ...build('qiubai:2'), control: 'one' }, initialTarget);
  near(qiu.damage, physical(768 * 2.4 * 0.8) + 768 * 2.4 * 0.4 * 0.8);
  near(qiu.effects[0].amount, 768 * 3 * 0.8);
  near(qiu.effects[1].amount, physical(768 * 2.4 * 3));
  const yu = calculate(build('yu:2'), { ...initialTarget, injuryRes: 40 });
  near(yu.damage, 715 * 3.9 * 0.8);
  near(yu.effects[0].amount, 715 * 3.9 * 0.8);
  near(yu.effects[1].amount, 715 * 3.9 * 0.4 * 0.8);
  near(yu.effects[2].amount, 715 * 3.9 * 0.12 * 0.6);
  const shield = calculate(build('jesca2:3'), initialTarget);
  near(shield.damage, physical(582 * 4.1));
  near(shield.effects[0].amount, physical(582 * 4.1 * 2.5));
  const cannon = calculate(build('angel2:3'), initialTarget);
  near(cannon.damage, 5 * physical(778 * 1.48 * 1.6));
  near(cannon.effects[0].amount, physical(778 * 1.48 * 2.5));
});

test('ally blasts, blocked-enemy hits and refreshing poison are per victim', () => {
  const blast = calculate(build('akkord:2', 10, 3), initialTarget);
  near(blast.damage, 3 * 740 * 1.75 * 0.8);
  near(blast.effects[0].amount, 740 * 1.75 * 0.25 * 0.8);
  const lord = calculate(build('ayer:2'), initialTarget);
  near(lord.damage, 745 * 0.8);
  near(lord.effects[0].amount, 745 * 1.7 * 0.8);
  const b = build('bluep:1', 10, 3);
  const poison = calculate(b, initialTarget);
  near(poison.damage, 2 * physical(610 * 2));
  near(poison.effects[0].amount, 75 * 0.8);
  near(calculate({ ...b, elite: 1, potential: 5 }, initialTarget).effects[0].amount, 40 * 0.8);
  assert.equal(calculate({ ...b, elite: 0 }, initialTarget).effects.length, 0);
});

test('Lemuen mitigates one central hit and each outer hit independently', () => {
  const r = calculate(build('lemuen:3', 10, 4), { ...initialTarget, def: 4500 });
  near(r.primaryDamage, physical(1301 * 4.5, 4500));
  near(r.damage, r.primaryDamage + 3 * physical(1301 * 3, 4500));
});

test('Logos ramps after each tick and applies the E2 debuff before RES', () => {
  for (const potential of [1, 3]) {
    const r = calculate({ ...build('logos:2'), potential }, initialTarget);
    const ticks = Array.from({ length: 40 }, (_, i) =>
      (761 * (0.75 + Math.min(i, 10) * 0.15) + (potential === 1 ? 150 : 165)) * 0.9);
    near(r.effects[0].amount, ticks[0]);
    near(r.effects[1].amount, ticks[10]);
    near(r.dps, ticks.reduce((sum, amount) => sum + amount, 0) / 20 + 2 * .4 * (761 * .6 + (potential === 1 ? 150 : 165)) * .9);
  }
});

test('Aak applies ally DEF to 15 fixed shots before the buff and never feeds them into enemy damage', () => {
  const allyOnly = build('haak:2');
  assert.equal(targetControls([allyOnly]).defenses.size, 0);
  for (const slot of [2, 3]) {
    const b = build('haak:' + slot);
    for (const rank of [1, 7, 10]) for (const allyDef of [0, 400, 475, 476, 900]) {
      const r = calculate({ ...b, rank, allyDef }, initialTarget);
      const perHit = Math.max(500 - allyDef, 25);
      assert.deepEqual(r.friendlyFire, { def: allyDef, damage: 15 * perHit, hits: 15, perHit, rawPerHit: 500 });
      assert.deepEqual(calculate({ ...b, rank, allyDef }, { ...initialTarget, def: 9999 }).friendlyFire, r.friendlyFire);
      if (slot === 2) {
        assert.equal(r.damage, 0);
        assert.equal(r.dps, null);
        assert.equal(damageTimeline(b, initialTarget), null);
      } else {
        near(r.damage, 0.75 * physical(r.atk) + 0.25 * physical(r.atk * 1.5));
        near(r.dps, r.damage / r.attackInterval);
      }
    }
  }
});

test('separate Arts hits respond to target RES without adding a RES axis to physical charts', () => {
  for (const key of ['bluep:1', 'qiubai:2']) {
    const b = build(key);
    assert.ok(targetControls([b]).defenses.has('res'), key);
    assert.deepEqual(chartControls([b], initialTarget, 'damage').axes, ['def'], key);
    const base = calculate(b, initialTarget);
    const resisted = calculate(b, { ...initialTarget, res: 60 });
    near(resisted.damage, base.damage);
    near(resisted.effects.find(e => e.type === 'Arts')!.amount, base.effects.find(e => e.type === 'Arts')!.amount / 2);
  }
});

test('Aak S1 weights the empowered attack after DEF at every promotion', () => {
  for (const elite of [0, 1, 2]) {
    const b = { ...build('haak:1'), elite };
    const r = calculate(b, { ...initialTarget, def: 650 });
    near(r.damage, physical(r.base, 650) * 0.75 + physical(r.base * [1.3, 1.4, 1.5][elite], 650) * 0.25);
    assert.equal(r.friendlyFire, null);
  }
});

test('Degenbrecher applies Frighten before the triggering strike, including S3’s finisher', () => {
  for (const potential of [1, 3, 5]) {
    const critical = potential >= 3 ? 1.65 : 1.6;
    const def = potential >= 5 ? 280 : 300;
    const s1 = calculate({ ...build('blkkgt:1'), potential }, initialTarget);
    const raw = s1.atk * 2.2;
    near(s1.damage, 1.71 * physical(raw) + 0.09 * physical(raw, def) + 0.2 * physical(raw * critical, def));
    for (const damageCondition of [false, true]) {
      const s2 = calculate({ ...build('blkkgt:2'), potential, damageCondition }, initialTarget);
      near(s2.damage, (damageCondition ? 3 : 2) * physical(s2.atk * 3.1 * critical, def));
    }
    const s3 = calculate({ ...build('blkkgt:3'), potential }, initialTarget);
    near(s3.damage, 10 * physical(s3.atk * 2.35 * critical, def) + physical(s3.atk * 3.3 * critical, def));
  }
});

test('Spuria rolls a second shot, stun, or penetration with equal odds after activation', () => {
  for (const skill of [1, 2]) for (const elite of [0, 1, 2]) for (const def of [0, 400, 900, 10000]) {
    if (!elite && skill === 2) continue;
    const r = calculate({ ...build('spuria:' + skill), elite }, { ...initialTarget, def });
    const regular = physical(r.atk, def);
    const pierce = physical(r.atk, def * (elite === 2 ? 0.2 : 0.4));
    const prob = [0.3, 0.5, 0.7][elite];
    near(r.damage, regular * (1 - prob) + (regular * 2 + regular + pierce) * prob / 3);
  }
});

test('Rosmontis S3 equipment reduces DEF separately from talent penetration for the main hit and shockwave', () => {
  for (const rank of [1, 7, 10]) for (const damageCondition of [true, false]) for (const casterDeployed of [true, false]) {
    const r = calculate({ ...build('rosmon:3', rank, 2), damageCondition, casterDeployed }, initialTarget);
    const atk = 748 * (1 + (rank === 10 ? 0.75 : rank === 7 ? 0.4 : 0.1) + (casterDeployed ? 0.08 : 0));
    const def = damageCondition ? 80 : 240;
    near(r.atk, atk);
    near(r.damage, 2 * (physical(atk, def) + physical(atk * 0.5, def)));
  }
});

test('fractional modifiers and exact half-frame boundaries use game frames', () => {
  for (const [key, frames] of Object.entries({
    'rosmon:2': 95, 'rosmon:3': 32, 'brownb:2': 9, 'mudrok:3': 34, 'glady:2': 81,
    'crow:2': 20, 'f12yin:3': 40, 'aosta:2': 104, 'siege:3': 62,
  })) near(calculate(build(key), initialTarget).attackInterval, frames / 30, key);
});

test('active talent rates replace the ordinary activation rate, and counters scale ATK once', () => {
  near(calculate(build('f12yin:3'), initialTarget).damage, 2 * (0.25 * physical(1264) + 0.75 * physical(1264 * 1.6)));
  near(calculate(build('dagda:1'), initialTarget).damage, 0.7 * physical(614 * 2.1) + 0.3 * physical(614 * 2.1 * 1.5));
  near(calculate(build('dagda:2'), initialTarget).damage, 2 * (0.4 * physical(614 * 1.35) + 0.6 * physical(614 * 1.35 * 1.5)));
});

test('separate coefficients and ranged penalties apply to the correct hits', () => {
  near(calculate(build('judge:1', 1), initialTarget).damage, physical(916) + 916 * 1.4 * 0.8);
  near(calculate(build('logos:1'), initialTarget).damage, (761 * 2 + 150 + .4 * (761 * 2 * .6 + 150)) * 0.9);
  near(calculate(build('ayer:1', 10, 4), initialTarget).damage, 3 * 745 * 1.6 * 0.8);
  near(calculate(build('oblvns:1'), initialTarget).damage, 785 * 4.22 * 0.8 * 0.8);
  near(calculate(build('oblvns:3'), initialTarget).damage, 2 * (physical(785 * 2.2 * 0.8) + 785 * 2.2 * 0.8 * 0.8));
});

test('Leizi the Thunderbringer keeps Physical attacks and tile-dependent Arts events separate', () => {
  for (const [slot, scale] of [[1, 3.55], [2, 1.5], [3, 3]]) {
    const r = calculate(build('leizi2:' + slot), initialTarget);
    const atk = 390 * 3 * 1.07;
    near(r.components.Physical, physical(atk * scale));
    near(r.components.Arts, slot === 1 ? 0 : (30 / 310) * atk * .8 * r.attackInterval);
    near(r.effects[0].amount, atk * 0.8);
    near(r.effects[1].amount, atk * 0.8);
    if (slot === 3) near(r.effects[2].amount, atk * 0.7 * 0.8);
  }
});

test('Burn, secondary projectiles and the ram use their own type and do not inflate the primary hit', () => {
  const fire = calculate(build('firwhl:1'), initialTarget);
  near(fire.damage, physical(fire.base * 1.12 * 1.85));
  near(fire.effects[0].amount, fire.base * 1.12 * 0.5 * 0.8);
  assert.deepEqual(fire.effects[0].condition, { key: 'effect.when.burnTick', params: { duration: 4 } });
  const blades = calculate(build('bibeak:1'), initialTarget);
  near(blades.damage, 2 * physical(blades.atk * 1.8));
  near(blades.effects[0].amount, blades.atk * 1.8 * 0.8);
  const ram = calculate(build('mcnist:3'), initialTarget);
  near(ram.damage, ram.base * 3.8 * 2.6 * 0.8);
  near(ram.effects[0].amount, physical(ram.base * 3.8 * 3));
  near(calculate(build('catap2:1'), initialTarget).attackInterval, 2.5);
});

test('Vigil S3 uses the owner’s ATK with Wolfpack-blocked DEF penetration on all three hits', () => {
  for (const potential of [1, 5]) {
    const r = calculate({ ...build('vigil:3'), potential }, initialTarget);
    near(r.components.Physical, 3 * physical(1.5 * r.atk, potential === 5 ? 200 : 225));
    near(r.components.Arts, 3 * r.atk * 0.5 * 0.8);
  }
});

test('enemy controls stay available for injury and conditional effects without direct HP damage', () => {
  const aura = build('cello:3');
  const result = calculate(aura, initialTarget);
  near(result.damage, 0);
  assert.ok(result.injury > 0);
  assert.equal(usesEnemyTarget(result), true);
  assert.deepEqual(targetControls([aura]).bursts, ['Necrosis']);
  assert.ok(targetControls([aura]).defenses.has('injuryRes'));
  assert.equal(usesEnemyTarget(calculate(build('haak:2'), initialTarget)), false);
  assert.equal(usesEnemyTarget(calculate(build('haak:3'), initialTarget)), true);
  assert.equal(usesEnemyTarget(calculate(build('demkni:1'), initialTarget)), false);
  for (const p of operators) for (const skill of p.skills) {
    const b = { ...createBuild(p, 1), skill: skill.slot };
    const r = calculate(b, initialTarget);
    if (r.available && (r.injury || r.periodic || r.summon?.injury || r.effects.length))
      assert.ok(usesEnemyTarget(r), p.id + ':' + skill.slot);
  }
});
