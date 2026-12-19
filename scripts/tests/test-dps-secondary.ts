import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import { damageCondition } from '../../lib/dps/branchDamage';
import { calculate, createBuild, initialTarget, type Build, type Profile } from '../../lib/dps/calculator';
import { targetControls, chartControls } from '../../lib/dps/controls';
import { damagePerActivation } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { reviewedImpacts } from '../../lib/dps/secondaryData';
import { inEnglish } from '../../lib/dps/strings';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const operators = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
const ranks = Array.from({ length: 10 }, (_, i) => i + 1);
const physical = (raw: number, def: number) => Math.max(raw * .05, raw - def);
function build(key: string, rank = 10, changes: Partial<Build> = {}): Build {
  const [id, slot] = key.split(':');
  return { ...createBuild(operators.find(x => x.id === id)!, 1), skill: +slot, stage: 0, rank, ...changes };
}
function near(actual: number | null, expected: number, label: string) {
  assert.ok(actual !== null && Math.abs(actual - expected) < .00001, label + ' got ' + actual + ', expected ' + expected);
}
function amount(r: ReturnType<typeof calculate>, name: string) {
  const effect = r.effects.find(e => 'key' in e.label && e.label.key === 'extra.event.' + name);
  assert.ok(effect, name + ' missing');
  return effect.amount;
}

// Fixed game-table coefficients (percent ATK) from fe3f9e89. Keep these
// independent of the app skill parser and the runtime projection.
const impacts: Record<string, number[]> = {
  'almond:1': [110, 115, 120, 125, 130, 135, 140, 150, 160, 170],
  'huang:1': [190, 195, 200, 205, 210, 215, 225, 245, 265, 290],
  'cement:1': [150, 160, 170, 200, 210, 220, 240, 250, 260, 280],
  'cerber:1': [150, 155, 160, 165, 170, 175, 180, 190, 200, 210],
  'cutter:2': [300, 310, 320, 340, 350, 360, 380, 400, 420, 450],
  'doberm:1': [170, 175, 180, 185, 190, 195, 200, 210, 220, 230],
  'panda:2': [160, 165, 170, 175, 180, 185, 190, 210, 230, 250],
  'frostl:1': [105, 110, 115, 120, 125, 130, 135, 140, 145, 150],
  'glady:1': [120, 130, 140, 150, 160, 170, 180, 190, 200, 210],
  'grabds:1': [110, 120, 130, 140, 150, 160, 170, 180, 190, 210],
  'horn:1': [160, 170, 180, 190, 200, 210, 220, 240, 260, 280],
  'jaksel:1': [150, 160, 170, 180, 190, 200, 210, 220, 230, 250],
  'lessng:1': [190, 195, 200, 205, 210, 215, 225, 245, 265, 290],
  'mm:1': [135, 140, 145, 150, 155, 160, 170, 180, 190, 200],
  'provs:1': [200, 210, 220, 230, 250, 260, 270, 280, 290, 300],
  'rope:1': [100, 110, 120, 130, 140, 150, 160, 170, 180, 190],
  'rope:2': [120, 130, 140, 150, 160, 170, 180, 195, 210, 225],
  'savage:1': [170, 175, 180, 185, 190, 195, 200, 210, 220, 230],
  'savage:2': [300, 310, 320, 330, 340, 350, 360, 370, 380, 400],
  'sqrrel:1': [105, 110, 115, 124, 127, 130, 135, 140, 145, 150],
  'sqrrel:2': [180, 190, 200, 210, 220, 230, 240, 260, 280, 300],
  'siege:2': [220, 230, 240, 250, 260, 270, 280, 300, 320, 340],
  'wintim:1': [150, 160, 170, 180, 190, 200, 210, 230, 250, 280],
  'snsant:1': [110, 115, 120, 125, 130, 135, 140, 150, 160, 170],
  'snsant:2': [130, 135, 140, 145, 150, 155, 160, 170, 180, 200],
  'totter:1': [130, 140, 150, 160, 170, 180, 190, 200, 210, 220],
  'weedy:1': [105, 110, 115, 120, 125, 130, 135, 140, 145, 150],
};
const rates = {
  corrosion: [20, 20, 20, 25, 25, 25, 30, 30, 35, 35],
  clementia: [190, 195, 200, 205, 210, 215, 225, 250, 265, 290],
  heavy: [90, 100, 110, 120, 130, 140, 150, 160, 170, 180],
  landing: [50, 55, 60, 65, 70, 75, 80, 90, 100, 110],
  tocka: [50, 50, 60, 70, 70, 80, 90, 100, 110, 120],
  wake: [300, 300, 300, 300, 300, 300, 300, 300, 300, 300],
  collateral: [105, 105, 105, 105, 105, 105, 105, 105, 105, 105],
  vengeance: [40, 40, 50, 50, 60, 60, 60, 70, 75, 80],
  after: [30, 32, 35, 37, 40, 43, 47, 50, 55, 60],
  ramp: [3, 3, 3, 4, 4, 4, 5, 5, 5, 6],
  finish: [200, 200, 200, 200, 200, 200, 200, 200, 200, 250],
  bounce: [110, 110, 120, 130, 130, 130, 140, 150, 150, 165],
  shot: [170, 175, 180, 185, 190, 195, 200, 210, 220, 230],
};

