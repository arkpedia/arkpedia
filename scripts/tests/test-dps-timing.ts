import { inEnglish } from '../../lib/dps/strings';
import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import table from '../../config/dps-timing.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { damageCasts, damagePerActivation, damageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { healingMeasures } from '../../lib/dps/healing';
import { frame } from '../../lib/dps/skillCasts';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { activationOptions } from '../../lib/dps/timing';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 400, res: 20 };
function sample(key: string, options?: Partial<Build>) {
  const [id, slot] = key.split(':');
  const b = normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), stage: 0, skill: +slot, ...options });
  const r = calculate(b, target);
  return { b, r, plan: r.timing!, total: damagePerActivation(b, target, r),
    healing: r.healing && healingMeasures(b, r.healing, 1).totalHealing };
}
function near(value: number | null, expected: number) {
  assert.ok(value !== null && Math.abs(value - expected) < 0.00001, String(value) + ' != ' + expected);
}

test('every modeled archive rank has a bounded release schedule or an explicit reason to withhold its total', () => {
  let checked = 0;
  for (const p of profiles) for (const skill of p.skills) {
    const key = p.id + ':' + skill.slot;
    if (!skill.useArchiveAction) continue;
    assert.ok(key in table, key);
    for (const [index, action] of (skill.archive?.actions ?? []).entries()) {
      if (!action) continue;
      const b = { ...createBuild(p, 1), stage: 0, skill: skill.slot, rank: index + 1 };
      for (let activationIndex = 0; activationIndex < (activationOptions(b)?.length ?? 1); activationIndex++) {
        const build = { ...b, activationIndex };
        const result = calculate(build, target);
        const timing = result.timing;
        assert.ok(timing, key);
        const total = damagePerActivation(build, target, result);
        assert.ok(total === null || Number.isFinite(total) && total >= 0, key);
        if (result.healing) {
          const value = healingMeasures(build, result.healing, 3).totalHealing;
          assert.ok(value === null || Number.isFinite(value) && value >= 0, key);
        }
        const { kind, first, count, duration, period, releases } = timing;
        if (kind === 'attack' || kind === 'tick') {
          assert.ok(Number.isInteger(first) && first >= timing.delay && first < duration, key);
          assert.ok(Number.isInteger(period) && period > 0 && count > 0, key);
          if (releases) {
            assert.equal(releases.length, count);
            assert.ok(releases.every((t, i) => t < duration && (!i || releases[i - 1] < t)), key);
          } else {
            assert.ok(first + (count - 1) * period < duration && first + count * period >= duration, key);
          }
        } else if (kind === 'ammo') {
          assert.equal(first + (count - 1) * period, duration);
          assert.ok(count > 0 && count <= timing.ammo);
        } else if (kind === 'cast') assert.equal(count, 1);
        else if (['catap2:1', 'nightm:2', 'orchd2:3', 'yato2:3'].includes(key)) {
          const packets = damageTimeline(build, target, result)!.ramp!.castPackets!;
          assert.ok(packets.length > 0, key);
          near(total, packets.reduce((sum, event) => sum + event.damage, 0));
        }
        else if (key === 'lemuen:3') near(total, result.damage * timing.ammo);
        else assert.equal(total, null, key);
        checked++;
      }
    }
  }
  assert.ok(checked >= 7074);
});

test('scripted startup is spent before the first action, including a delayed healing stance', () => {
  const mudrock = sample('mudrok:3');
  assert.deepEqual([mudrock.plan.delay, mudrock.plan.period, mudrock.plan.count], [300, 34, 18]);
  near(mudrock.total, mudrock.r.damage * 18);
  assert.equal(sample('aglna2:2').plan.delay, 75);
  assert.equal(sample('aphris:3').plan.delay, 90);
  assert.equal(sample('grabds:2', { rank: 1 }).plan.delay, 90);
  assert.equal(sample('grabds:2').plan.delay, 150);
  const gummy = sample('sunbr:2');
  assert.equal(gummy.plan.delay, 300);
  near(gummy.healing, 8 * 783);
});

