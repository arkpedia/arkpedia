import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, weaknessType, type Build, type Profile } from '../../lib/dps/calculator';
import { damagePerActivation } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { scenarioOptions } from '../../lib/dps/scenarios';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
function build(id: string, skill: number, fields: Partial<Build> = {}) {
  return normalize({ ...createBuild(roster.find(p => p.id === id)!, 1), skill, stage: 0, ...fields });
}
const result = (id: string, skill: number, fields: Partial<Build> = {}, def = 400) =>
  calculate(build(id, skill, fields), { ...initialTarget, def });
const near = (actual: number | null, expected: number) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
const physical = (atk: number, def: number) => Math.max(atk * .05, atk - def);

test('scenario fields belong to the selected skill and resolve to an available option', () => {
  const skills = new Set<string>();
  for (const p of roster) for (const s of p.skills) {
    for (const stage of [0,3]) {
      const b = build(p.id, s.slot, { stage });
      const choices = scenarioOptions(b);
      assert.equal(new Set(choices.map(o => o.field)).size, choices.length, p.id);
      for (const o of choices) {
        skills.add(p.id + ':' + s.slot);
        assert.ok(o.options.length > 1);
        for (const value of o.options.keys()) {
          const updated = normalize({ ...b, [o.field]: value });
          assert.equal(updated[o.field], value);
          const active = calculate(updated, initialTarget);
          assert.ok(Number.isFinite(active.damage) && active.damage >= 0 && active.strikes > 0, p.name);
          near(Object.values(active.components).reduce((a,v) => a + v, 0), active.damage);
          const total = damagePerActivation(updated, initialTarget, active);
          assert.ok(total === null || Number.isFinite(total) && total >= 0, p.name);
        }
      }
    }
  }
  assert.ok(skills.size > 60);
  assert.equal(build('chen2', 1, { position: 1 }).position, undefined);
  assert.equal(build('chen2', 3, { position: 1 }).position, undefined);
  assert.equal(build('excu', 1, { position: 1 }).position, undefined);
  assert.equal(build('gdglow', 3, { actors: 3 }).actors, 0);
});

test('Lord damage uses melee or ranged ATK before defense, and allies trigger a separate Ayerscarpe hit', () => {
  for (const id of ['thorns', 'qiubai']) {
    const melee = result(id, 0);
    near(melee.components.Physical, physical(melee.atk, 400));
    near(result(id, 0, { position: 1 }).components.Physical, physical(.8 * melee.atk, 400));
  }
  const qiu = result('qiubai', 2, { position: 1 });
  near(qiu.damage, physical(qiu.atk, 400));
  const ally = result('ayer', 2, { position: 1 });
  near(ally.damage, 745 * .8 * (1 + 1.7));
  assert.equal(ally.strikes, 2);
});

test('separate summon attacks respect DEF, stage deployment limits, and hit count', () => {
  const four = build('ling', 2, { stage: 2, actors: 3 });
  const once = result('ling', 2, { stage: 2 });
  const all = calculate(four, initialTarget);
  near(all.damage, once.damage * 4);
  near(all.damagePerHit, once.damage);
  assert.equal(scenarioOptions(build('ling', 2, { stage: 1 }))[0].options.length, 3);
  const tower = result('radian', 2, { actors: 2, targetCount: 2 });
  near(tower.damage, 6 * physical((773 + 486 * .12) * 1.8, 400));
  near(result('bstalk', 2, { actors: 4 }).damage, 5 * 404 * .05);
  const wolf = result('vigil', 2, { actors: 1 });
  near(wolf.damage, 371 * 2 - 225);
  near(wolf.healingPerHeal, 220);
  const free = result('vigil', 3, { position: 1, alternateModule: true, stage: 3, moduleActive: true });
  near(free.damage, 3 * physical(free.base, 400));
  const blocked = result('vigil', 3, { alternateModule: true, stage: 3 });
  near(blocked.damage, 3 * (physical(1.65 * blocked.base, 175) + .5 * blocked.base * .8));
});

