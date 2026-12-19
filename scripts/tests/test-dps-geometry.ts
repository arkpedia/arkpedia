import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile, type Target } from '../../lib/dps/calculator';
import { damageAtTime, damageCasts, damagePerActivation, damageTimeline, fullFightDamageTimeline, simulateEnemyHp, timelineSteps } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const slots = { nightm: 2, sntlla: 2, yato2: 3, orchd2: 3 };
type Id = keyof typeof slots;
const maxHp = 1e6;
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);

function sample(id: Id, settings: Partial<Build> = {}, overrides: Partial<Target> = {}) {
  const target = { ...initialTarget, ...overrides };
  const character = roster.find(p => p.id === id)!;
  const build = normalize({ ...createBuild(character, 1), skill: slots[id], stage: 0, ...settings });
  const result = calculate(build, target);
  const total = damagePerActivation(build, target, result)!;
  const model = damageTimeline(build, target)!;
  const packets = model.ramp!.castPackets!;
  const casts = damageCasts(model, 0, 17);
  const steps = timelineSteps(model, casts, 17)!;
  const at = (time: number) => damageAtTime(model, time, casts, steps);
  const hp = (duration: number) => maxHp - simulateEnemyHp({ build, target, activation: 0, duration, maxHp })!.points.at(-1)!.hp;
  return { build, target, result, total, model, packets, steps, at, hp };
}

test('Nightmare settles five-frame travel on the next two-frame update and uses rank duration and target caps', () => {
  const durations = [5, 5, 5, 6, 6, 6, 7, 8, 9, 10];
  for (let i = 0; i < durations.length; i++) {
    const { result, total, packets, hp } = sample('nightm', { rank: i + 1, targetCount: 20 }, { moveSpeed: 1.5 });
    const count = [3, 3, 3, 3, 3, 3, 3, 4, 4, 5][i];
    assert.equal(result.targetCount, count);
    near(total, durations[i] * 1.5 * .4 * 1200 * count);
    near(packets.at(-1)!.offset, 22 / 30 + durations[i]);
    near(hp(27 / 30), 0);
    near(hp(28 / 30), 120);
    near(hp(32 / 30), 240);
  }
  const still = sample('nightm', { moveSpeed: 0 }, { moveSpeed: 2 });
  assert.equal(still.total, 0);
  assert.equal(still.packets.length, 0);
  near(still.hp(1.8), 0);
  near(still.at(0).dps, 0);
  assert.ok(still.hp(5) > 0); // the operator still performs normal attacks
  near(sample('nightm', {}, { moveSpeed: 0 }).total, 0);
  near(sample('nightm', { moveSpeed: 2 }, { moveSpeed: 0 }).total, 9600);
});

test('Nightmare keeps her S2-equipped ATK on ordinary attacks without scaling True damage', () => {
  for (const [elite, stage, bonus] of [[1, 0, .09], [2, 0, .15], [2, 1, .15], [2, 2, .18], [2, 3, .20]]) {
    for (const potential of [1, 5]) {
      const options = { elite, stage, potential, moduleTalentActive: true };
      const { result, model, hp, at } = sample('nightm', { ...options, moveSpeed: 0 });
      const expected = result.base * (1 + bonus + (potential === 5 ? .03 : 0)) * .8;
      near(at(2).dps * model.attackInterval, expected);
      near(hp(1.81 + model.attackInterval), expected);
      near(sample('nightm', options).total, (elite === 1 ? 7 : 10) * .4 * 1200);
    }
  }
});

test('Nightmare CCR-Y gains one SP on each normal attack against Elite and Boss enemies', () => {
  for (const stage of [0, 1, 2, 3]) {
    for (const tier of ['Grunt', 'Elite', 'Boss'] as const) {
      const { model } = sample('nightm', { stage }, { tier });
      const bonus = stage && tier !== 'Grunt';
      assert.equal(model.recovery?.attackBonus, bonus ? 1 : undefined);
      const [first, second] = damageCasts(model, 0, 60, true);
      const charge = bonus ? 8 * (stage === 1 ? 47 : 46) / 30 : 20;
      near(first.start, charge);
      near(second.start, 2 * charge + 1.8);
    }
  }
});