test('ammo consumption is per volley and does not depend on target count or number of hits', () => {
  for (const [key, count] of [['wisdel:3', 6], ['chen2:3', 16], ['horn:2', 10], ['angel2:2', 40], ['angel2:3', 10],
    ['typhon:3', 10], ['aurora:2', 9], ['ash:2', 31]] as const) {
    const { total, plan, r } = sample(key, { targetCount: 3 });
    assert.equal(plan.count, count, key);
    // The first projectile deals 160% of its normal ATK. Before the
    // fifth, DEF is still 90%, 80%, 70%, 60% rather than the capped 50%.
    const opening = key === 'typhon:3' ? 1155 * 1.75 * .6 - 400 * (.4 + .3 + .2 + .1) : 0;
    // A solo Ash stuns for 4 seconds. Aurora needs two Cold applications
    // before the next attack can use the Frozen multiplier.
    const boosted = key === 'ash:2' ? 20 : key === 'aurora:2' ? 3 : count;
    near(total, r.damage * boosted + (r.atk - 400) * (count - boosted) + opening);
  }
  assert.equal(sample('typhon:3', { rank: 1 }).plan.count, 6);
  const executor = sample('excu2:3');
  const shot = (n: number) => 777 * (2.8 + .06 * n) - 400;
  const ramp = Array.from({ length: 17 }, (_, i) => shot(i) + (.2 + .05 * i) * shot(i + 1));
  near(executor.total, ramp.reduce((a, b) => a + b, 0) + 777 * (2.8 + .06 * 17) * 2.5 - 400);
  near(executor.healing, 17 * 1.6 * 150);
  const medic = sample('kalts2:2');
  near(medic.healing, medic.r.healingPerHeal! * 10);
});

test('field ticks, landing hits and one-shot effects contribute exactly once', () => {
  for (const [key, count] of [['glady:3', 6], ['pasngr:3', 8], ['hbound:2', 35], ['greyy2:2', 8],
    ['reed2:2', 14], ['logos:2', 40]] as const) {
    const { plan, r, total } = sample(key);
    assert.equal(plan.count, count, key);
    near(total, r.damage * count + (key === 'pasngr:3' ? 2 * 774 * .8 : 0));
  }
  near(sample('pasngr:3', { position: 1 }).total, 774 * .8 * 1.5 * 8);
  near(sample('qanik:2').total, 695 * .8 * (14 * .75 + 3));
  near(sample('texas2:3').total, 790.8 * .8 * (8 * 1.3 + 2 * 1.65) + 9 * (790.8 - 400));
  for (const key of ['hsgma2:2', 'wang:1', 'lemuen:2']) assert.equal(sample(key).total, null, key);
});

test('repeat activations use their own duration, targets and operands, without mutating rank data', () => {
  const later = { activationIndex: 1, targetCount: 3 };
  const thorns = sample('thorns:3', later);
  near(thorns.r.atk, 741 * 2.2);
  assert.equal(thorns.total, null);
  assert.equal(damageTimeline(thorns.b, target)?.skill?.duration, Infinity);
  const first = sample('thorns:3');
  near(first.r.atk, 741 * 1.6);
  near(first.total, 29 * (741 * 1.6 - 400) + 29 * 125 * .8);
  assert.equal(sample('typhon:2', later).total, null);
  assert.equal(sample('chen2:2', later).plan.count, 20);
  assert.equal(sample('chen2:2').plan.count, 8);
  const tequila = sample('takila:2', later);
  assert.equal(tequila.plan.duration, 900);
  assert.equal(tequila.r.targetCount, 3);
  assert.equal(sample('takila:2', { targetCount: 3 }).r.targetCount, 2);
});

test('Ceobe ramps Reap after each attack and applies RES ignore to that packet on S2 and S3', () => {
  for (const [stage, base, start] of [[2, 812, .45], [3, 822, .5]]) {
    for (const skill of [2, 3]) {
      const { r, total, plan } = sample('cerber:' + skill, { stage });
      const direct = skill === 2 ? base * .9 : base * 3.1 - 400;
      const count = skill === 2 ? 75 : 37;
      assert.equal(plan.count, count);
      near(r.damage, direct + 400 * start * .9);
      const hits = Array.from({ length: count }, (_, i) => direct + 400 * (start + Math.min(i, 5) * .05) * .9);
      near(total, hits.reduce((a, b) => a + b, 0));
    }
  }
});

