import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Build, type Profile } from '../../lib/dps/calculator';
import { damagePerActivation } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { healingMeasures } from '../../lib/dps/healing';
import { isProcAverage } from '../../lib/dps/randomProcs';
import { inEnglish } from '../../lib/dps/strings';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);

function build(id: string, skill: number, code = '', stage = 3): Build {
  const p = roster.find(x => x.id === id)!;
  const i = [p.module, p.alternateModule, p.thirdModule].findIndex(m => m?.name.replace('Δ', 'D') === code);
  if (code) assert.notEqual(i, -1, code);
  return { ...createBuild(p, 1), skill, stage: code ? stage : 0, alternateModule: i === 1, thirdModule: i === 2 };
}
function near(n: number | null, value: number) {
  assert.ok(n != null && Math.abs(n - value) < 1e-6, n + ' vs ' + value);
}

test('Aak rolls the module once, then falls back to one effect. Ally shots stay independent.', () => {
  for (const slot of [1, 3]) for (const stage of [0, 1, 2, 3]) {
    const b = build('haak', slot, 'GEE-X', stage);
    const chance = [.25, .25, .4, .475][stage];
    const scale = [1.5, 1.5, 1.6, 1.65][stage];
    const def = 790;
    const r = calculate(b, { ...initialTarget, def });
    const hit = (x: number) => Math.max(x - def, .05 * x);
    near(r.damage, chance * hit(r.atk * scale) + (1 - chance) * hit(r.atk));
    const healing = r.recoveryEffects.find(e => e.kind === 'self')!;
    const note = inEnglish(healing.note);
    assert(note.includes(chance * 100 + '%') && note.includes(String(Number((chance * healing.amount).toFixed(2)))));
    if (slot === 3) near(r.friendlyFire!.damage, 7500);
    if (!stage) near(healing.amount, 420.12);
    assert(r.note.some(isProcAverage));
  }
});

test('Logos uses the selected talent for both lock ticks and ordinary hits. CCR-Y repeats the shot.', () => {
  for (const slot of [1, 2]) for (const code of ['CCR-D', 'CCR-Y']) for (const stage of [1, 2, 3]) {
    const b = build('logos', slot, code, stage);
    const delta = code === 'CCR-D';
    const t = { ...initialTarget, burst: 'Necrosis', elementalRes: 45 };
    const r = calculate(b, t);
    const count = delta ? [0, .4, .5, .6][stage] : stage === 1 ? .4 : .8;
    const extra = delta ? .6 : [0, .6, .63, .65][stage];
    const lock = (10 * .75 + 45 * .15 + 30 * 2.25) / 40;
    near(r.components.Arts, .9 * (r.atk * (slot === 1 ? 1 : lock) + 150 + count * (r.atk * extra + 150)));
    near(r.components.Elemental, delta ? .55 * count * r.atk * [0, 0, .4, .6][stage] : 0);
    const plain = calculate(b, initialTarget);
    near(plain.injury, delta ? plain.components.Arts * .08 : 0);
    near(plain.components.Elemental, 0);
  }
});

test('Cinder refreshes across contacts, expires on frame boundaries and scales damage-derived healing once', () => {
  for (const code of ['', 'INC-Y']) for (const hits of [1, 3, 6]) {
    const b = { ...build('reed2', 2, code), reedContacts: hits };
    const off = calculate({ ...b, reedCinder: false }, initialTarget);
    const on = calculate({ ...b, reedCinder: true }, initialTarget);
    const r = calculate(b, initialTarget);
    const times: number[] = [];
    let sum = 0;
    for (let time = 0; time < 20; time += 1.5) for (let i = 0; i < hits; i++) {
      times.push(time);
      const live = times.filter(other => time - other < (code ? 8 : 6));
      sum += 1 + (code ? .38 : .3) * (1 - .7 ** live.length);
    }
    near(r.damage, off.damage * sum / times.length);
    near(damagePerActivation(b, initialTarget, r), r.damage * 14);
    near(healingMeasures(b, r.healing!, 2).totalHealing, r.damage * 7);
    assert(r.damage < on.damage && r.damage > off.damage);
    assert(r.note.some(isProcAverage));
    assert(!off.note.some(isProcAverage));
  }
});

test('Schwarz procs apply DEF reduction to the triggering shot and refresh across a volley', () => {
  for (const code of ['', 'ARC-Y']) {
    const def = 2200;
    const t = { ...initialTarget, def };
    const hit = (x: number, reduced = false) => Math.max(x * .05, x - def * (reduced ? code ? .75 : .8 : 1));
    const crit = code ? 1.7 : 1.6;
    const first = calculate(build('shwaz', 1, code), t);
    near(first.damage, .2 * hit(first.atk * 2.2) + .8 * hit(first.atk * 2.2 * crit, true));
    const second = calculate(build('shwaz', 2, code), t);
    // One, two, three, then four opportunities over the preceding 5 seconds at 1.6s.
    const absent = (.5 + .25 + .125 + 22 * .0625) / 25;
    near(second.damage, absent * hit(second.atk) + (.5 - absent) * hit(second.atk, true) + .5 * hit(second.atk * crit, true));
    const third = calculate(build('shwaz', 3, code), t);
    near(third.damage, hit(third.atk * crit, true));
  }
});

test('Mousse and Shalem deal Arts. Weight each RES outcome after applying the floor.', () => {
  const t = { ...initialTarget, def: 10000, res: 100 };
  const m = calculate(build('frncat', 1, 'AFT-X'), t);
  near(m.damage, 1.25 * m.atk * .05);
  const s = calculate(build('aprot2', 2), t);
  const absent = (.8 + 12 * .8 ** 2) / 13;
  near(s.damage, s.atk * .8 * 6 * (.05 * absent + .25 * (1 - absent)));
  near(s.components.Physical, 0);
});

test('Logos basic and S3 scale once per selected target before Necrosis', () => {
  for (const slot of [0, 3]) {
    const b = build('logos', slot, 'CCR-D');
    const r = calculate({ ...b, targetCount: 4 }, initialTarget);
    const hit = .9 * (r.atk + 150 + .6 * (r.atk * .6 + 150));
    near(r.primaryDamage, hit);
    near(r.damage, (slot === 3 ? 4 : 1) * hit);
    near(r.injury, hit * .08);
  }
});

test('Nyamu rolls before each individual strike and can override Fragile state', () => {
  const b = build('amoris', 2);
  const before = calculate({ ...b, damageCondition: false }, initialTarget);
  const forced = calculate({ ...b, damageCondition: true }, initialTarget);
  const mean = calculate(b, initialTarget);
  near(forced.damage, before.damage * 1.08);
  // In 14 volleys, the first rolls only carry over to the next volley.
  const expected = (prior: number) => Array.from({ length: 8 }, (_, i) => {
    const raw = mean.atk * (i % 4 ? .1 : 1.25);
    const hit = Math.max(.05 * raw, raw - 400);
    return hit * (1 + .08 * (1 - .9 ** (prior + i + 1)));
  }).reduce((a, b) => a + b);
  near(mean.damage, (expected(0) + 13 * expected(8)) / 14);
  assert(mean.note.some(isProcAverage) && !before.note.some(isProcAverage));
});