test('Santalla weights each landing by row and depth, then carries paired Cold into later hits', () => {
  const center = sample('sntlla', {}, { frozenImmune: true });
  const hit = center.result.primaryDamage;
  near(center.total, hit * 30 * .75);
  near(center.hp(17 / 30), 0);
  near(center.hp(.6), hit * .75);
  near(center.at(.6).dps, hit * .75);
  near(center.packets.at(-1)!.offset, 15.1); // the last icicle falls after the skill ends
  near(sample('sntlla', { tileDistance: 3, freezeImmune: true }).total, hit * 30 * .5);
  const side = sample('sntlla', { sideTile: true, targetCount: 3, freezeImmune: true });
  near(side.total, hit * 20 * .75 * 3);
  near(side.hp(1.1), hit * .75); // second icicle lands on the opposite side
  assert.deepEqual(side.packets.slice(0, 3).map(p => p.offset), [.6, 1.6, 2.1]);
  const auto = sample('sntlla', { freezeImmune: false }, { frozenImmune: true });
  const frozenHit = calculate(auto.build, { ...auto.target, res: auto.target.res - 15 }).primaryDamage;
  near(auto.packets[1].damage, .75 * hit);
  near(auto.packets[2].damage, .75 * (hit + .75 ** 2 * (frozenHit - hit)));
  assert.ok(auto.total > center.total);
  near(sample('sntlla', {}, { res: 0 }).total, sample('sntlla', { freezeImmune: true }, { res: 0 }).total);
});

test('Santalla applies the selected deployment-age bonus to normal splash attacks before and after S2', () => {
  for (const stage of [0, 3]) {
    const { model, result, hp, at } = sample('sntlla', { stage, targetCount: 3, damageCondition: true });
    const hit = result.base * (stage ? 1.20 : 1.15) * .8;
    near(at(16.5).dps * model.attackInterval, hit * 3);
    const before = damageAtTime(model, 2, damageCasts(model, 5, 20));
    near(before.dps * model.attackInterval, hit * 3);
    near(hp(18) - hp(17), hit);
  }
});

test('Kirin R Yato rushes on deployment, extends per contact, and tracks primary damage separately', () => {
  const { result, packets, model, hp, total } = sample('yato2');
  near(result.components.Arts, result.atk * 3 * .2 * .8);
  near(total, result.damage * 5);
  assert.deepEqual(packets.map(p => p.offset * 30), [2, 3, 4, 5, 6]);
  assert.deepEqual(damageCasts(model, 8, 120, true), [{ start: 0, end: 14 / 30 }]);
  near(hp(1 / 30), 0);
  near(hp(2 / 30), result.damage);
  near(hp(6 / 30), total);
  const out = sample('yato2', { tileDistance: 3 });
  near(out.total, 0);
  near(out.hp(.5), 0);
  near(out.at(0).dps, 0);
  const line = sample('yato2', { targetCount: 5, targetSpacing: 1 });
  near(line.model.skill!.duration, 19 / 30);
  near(line.hp(.8), total);
  assert.ok(line.total > total * 3);
  near(sample('yato2', { targetCount: 3, targetSpacing: 0 }).total, 3 * total);
});

test('Orchid uses charge, flight distance, both damage types, rank force and selected or imported weight', () => {
  const heavy = sample('orchd2', { activationIndex: 1 }, { massLevel: 5 });
  near(heavy.total, 3 * (heavy.result.components.Physical + heavy.result.components.Arts));
  near(heavy.hp(94 / 30), 0);
  near(heavy.hp(95 / 30), heavy.result.primaryDamage);
  near(heavy.hp(97 / 30), heavy.total);
  const first = sample('orchd2', { moduleTalentActive: true, tileDistance: 3 });
  near(first.packets[0].offset, heavy.packets[0].offset + (20 + 6) / 30);
  const light = sample('orchd2', { weight: 0 }, { massLevel: 5 });
  near(light.total, 6 * light.result.primaryDamage);
  near(sample('orchd2', {}, { massLevel: 0 }).total, light.total);
  assert.ok(sample('orchd2', { weight: 0, rank: 9 }).packets.length < light.packets.length);
  assert.equal(sample('orchd2', {}, { massLevel: -2 }).packets.length, sample('orchd2', {}, { massLevel: -1 }).packets.length);
  const pair = sample('orchd2', { activationIndex: 1, weight: 5, targetCount: 2, targetSpacing: 2 });
  near(pair.packets[3].offset, heavy.packets[0].offset + .2);
  near(pair.total, heavy.total * 2);
  near(pair.hp(4), heavy.total);
  assert.equal(damageCasts(pair.model, 5, 120, true).length, 1);
});