test('speed stacks change the number of releases, and poison ramps without extrapolating beyond expiry', () => {
  const ines = sample('ines:2');
  assert.equal(ines.plan.count, 17);
  near(ines.total, 17 * ines.r.damage + 16 * 90);
  const viy = sample('veen:2');
  assert.equal(viy.plan.count, 19);
  near(viy.total, 1510 * .8 * (19 + .15 * (36 + 90)));
  const poison = sample('puzzle:2');
  near(poison.total, 13 * (606 - 400) + (2 + 4 + 6 + 7 + 9 + 10 + 10) * .15 * 606 * .8);
  assert.equal(sample('puzzle:2', { dotStacks: 1 }).total, poison.total);
});

test('automatic replacement attacks wait for an eligible attack and never recharge on their own release', () => {
  const model = { attackDps: 100, attackInterval: 1.2, skill: null, opening: { label: sample('haak:1').r.source, damage: 400 },
    recovery: { cost: 3, initial: 1, automatic: true, kind: 'time' as const, nextAttack: true } };
  const times = damageCasts(model, 10, 12, true).map(c => frame(c.start));
  assert.deepEqual(times, [72, 180, 288]);
});

test('HP steps through discrete attacks and respects first release, expiry and primary target', () => {
  const aak = sample('haak:1');
  const maxHp = 100000;
  const run = simulateEnemyHp({ build: aak.b, target, maxHp, activation: 0, duration: 30 })!;
  near(run.points.at(-1)!.hp, maxHp - aak.total!);
  const lethal = simulateEnemyHp({ build: aak.b, target, maxHp: 500, activation: 0, duration: 30 })!;
  near(lethal.defeatedAt!, 1);
});

test('the owner and summon have independent action counts on each Kal’tsit skill', () => {
  for (const [slot, heals] of [[2, 14], [3, 7]]) {
    const { r, plan, healing } = sample('kalts:' + slot);
    assert.equal(plan.count, 10);
    assert.equal(r.healingTiming?.count, heals);
    near(healing, r.healingPerHeal! * heals);
  }
});

test('Aak starts the full buff window after injection and Wis’adel changes fire modes at halfway', () => {
  const aak = sample('haak:3');
  assert.equal(aak.plan.duration, 600);
  near(aak.total, aak.r.damage * 23);
  const w = sample('wisdel:2');
  const strike = (scale: number) => Math.max(w.r.atk * scale - 400, w.r.atk * scale * .05);
  const late = 4 * (strike(1.15 * .8) + strike(1.15 * .4) + .15 * strike(1.5));
  near(w.total, 9 * w.r.damage + 9 * late);
  assert.equal(sample('wisdel:2', { targetCount: 2 }).total, null);
});

test('Lemuen consumes one round per full aim, Morph Slash has volleys without a common rate', () => {
  const aimed = sample('lemuen:2', { variableMode: 1 });
  assert.equal(sample('lemuen:2').total, null);
  assert.equal(aimed.plan.duration, 105 + 6 * (105 + 36));
  near(aimed.total, 7 * (aimed.r.atk * 4.25 - 400) * 1.15);
  for (const variableMode of [0, 1, 2]) {
    const volley = sample('catap2:1', { variableMode });
    near(volley.total, 2 * 1673.6);
    assert.equal(volley.r.dps, null);
    assert.equal(volley.r.interval, null);
    near(volley.r.damage, (variableMode === 2 ? 2 : 1) * 1673.6);
  }
});

test('stun and ASPD theft average discrete release counts across all reachable paths', () => {
  const memo = new Map<number, number>();
  function spuria(frame: number): number {
    if (frame >= 600) return 0;
    if (!memo.has(frame)) memo.set(frame, 1 + .8 * spuria(frame + 28) + .2 * spuria(frame + 56));
    return memo.get(frame)!;
  }
  function viviana(start: number, fast = false): number {
    if (start + (fast ? 6 : 9) >= 1050) return 0;
    if (fast) return 1 + viviana(start + 27, true);
    return 1 + .2 * viviana(start + 38, true) + .8 * viviana(start + 38);
  }
  const s = sample('spuria:2'), v = sample('vvana:2');
  near(s.total, spuria(1) * s.r.damage);
  near(v.total, viviana(0) * v.r.damage);
});