test('each reviewed unmodded impact has an independent per-rank reference with both target states', () => {
  assert.deepEqual([...reviewedImpacts].sort(), Object.keys(impacts).sort());
  for (const [key, values] of Object.entries(impacts)) {
    const [id] = key.split(':');
    const arts = ['snsant:2', 'grabds:1', 'cerber:1', 'provs:1'].includes(key);
    for (const rank of ranks) for (const potential of [1, 6]) for (const active of [false, true]) {
      const b = build(key, rank, { damageCondition: active, potential });
      const enhanced = potential === 6;
      let bonus = 0, multiplier = values[rank - 1] / 100;
      if (id === 'horn') bonus = enhanced ? .23 : .20;
      if (id === 'mm') bonus = enhanced ? .08 : .07;
      if (id === 'siege') bonus = enhanced ? .10 : .08;
      if (id === 'cerber' && active) bonus = .08;
      if (id === 'cutter' && active) multiplier *= 2;
      if (id === 'doberm' && !active) multiplier *= 1.2;
      if (id === 'glady' && active) multiplier *= enhanced ? 1.36 : 1.3;
      if (id === 'lessng' && active) bonus = enhanced ? .16 : .12;
      if (id === 'savage' && active) bonus = .1;
      if (id === 'totter' && active) bonus = enhanced ? .20 : .17;
      for (const [def, res] of [[0, 0], [400, 20], [9900, 100]]) {
        const target = { ...initialTarget, def, res };
        const r = calculate(b, target);
        assert.equal(r.coverage, 'reviewed', key);
        assert.equal(r.interval, null, key);
        const raw = r.base * (1 + bonus) * multiplier;
        const rider = id === 'cerber' ? def * (enhanced ? .44 : .4) : 0;
        const expected = arts ? (raw + rider) * Math.max(.05, 1 - res / 100) : physical(raw, def);
        near(r.damage, expected, key + ' rank ' + rank);
        near(damagePerActivation(b, target, r), expected, key + ' total');
        const many = calculate({ ...b, targetCount: 3 }, target);
        near(many.damage, expected * many.targetCount, key + ' multiple');
      }
    }
  }
});

test('Ceobe has two independent mitigation inputs, including axes absent against a neutral target', () => {
  for (const slot of [1, 2, 3]) {
    const b = build('cerber:' + slot);
    for (const input of ['def', 'res'] as const) {
      assert.ok(targetControls([b]).defenses.has(input));
      assert.ok(chartControls([b], initialTarget).axes.includes(input));
      assert.ok(chartControls([b], initialTarget, 'totalSkillDamage').axes.includes(input));
    }
    const first = calculate(b, initialTarget);
    const high = calculate(b, { ...initialTarget, def: 800 });
    near(high.components.Arts - first.components.Arts, 128, 'extra DEF');
    const isolated = calculate({ ...b, damageCondition: true }, initialTarget);
    near(isolated.atk - first.atk, .08 * first.base, 'isolation');
    if (slot > 1) assert.ok(isolated.interval! < first.interval!);
  }
  const b = build('cerber:3', 10, { stage: 3 });
  const x = calculate({ ...b, alternateModule: b.character.module?.name !== 'CCR-X' }, initialTarget);
  near(x.components.Arts, 400 * .5 * .9, 'CCR-X first hit');
  near(amount(x, 'cerber'), 400 * .75 * .9, 'CCR-X capped hit');
});

test('injury uses mitigated damage where required and never fills a locked gauge', () => {
  for (const rank of ranks) for (const lowered of [true, false]) {
    const i = rank - 1;
    const b = build('clemnt:1', rank, { damageCondition: lowered });
    const t = { ...initialTarget, def: 2250, injuryRes: 35 };
    const r = calculate(b, t);
    const raw = r.base * rates.clementia[i] / 100;
    const prob = lowered ? .5 : .25;
    const dmg = physical(raw, t.def) * (1 - prob) + physical(raw * 1.35, t.def) * prob;
    near(r.damage, dmg, 'Clementia');
    near(r.injury, dmg * rates.corrosion[i] / 100 * .65, 'Corrosion');
    near(calculate(b, { ...t, burst: 'Corrosion' }).injury, 0, 'locked');
    for (const slot of [1, 2]) {
      const oxi = calculate(build('oxi:' + slot, rank), t);
      near(oxi.injury, oxi.components.Arts * .11 * .65, 'Burn');
    }
    const thumpy = calculate(build('thumpy:1', rank), t);
    near(thumpy.injury, thumpy.atk * .1 * .65, 'ATK-based Injury');
  }
});