test('Kirin Bolts persist while Archdemon Mode drops its EXE-X bonuses in two stages', () => {
  const x = sample('yato2', { stage: 3 });
  near(x.result.atk, x.result.base * 1.2);
  const end = x.model.skill!.duration;
  const hit = (atk: number) => atk - x.target.def + atk * .2 * .8;
  near(x.at(end + 9.99).dps * x.result.attackInterval, hit(x.result.base * 1.15));
  near(x.at(end + 10).dps * x.result.attackInterval, hit(x.result.base));
  const y = sample('yato2', { stage: 3, alternateModule: true, moduleActive: true });
  near(y.result.atk, y.result.base * 1.23);
  y.packets.forEach(({ damage }, i) => near(damage, y.result.damage + i * .05 * y.result.components.Arts));
  const cap = sample('yato2', { stage: 3, alternateModule: true, moduleActive: true, moduleTalentActive: true });
  cap.packets.forEach(({ damage }) => near(damage, y.result.damage + .5 * y.result.components.Arts));
  // Five slashes and five following attacks have filled the module.
  near(y.at(6).dps, cap.at(6).dps);
});

test('Orchid first cast takes longer, while Coating starts only on activation and can persist into later casts', () => {
  const first = sample('orchd2', { moduleTalentActive: true });
  const later = sample('orchd2', { moduleTalentActive: true, activationIndex: 1 });
  const off = sample('orchd2', { moduleTalentActive: false });
  near(first.model.skill!.duration, off.model.skill!.duration);
  near(first.model.skill!.duration - later.model.skill!.duration, 20 / 30);
  near(first.total, later.total);
  assert.ok(first.total > off.total);
  const rates = (model: typeof first.model) => {
    const casts = damageCasts(model, 5, 100);
    const steps = timelineSteps(model, casts, 100);
    return [1, 7, 12, 95].map(t => damageAtTime(model, t, casts, steps).dps);
  };
  const [before, during, after, spent] = rates(first.model);
  near(before, rates(off.model)[0]);
  near(during, 0);
  assert.ok(after > before);
  near(spent, before);
  near(rates(later.model)[0], after);
});

test('Blocked contacts cannot apply Rupture, Freeze, EXE-Y stacks, extra dash range or knockback', () => {
  function interrupted({ build, target }: ReturnType<typeof sample>, until: number, duration: number) {
    const model = fullFightDamageTimeline(build, [
      { start: 0, name: 'Shield', target, state: 'invulnerable' },
      { start: until, name: 'Exposed', target, state: 'active' },
    ])!;
    const events = timelineSteps(model, damageCasts(model, 0, duration), duration)!;
    const sum = events.reduce((n, e) => n + (e.packetDamage ?? 0), 0);
    const { def, res } = target;
    const hp = simulateEnemyHp({ build, target, activation: 0, maxHp, duration, fight: [
      { name: 'Shield', def, res, invulnerable: true, ends: { duration: until } },
      { name: 'Exposed', def, res },
    ] })!;
    near(maxHp - hp.points.at(-1)!.hp, sum);
    return sum;
  }
  near(interrupted(sample('nightm'), 1.5, 3), 0);
  near(interrupted(sample('nightm'), .7, 1), 80); // exposed before release
  const ice = sample('sntlla');
  near(interrupted(ice, 1.5, 1.7), .75 * ice.result.primaryDamage);
  const EXE = sample('yato2', { stage: 3, alternateModule: true });
  near(interrupted(EXE, .15, .2), 2 * EXE.result.damage + .05 * EXE.result.components.Arts);
  near(interrupted(sample('yato2', { tileDistance: 2.5 }), .3, .7), 0);
  const bow = sample('orchd2', { weight: 0 });
  near(interrupted(bow, 118 / 30, 4.2), 0); // arrow has passed the unpushed target
});

test('All four schedules reconcile Timeline packet damage with activation totals at every rank and module stage', () => {
  for (const id of Object.keys(slots) as Id[]) {
    for (let rank = 1; rank <= 10; rank++) {
      for (const alternateModule of id === 'yato2' ? [false, true] : [false]) {
        for (let stage = Number(alternateModule); stage <= 3; stage++) {
          const { total, steps, packets, build, target } = sample(id, { rank, alternateModule, stage, targetCount: 4 });
          assert.ok(total > 0);
          assert.ok(packets.every(({ offset, damage }, i) => offset >= (packets[i - 1]?.offset ?? 0)
            && (damage > 0 || id === 'nightm' && i === 0 && offset === 22 / 30)));
          near(steps.reduce((sum, step) => sum + (step.packetDamage ?? 0), 0), total);
          const raw = { ...build, targetCount: 4 };
          near(damagePerActivation(raw, target, calculate(raw, target))!, total);
        }
      }
    }
  }
});