test('three fresh drones reset lock on each self-destruction only in the zero travel scenario', () => {
  const memo = new Map<number, number>();
  function scale(left: number, misses: number): number {
    if (!left) return 0;
    const key = 40 * left + misses;
    const p = .015 * (misses + 1);
    const contact = Math.min(1.1, .2 + misses * .15);
    if (!memo.has(key)) memo.set(key, p * (3 + scale(left - 1, 0)) + (1 - p) * (contact + scale(left - 1, misses + 1)));
    return memo.get(key)!;
  }
  assert.equal(sample('gdglow:3', { variableMode: 1 }).total, null);
  const g = sample('gdglow:3');
  near(g.total, 3 * 703.8 * .95 * scale(24, 0));
});

test('ammunition costs apply once per volley, with each Exusiai shell rolling independently', () => {
  const direct = sample('angel2:3');
  near(direct.total, 72115.2);
  assert.equal(direct.plan.ammo, 50);
  const inclusive = sample('angel2:3', { variableMode: 1 });
  near(inclusive.total, 72115.2 + 50 * .25 * (778 * 1.48 * 1.5 - 400));
  for (let rank = 1; rank <= 10; rank++) {
    const viy = sample('veen:3', { rank, damageCondition: true });
    const ordinary = sample('veen:3', { rank });
    assert.equal(viy.plan.count * 3, ordinary.plan.ammo);
    near(viy.total, viy.r.damage * ordinary.plan.ammo / 3);
  }
  const lemuen = sample('lemuen:2', { variableMode: 1, moduleTalentActive: true });
  near(lemuen.total, 8 * (1301 * 1.8 * 4.25 - 400) * 1.15);
  const equipped = sample('lemuen:2', { stage: 3, variableMode: 1, moduleTalentActive: true });
  near(equipped.total, 9 * (1421 * 1.88 * 4.25 - 400) * 1.15);
});

test('Ines steals a flat ATK bonus exactly once, either before activation or after the first hit', () => {
  for (const stage of [0, 1, 2, 3]) for (const potential of [1, 5]) {
    const first = sample('ines:2', { stage, potential });
    const prior = sample('ines:2', { stage, potential, moduleTalentActive: true });
    const stolen = [90, 90, 100, 110][stage] + (potential === 5 ? 10 : 0);
    near(prior.r.damage, first.r.damage + stolen);
    near(first.total, first.plan.count * first.r.damage + (first.plan.count - 1) * stolen);
    near(prior.total, first.total! + stolen);
  }
});

test('every ramp step applies the front row before DEF and damage talents after DEF', () => {
  near(sample('kichi:1', { stage: 3, moduleActive: true, talentStacks: 4 }).total, 41099.52);
  near(sample('kichi:1', { stage: 3, talentStacks: 4 }).total, 22717.2);
  near(sample('pepe:3', { stage: 3, moduleActive: true }).total, 142253.365);
  for (const alternateModule of [true, false]) {
    const r = sample('excu2:3', { stage: 3, alternateModule, talentStacks: 4 });
    let total = 0;
    const raw = (n: number) => r.r.base * (2.8 + (alternateModule ? .12 : 0) + .06 * n);
    for (let n = 0; n < 20; n++) total += raw(n) - 400 +
      Math.min(1, (alternateModule ? .2 : .35) + .05 * n) * (raw(n + 1) - (alternateModule ? 400 : 100));
    near(r.total, total + 2.5 * raw(20) - 400);
  }
});

test('SilverAsh applies Fragile after the first hit and Aroma only gets one first hit per target', () => {
  const ash = sample('svash2:3');
  near(ash.total, ash.r.damage * (1 + 39 * 1.3));
  const aroma = sample('aroma:2', { moduleTalentActive: true, stage: 3, potential: 5 });
  near(aroma.total, aroma.r.damage * (aroma.plan.count - 1 + 1.25));
});

