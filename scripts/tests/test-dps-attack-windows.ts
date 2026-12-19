import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget as target, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { attackReview } from '../audits/dps-attack-review';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
function build(key: string, settings: Partial<Build> = {}) {
  const [id, slot] = key.split(':');
  return normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), stage: 0, skill: Number(slot), ...settings });
}
function near(actual: number, expected: number, key = '') {
  assert.ok(Math.abs(actual - expected) < 1e-5, key + ' ' + actual + ' != ' + expected);
}
function sample(key: string, settings: Partial<Build> = {}, activation = 0, duration = 90, maxHp = 1e6) {
  const b = build(key, settings);
  const sim = simulateEnemyHp({ build: b, target, activation, duration, maxHp })!;
  const model = fullFightDamageTimeline(b, sim.phases, sim)!;
  const at = (time: number) => damageAtTime(model, time, sim.casts);
  const shots = sim.points.flatMap(({ hp, time }, i, points) => i && hp < points[i - 1].hp
    ? [{ time, damage: points[i - 1].hp - hp }] : []);
  return { ...calculate(b, target), b, sim, model, at, shots };
}

test('the 95 reviewed actions have an explicit disposition at every rank', () => {
  assert.equal(Object.keys(attackReview).length, 95);
  for (const [key, [status]] of Object.entries(attackReview)) for (let rank = 1; rank <= 10; rank++) {
    const b = build(key, { rank });
    const active = calculate(b, target);
    const model = damageTimeline(b, target, active);
    assert.equal(!!model, status === 'modeled', key + '/' + rank);
    if (!model) continue;
    near(model.skill!.duration, active.timing!.duration / 30, key);
    const casts = damageCasts(model, 0, 100, true, 2);
    for (let i = 1; i < casts.length; i++) assert.ok(casts[i].start >= casts[i - 1].end, key);
    // Santalla's final icicles can land 0.6 s after release.
    const duration = model.skill!.duration + (key === 'sntlla:2' ? .6 : 0);
    const run = simulateEnemyHp({ build: b, target, activation: 0, duration, maxHp: 1e6 })!;
    // A full, idle Indigo reserve may fire a Basic volley exactly on
    // S1 expiry. Compare only skill damage with the isolated activation.
    const end = key === 'indigo:1' ? run.points.find(p => p.time === model.skill!.duration)! : run.points.at(-1)!;
    const loss = 1e6 - end.hp;
    // These have independent HP gates, deployment damage or delayed cuts
    // past expiry. They cannot equal a stationary, isolated cast.
    if (['absin:2', 'brigid:2', 'chen3:3', 'delphn:1', 'delphn:2', 'ghost2:3', 'nearl2:3', 'varkis:2'].includes(key)) continue;
    near(loss, damagePerActivation(b, target, active)!, key + '/' + rank);
  }
});

test('delays are charged once and defensive healing does not suppress damage', () => {
  for (const key of ['aglna2:2', 'grabds:2', 'mudrok:3']) {
    const { timing, shots, at } = sample(key);
    near(at((timing!.delay - 1) / 30).dps, 0);
    near(shots[0].time, timing!.first / 30);
    near(shots[1].time, (timing!.first + timing!.period) / 30);
  }
  const medic = sample('folnic:2', {}, 5);
  near(medic.at(4).dps, 0);
  near(medic.shots[0].time, 6);
  near(medic.shots[0].damage, medic.primaryDamage);
  const knight = sample('blemsh:3');
  assert.ok(knight.hps! > 0);
  near(knight.shots[0].damage, knight.components.Physical + knight.components.Arts);
});

test('HP gates use actual health, leaving a healthy target untargetable by Absinthe S2', () => {
  const full = sample('absin:2', { damageCondition: true });
  near(full.at(5).dps, 0);
  assert.equal(full.shots[0].time, 31.6);
  const low = sample('absin:2', {}, 5, 10, 2400);
  near(low.shots[0].damage, 562.4);
  near(low.shots[3].damage, 2400 - 3 * 562.4);
  const laPluma = sample('crow:2', {}, 0, 5, 4000);
  near(laPluma.shots[3].damage, laPluma.atk + laPluma.base * .5 - target.def);
  const chen = sample('chen3:3');
  near(chen.shots[0].damage, chen.primaryDamage + 1e6 * .06 * .8);
  near(chen.at(.5).packetDamage, 1e6 * .06 * .8);
  const delphine = sample('delphn:2', {}, 0, 6);
  near(delphine.shots[0].damage, delphine.atk * .8 * 1.18);
  near(delphine.shots[1].damage, delphine.atk * .06 * .8 * 1.18);
  near(delphine.shots[3].damage, delphine.shots[0].damage + 2 * delphine.shots[1].damage);
});