test('Goldenglow uses mean contacts with resets and separate caster attacks', () => {
  const all = result('gdglow', 1);
  const one = result('gdglow', 1, { actors: 1 });
  const caster = result('gdglow', 1, { actors: 2 });
  near(caster.damage, all.atk * .95);
  near(all.damage, 2 * one.damage - caster.damage);
  assert.equal(caster.strikes, 1);
  const skill = result('gdglow', 2, { stage: 3 });
  let length = 0, scale = 3.6;
  for (let i = 0, chance = 1; i < 40; i++) {
    length += chance;
    chance *= i === 39 ? 0 : 1 - .015 * (i + 1);
    scale += chance * Math.min(1.1, .35 + i * .15);
  }
  near(skill.damage, skill.atk * .95 * (1 + 2 * scale / length));
  const fresh = result('kjera', 2, { actors: 1, contacts: 1, position: 1 });
  near(fresh.damage, fresh.base * (1 + .55 + .16) * 1.2 * .8);
});

test('Provence and Irene apply penetration and critical hits before weighting each outcome', () => {
  for (const def of [400,1200,3500]) {
    const close = result('prove', 1, { position: 1, contacts: 4 }, def);
    near(close.damage, .5 * (physical(close.base * 2, def) + physical(close.base * 2 * 1.8, def)));
    const gear = result('prove', 2, { stage: 3, moduleTalentActive: true }, def);
    near(gear.damage, .4 * physical(gear.atk, def) + .6 * physical(gear.atk * 1.9, def));
    const hit = result('irene', 1, { stage: 3 }, def);
    near(hit.damage, 1.1 * (.5 * physical(hit.atk * 2, def) + 1.5 * physical(hit.atk * 2, .45 * def)));
    const barrage = result('irene', 3, { contacts: 12 }, def);
    near(barrage.damage, 12 * physical(2.5 * barrage.atk, .5 * def) +
      .5 * (physical(barrage.atk * 3, def) + physical(barrage.atk * 3, .5 * def)));
  }
});

test('Weedy displacement is True damage, separately from blast mitigation', () => {
  const r = result('weedy', 3, { contacts: 3, targetCount: 2 });
  near(r.components.True, 1200 * 3 * 2);
  near(r.components.Arts, 2 * r.atk * 3.5 * .8);
});

test('Skadi applies DRE-X before DEF for both archive and dedicated actions', () => {
  for (const skill of [1,2,3]) for (const stage of [1,2,3]) {
    const enabled = result('skadi', skill, { stage, alternateModule: true, traitActive: true }, 1500);
    const ordinary = result('skadi', skill, { stage, alternateModule: true }, 1500);
    near(enabled.damage, physical(ordinary.atk * 1.15, 1500));
    near(ordinary.damage, physical(ordinary.atk, 1500));
  }
});

test('Chongyue mark is applied to both S2 hits and Indra dodge buffs one strike only', () => {
  const slam = result('chyue', 2, { position: 1 });
  near(slam.damage, 1.65 * (physical(4.5 * slam.atk, 400) + physical(6.5 * slam.atk, 400)));
  near(result('chyue', 2, { position: 2 }).damage, 1.65 * physical(4.5 * slam.atk, 400));
  near(result('chyue', 3, { contacts: 1 }).damage, 2 * result('chyue', 3).damage);
  near(result('chyue', 1, { contacts: 1 }).damage * 3, result('chyue', 1).damage);
  const tiger = build('tiger', 2, { position: 1, stage: 3 });
  const active = calculate(tiger, initialTarget);
  const bonus = active.base * 1.2 * .8;
  near(damagePerActivation(tiger, initialTarget, active), active.timing!.count * active.damage + bonus);
  near(active.healing!.openingHeal!, bonus * .25);
  const single = result('tiger', 1, { position: 1 });
  near(single.damage, physical(single.base * 3.4, 160));
});

test('Mr. Nothing averages per-roll rates only when equal odds are explicitly requested', () => {
  const orange = result('nothin', 2).dps!;
  const other = result('nothin', 2, { contacts: 1 }).dps!;
  assert.ok(orange > other);
  near(result('nothin', 2, { contacts: 2 }).dps, (orange + 2 * other) / 3);
  near(result('nothin', 2, { contacts: 3 }).dps, (orange + other) / 2);
});