test('the front tile takes eight cuts before the blast, applying module scale before each DEF check', () => {
  const blast = sample('huang:3', { position: 1 });
  near(blast.total, 5540);
  near(sample('huang:3').total, 11580);
  const boosted = sample('huang:3', { stage: 3, moduleActive: true, moduleTalentActive: true });
  const cuts = Array.from({ length: 8 }, (_, i) => boosted.r.base * (1.06 + .8 * (i + 1) / 9) * 1.1 - 400);
  near(boosted.total, cuts.reduce((sum, cut) => sum + cut, boosted.r.damage));
});

test('opening sequences do not multiply ordinary follow-ups by the number of opening victims', () => {
  near(sample('amiya2:2').total, 702 * 1.14 * (9 * 2.2 * .8 + 4.4 + 25));
  near(sample('kafka:2', { targetCount: 3 }).total, 525 * 1.15 * .8 * (3 * 4 + 16));
  near(sample('provs:2', { targetCount: 4 }).total, 578 * .8 * (4 * 3.5 + 14));
  near(sample('beewax:2', { targetCount: 4 }).total, 805 * .8 * 4 * (3 + 10));
  near(sample('aosta:1', { contacts: 1 }).total, sample('aosta:1').r.damage * 22);
  near(sample('aosta:2').total, 7 * (756 * 1.7 - 400) + 21 * 756 * 1.7 * .18 * 2 * .8);
  near(sample('ascln:2').total, 11 * (954 * 2.3 - 400) + 90 * 954 * 2.3 * .1 * .8);
});

test('independent owner and summon intervals add damage once with each defense applied separately', () => {
  const raid = sample('radian:2', { companions: 1 });
  near(raid.total, raid.r.damage * raid.plan.count + 16 * 486 * 1.8 * .8);
  const crabs = sample('bstalk:2', { companions: 2, actors: 4 });
  near(crabs.total, crabs.r.damage * crabs.plan.count + 15 * (crabs.r.base * 1.5 - 400));
  const sleep = sample('blkngt:2', { companions: 1 });
  near(sleep.total, sleep.r.damage * sleep.plan.count + 6 * (sleep.r.base - 400));
  const dusk = sample('dusk:3', { companions: 1 });
  near(dusk.total, dusk.r.damage * dusk.plan.count + 32 * 398 * .8);
  const puppet = sample('tecno:2', { companions: 3, stage: 3 });
  near(puppet.r.atk, puppet.r.base * 1.15);
  near(puppet.total, puppet.r.damage * puppet.plan.count + 3 * 16 * (298 + 100) * .8);
  const device = sample('mcnist:1', { companions: 1 });
  near(device.total, device.r.damage * device.plan.count + 5 * (600 - 400));
});

test('Kazemaru S2 applies its skill ATK before the arrival burst and ignores lethal substitute upgrades', () => {
  for (const stage of [0, 3]) {
    const r = sample('kazema:2', { companions: 1, stage });
    near(r.total, r.r.damage * r.plan.count + 17 * (772 * 2.2 - 400) + 772 * 2.2 * 2.7 * .8);
  }
  const early = sample('kazema:2', { companions: 1, elite: 1, level: 1, rank: 1 });
  near(early.r.effects[0].amount, 481 * (early.r.atk / early.r.base) * 2.25 * .8);
});

test('Muelsyse counts copies separately, and only the melee form regenerates', () => {
  const m = sample('mlyss:2', { copyForm: 1, copyAtk: 800, copyFrames: 36, healingAllyMaxHp: 4500 });
  const ownerGain = Array.from({ length: 15 }, (_, i) => 10 * Math.ceil((11 + 30 * i) / 36)).reduce((a, b) => a + b);
  near(m.total, m.r.damage * m.plan.count + 13 * (800 * 1.5 - 400) + 20 * (12 * 13 / 2) + ownerGain);
  const capped = sample('mlyss:3', { copyForm: 1, copyAtk: 800, copyFrames: 36, copyTheft: 25 });
  near(capped.total, (capped.r.damage + 250) * capped.plan.count + 13 * (800 * 1.5 + 250 - 150));
  const split = sample('mlyss:2', { copyForm: 4, copyAtk: 600, copyFrames: 30, copyCount: 1, copySplits: true });
  near(split.total, split.r.damage * split.plan.count + (1 + 2 + 3) * 5 * 2 * 600 * 1.5 * .8);
  near(m.r.hps, 4500 * .05);
  const r = sample('mlyss:2', { copyForm: 4, copyAtk: 600, copyFrames: 30, copyCount: 3 });
  near(r.total, r.r.damage * r.plan.count + 3 * 15 * 2 * 600 * 1.5 * .8);
  assert.equal(r.r.healing, null);
});