test('contact effects stack, survive the window when applicable, and use their own clock', () => {
  const caster = sample('ascln:3');
  const ticks = caster.effects[0].amount;
  near(caster.shots[1].damage, ticks);
  near(caster.shots[3].damage, 2 * ticks);
  assert.ok(caster.shots.some(s => s.time > 45 && Math.abs(s.damage - 3 * caster.base * .10 * .8) < .001));
  const blocked = sample('aosta:2', { contacts: 1 });
  near(blocked.shots[1].time - blocked.shots[0].time, blocked.attackInterval);
  const doll = sample('ghost2:2');
  const aura = doll.shots.filter(s => s.time > 20 && s.time <= 40);
  assert.equal(aura.length, 20);
  near(aura[0].damage, doll.effects[0].amount);
  near(doll.shots.find(s => s.time > 40)!.time, 41.2);
  const c = sample('brigid:2');
  near(c.shots[0].damage, c.damage / 5);
  near(c.shots[1].time, 18 / 30);
  assert.ok(c.shots.some(s => s.time > 25 && s.time < 26));
});

test('the second half uses Overload, and later attacks benefit from applied Fragile', () => {
  const horn = sample('horn:3');
  near(horn.shots[0].damage, horn.atk - target.def);
  near(horn.shots[12].damage, horn.atk + horn.base * .7 - target.def);
  const wisdel = sample('wisdel:2');
  near(wisdel.shots[8].damage, wisdel.damage);
  near(wisdel.shots[9].damage, wisdel.timing!.overloadDamage!);
  const silver = sample('svash2:3');
  near(silver.shots[1].damage, silver.shots[0].damage * 1.3);
});

test('deployment, closing bursts and selected simultaneous companions use separate clocks', () => {
  const nearl = sample('nearl2:2', {}, 20);
  near(nearl.shots[0].time, 0);
  near(nearl.shots[0].damage, nearl.damage + nearl.effects[0].amount);
  assert.ok(nearl.shots.every(s => s.time < 27));
  const knight = sample('nearl2:3', {}, 5);
  near(knight.shots[0].damage, knight.effects[0].amount);
  near(knight.shots.find(s => s.time === 5)!.damage, knight.effects[1].amount);
  const qiubai = sample('qiubai:2', { targetCount: 3 });
  near(qiubai.shots[0].damage, qiubai.effects[0].amount);
  near(qiubai.at(0).packetDamage, 3 * qiubai.effects[0].amount);
  near(qiubai.shots.find(s => s.time === 5)!.damage, qiubai.effects[1].amount);
  const tecno = sample('tecno:2', { companions: 3 });
  near(tecno.shots[0].damage, 3 * tecno.effects[0].amount);
  near(tecno.shots[1].damage, tecno.primaryDamage);
  const permanent = damageCasts(sample('buildr:2').model, 0, 200, true);
  assert.equal(permanent.length, 2);
  assert.equal(permanent[1].end, Infinity);
});

test('probabilistic attack cycles carry mass to actual alternate release frames', () => {
  const shalem = sample('aprot2:1');
  near(shalem.shots[0].damage, shalem.atk * (.8 * .8 + .85 * .2));
  assert.ok(shalem.shots[1].damage > shalem.shots[0].damage);
  near(shalem.shots[3].damage, shalem.shots[4].damage);
  const spuria = sample('spuria:2');
  near(spuria.shots[0].damage, spuria.damage);
  near(spuria.shots[1].damage, spuria.damage * .8);
  const viviana = sample('vvana:2');
  near(viviana.shots[1].damage, viviana.damage * .2);
  near(viviana.shots[2].damage, viviana.damage * .8);
});

test('Iana’s hologram is idle and Mon3tr cannot recharge on assumed healing events', () => {
  for (const key of ['iana:2', 'monstr:3', 'folnic:2', 'mint:2', 'billro:2', 'sbell2:3']) {
    const { model, at, shots, sim } = sample(key, {}, 5);
    assert.equal(model.attackDps, 0);
    assert.equal(model.attackInterval, 0);
    near(at(4).dps, 0);
    assert.ok(at(6).dps > 0);
    const end = sim.casts[0].end;
    near(at(end + 1).dps, 0);
    assert.ok(shots.every(s => s.time >= 5 && s.time <= end));
    if (key === 'monstr:3') {
      assert.equal(model.recovery, undefined);
      assert.equal(damageCasts(model, 5, 180, true).length, 1);
    }
  }
});