test('an aged bomb repeats after DEF and Weakness compares individual strikes independently of the Arts wave', () => {
  near(result('swire2', 2, { contacts: 1 }).damage, 2 * (865 * 2 - 400));
  const target = { ...initialTarget, def: 0, res: 95 };
  assert.equal(weaknessType(770 * 2.33, target), 'Physical');
  assert.equal(weaknessType(770 * 2.33, initialTarget), 'Arts');
  const ch = calculate(build('chen3', 1), target);
  near(ch.components.Physical, 2 * 770 * 2.33);
  const wave = result('chen3', 3);
  near(wave.components.Arts, 3 * 770 * 1.13 * 2.1 * .8);
  near(wave.effects.find(e => e.activation)!.amount, 770 * 1.13 * 5.8 * .8);
  near(result('chen3', 3, { contacts: 2 }).effects.find(e => e.activation)!.amount, 200000 * .06 * .8);
  near(result('chen3', 2, { contacts: 3 }).damage, 13 * (770 * 1.13 * 4.8 - 400));
});

test('additional actors use token ATK and independent clocks', () => {
  const total = (id: string, skill: number, fields: Partial<Build>) => {
    const b = build(id, skill, fields);
    return damagePerActivation(b, initialTarget, calculate(b, initialTarget))!;
  };
  near(total('weedy', 3, { actors: 1, contacts: 3 }), (722 + 585) * 3.5 * .8 + 3600);
  near(total('weedy', 3, { actors: 1, stage: 3 }) - total('weedy', 3, { stage: 3 }), 585 * 1.2 * 3.5 * .8);
  near(total('vigil', 3, { actors: 2 }) - total('vigil', 3, {}), 12 * (371 - 225 + 371 * .05 + 2 * 542 * .5 * .8));
  near(total('vigil', 3, { actors: 2, position: 1 }), total('vigil', 3, { position: 1 }));
  near(result('bgsnow', 1, { actors: 1 }).damage, (946 + 866) * 1.6 * (.6 + .4 * 2.25) - 2 * 400 * .82);
  near(total('bgsnow', 2, { actors: 2 }), 3 * (946 + 866) * 2.3 - 2 * 400 - 4 * 400 * .77);
  near(total('bgsnow', 3, { actors: 1, position: 1 }), (30 * 946 + 25 * 866) * 2.55 - 55 * 400 + (24 + 28 - 1) * 72);
});

test('charged, delayed and additional attacks use their own hit scales', () => {
  near(result('vvana', 1, { contacts: 1 }).damage, 746 * 2 * 3 * .8);
  near(result('orchd2', 1, { contacts: 1 }).damage, 4 * (942 * 1.6 - 400) + 5 * (942 * 2 - 400));
  near(result('oblvns', 2, { contacts: 1, actors: 1, targetCount: 4 }).damage, 2 * 785 * .8 * .8);
  near(result('catap2', 2, { contacts: 4 }).damage, 1148 * 3.5 - 400 + 5 * 1148 * 1.5 * .8);
  near(result('marcil', 3, { contacts: 9 }).damage, 10 * 1024 * 3.9 * .8);
  near(result('billro', 2, { contacts: 1 }).damage, 926 * .8);
  near(result('archet', 2, { targetCount: 5 }).damage, 15 * (618 * 1.4 - 400));
  near(result('melnte', 2, { contacts: 3 }).damage, 882 * 1.8 - 400);
  near(result('mlynar', 3, { contacts: 20 }).atk, 385 * 3);
  near(result('amgoat', 1, { contacts: 1 }).atk, 735 * 1.14);
});

test('CCR-Y deployment rolls exclude the upper bound, with a guaranteed maximum against elites', () => {
  const b = build('amgoat', 1, { stage: 3, alternateModule: true });
  near(calculate(b, { ...initialTarget, tier: 'Grunt' }).attackInterval, Math.round(4800 / 166) / 30);
  near(calculate(b, { ...initialTarget, tier: 'Elite' }).attackInterval, Math.round(4800 / 175) / 30);
  near(calculate({ ...b, stage: 2 }, { ...initialTarget, tier: 'Elite' }).attackInterval, Math.round(4800 / 160) / 30);
});