test('Revenant, turret shots and special Servant skill have their own triggers', () => {
  const shadow = sample('wisdel:3').r.effects.find(e => inEnglish(e.label) === 'Revenant’s Shadow')!;
  near(shadow.amount, 777 * .8);
  assert.equal(shadow.activation, undefined);
  const turret = sample('ironmn:3').r;
  near(turret.effects.find(e => inEnglish(e.label) === 'Turret strike')!.amount, turret.atk * 3 - 400);
  near(turret.effects.find(e => inEnglish(e.label) === 'Turret splash')!.amount, turret.atk * 1.5 - 400);
  const special = sample('necras:3', { servantUpgrades: 2 }).r;
  near(special.healingPerHeal, 1850 * 4.6 * .2);
  near(special.effects.find(e => inEnglish(e.label) === 'Special Servant skill')!.amount, 308 * 4.6 * 1.2 * .8);
});

test('additional damage in the skill window is applied on the correct clock', () => {
  const carnelian = sample('billro:3', { contacts: 1 });
  near(carnelian.total, Array.from({ length: 11 }, (_, i) =>
    926 * (1 + 2.8 * i / 10) * .8 * (1 + .2 * Math.min(i, 5))).reduce((a,b) => a + b, 0));
  near(sample('pianst:2', { contacts: 10 }).total, 665 * 4 * (12 + 2.5) * .8);
  near(sample('brigid:1', { contacts: 3 }).total, 4 * (715 * 1.3 - 400));
  near(sample('iana:2', { contacts: 1 }).total, (758 - 400) * (27 * 1.2 + 7));
  near(sample('firwhl:2').total, 16 * 932 * 1.12 * .85 * .8);
  near(sample('firwhl:2', { contacts: 1 }).total, 6 * (932 * 1.12 - 400));
  assert.ok(sample('glaze:2').plan.first < sample('glaze:2', { position: 1 }).plan.first);
});

test('Amiya adds kill stacks after each late opening kill, including later True attacks', () => {
  for (const contacts of [0, 1, 2, 3]) {
    const bonus = 702 * .4;
    const extraOpening = bonus * (Math.max(0, contacts - 2) * 2.2 * .8 + Math.max(0, contacts - 1) * 4.4);
    near(sample('amiya2:2', { contacts }).total, 702 * 1.14 * (9 * 2.2 * .8 + 4.4 + 25) + extraOpening + 25 * contacts * bonus);
  }
});

test('Lightchaser returns to the first enemy on a two-target chain and releases only once on a lone enemy', () => {
  const single = sample('halo2:1');
  const pair = sample('halo2:1', { targetCount: 2 });
  const group = sample('halo2:1', { targetCount: 3 });
  near(pair.r.damage, single.r.damage * 3);
  near(pair.r.primaryDamage, single.r.damage * 2);
  near(group.r.primaryDamage, single.r.damage);
  near(group.r.damage, pair.r.damage);
  near(pair.r.components.Arts, pair.r.damage);
  near(pair.total, pair.r.damage * pair.plan.count);
});

test('Greyy’s field and Leizi’s 31-frame clock omit generic Flinger and whole-second timing copy', () => {
  assert.ok(!sample('greyy2:2').r.note.some(n => 'key' in n && n.key === 'note.archive.flinger'));
  assert.ok(!sample('leizi2:2').r.note.some(n => 'key' in n && n.key === 'timing.dot'));
});

test('Windscoot names the extra strike only when it is unlocked and counted', () => {
  for (const slot of [1, 2]) {
    const r = sample('wscoot:' + slot).r;
    assert.equal(r.strikes, 2);
    assert.match(r.note.map(n => inEnglish(n)).join(' '), /Includes one extra talent strike/);
  }
  const early = sample('wscoot:1', { elite: 0, rank: 1 }).r;
  assert.equal(early.strikes, 1);
  assert.doesNotMatch(early.note.map(n => inEnglish(n)).join(' '), /extra talent strike/);
});