test('separate events at each rank use their own packet and trigger', () => {
  for (const rank of ranks) {
    const get = (key: string) => calculate(build(key, rank), initialTarget);
    const i = rank - 1;
    for (const [key, label, values] of [
      ['hbound:2', 'heavyHit', rates.heavy], ['aroma:2', 'landing', rates.landing],
      ['morphs:2', 'nightmare', rates.wake], ['morphs:3', 'splash', rates.collateral],
      ['veen:3', 'veenBounce', rates.bounce],
    ] as const) {
      const r = get(key);
      near(amount(r, label), r.atk * values[i] / 100 * .8, label);
    }
    const tocka = get('tocka:3');
    near(amount(tocka, 'tocka'), (tocka.damage + 400) * (1 + rates.tocka[i] / 100) - 400, 'before decay');
    const dominion = get('dminon:3');
    near(amount(dominion, 'retaliate'), physical(dominion.atk * rates.vengeance[i] / 100, 400), 'retaliation');
    const oxi = get('oxi:2');
    near(amount(oxi, 'postCounter'), oxi.base * (1 + rates.after[i] / 100) * .8, 'one stack');
    const exe = get('excu2:3');
    near(amount(exe, 'excu2'), physical((exe.atk + 17 * exe.base * rates.ramp[i] / 100) * rates.finish[i] / 100, 400), 'finisher');
    const b = build('snhunt:1', rank);
    const snow = calculate(b, initialTarget);
    near(damagePerActivation(b, initialTarget, snow), physical(snow.base * 1.2 * rates.shot[i] / 100, 400)
      + physical(snow.base * 1.8, 400), 'Cloudbeast once');
  }
});

test('conditional controls change the selected skill and resolve to readable labels', () => {
  for (const key of ['cerber:2', 'aglna2:1', 'halo2:1', 'oblvns:3', 'amoris:2', 'crosly:3',
    'pasngr:3', 'wintim:2', 'veen:3', 'aphris:3', 'platnm:2', 'mlynar:3', 'roland:2', 'lessng:1',
    'savage:2', 'clemnt:1']) {
    const b = build(key);
    assert.ok(damageCondition(b), key);
    const before = calculate(b, initialTarget);
    const after = calculate({ ...b, damageCondition: true }, initialTarget);
    assert.ok(before.damage !== after.damage || before.interval !== after.interval, key);
    for (const e of after.effects) {
      assert.doesNotMatch(inEnglish(e.condition), /undefined|NaN|[{}]/);
      assert.ok(inEnglish(e.label).length > 0);
    }
  }
});

test('all previously hit enemies receive the Executor finisher while healing keeps its own cap', () => {
  // One round is spent between the main hit and the bonus strike.
  const atk = (n: number) => 777 * (2.8 + .06 * n);
  let total = atk(17) * 2.5 - 400;
  for (let i = 0; i < 17; i++) total += atk(i) - 400 + (.2 + .05 * i) * (atk(i + 1) - 400);
  for (const count of [1, 2, 3, 7]) {
    const b = build('excu2:3', 10, { targetCount: count });
    const r = calculate(b, initialTarget);
    near(damagePerActivation(b, initialTarget, r), total * count, 'all attacked enemies');
    near(r.healingPerHeal, 150 * Math.min(count, 2), 'Reaper HP cap');
  }
});

test('area effects have independent target limits from the active strikes', () => {
  for (const [key, count, normalCap] of [
    ['texas2:2', 3, 1], ['texas2:3', 7, 4], ['qiubai:2', 5, 1], ['gnosis:3', 6, 2],
  ] as const) {
    const one = build(key, 10, { gnosisStatus: 'frozen' });
    const many = { ...one, targetCount: count };
    const first = calculate(one, initialTarget);
    const group = calculate(many, initialTarget);
    const swings = key === 'texas2:3' ? 9 * (790.8 - 400) : 0;
    const extras = first.effects.filter(e => e.activation && !e.activation.count).reduce((sum, e) => sum + e.amount, 0);
    assert(extras > 0);
    const ordinary = damagePerActivation(one, initialTarget, first)! - extras - swings;
    assert.equal(group.targetCount, normalCap);
    assert.equal(group.openingTargets, count);
    near(group.primaryDamage, first.primaryDamage, key + ' primary');
    near(damagePerActivation(many, initialTarget, group), normalCap * ordinary + count * extras + swings, key + ' total');
  }
});

test('Closure S3 expands the volley after every ninth attack, within the selected group', () => {
  for (const [targetCount, hits] of [[1, 60], [2, 111], [3, 153], [7, 231], [100, 231]]) {
    const b = build('closur:3', 10, { targetCount });
    const result = calculate(b, initialTarget);
    assert.equal(result.timing?.count, 60);
    assert.equal(result.damage, result.primaryDamage);
    near(damagePerActivation(b, initialTarget, result), hits * result.primaryDamage, 'Closure S3');
  }
});
