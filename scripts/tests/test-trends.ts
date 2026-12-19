import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Profile } from '../../lib/dps/calculator';
import { utilityKind } from '../../lib/dps/utilitySkills';
import { damagePerActivation, damageTimeline } from '../../lib/dps/damageTimeline';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { healingMeasures } from '../../lib/dps/healing';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { operatorRelease } from '../../lib/operators/operatorAvailability';
import { effectiveRosterStat } from '../../lib/operators/rosterSort';
import type { Owned } from '../../lib/planner/roster';
import { placePortraits } from '../../lib/trends/chartLayout';

import { formatAxisNumber, importedTrendModule, trendBuild, trendPoints, trendSkill, type Axis, type TrendsOperator } from '../../lib/trends/metrics';

const profiles = archive.operators as unknown as Profile[];
const scenario = { x: 'releaseDate', y: 'hp', skill: 'best', target: initialTarget,
  enemies: 1, allies: 1, today: Date.UTC(2026, 10, 30) } as const;
const operator = (id: string): TrendsOperator => {
  const profile = profiles.find(entry => entry.id === id)!;
  return { name: profile.name, class: null, branch: profile.branch, rarity: profile.rarity, releaseAt: '2020-01-16T16:00:00Z' };
};
const build = (id: string, skill: number, targetCount = 1) =>
  ({ ...createBuild(profiles.find(entry => entry.id === id)!, 0), stage: 0, skill, targetCount });

test('release ticks and point labels use the Global day while birthdays use UTC', () => {
  const instant = Date.UTC(2026, 9, 1, 2);
  assert.equal(formatAxisNumber('releaseDate', instant, 'en-GB', true), 'Sept 2026');
  assert.equal(formatAxisNumber('releaseDate', instant, 'en-GB'), '30 Sept 2026');
  assert.equal(formatAxisNumber('releaseDate', instant, 'ja', true), '2026年9月');
  assert.equal(formatAxisNumber('birthday', instant, 'en-GB'), '1 Oct');
});

test('release date and stats share the Operators roster values even without calculator coverage', () => {
  const op = { ...operator('amiya'), stats: [1580, 612] };
  const [point] = trendPoints([op, { ...op, name: 'Missing stats', stats: null }], [], scenario);
  assert.equal(point.operator.name, op.name);
  assert.equal(point.x.value, operatorRelease(op)!.at);
  assert.equal(point.y.value, effectiveRosterStat(op, 'hp'));
});

test('damage compares individual strikes and totals sum a full cast', () => {
  const op = operator('angel');
  const results = calculate(build('angel', 3), initialTarget);
  const [point] = trendPoints([op], profiles, { ...scenario, x: 'skill-damage-per-hit', y: 'total-skill-damage', skill: '3' });
  const timeline = damageTimeline(build('angel', 3), initialTarget, results)!;
  assert.equal(point.skill?.slot, 3);
  assert.equal(point.x.value, results.damage / 5);
  assert.equal(point.y.value, results.dps! * timeline.skill!.duration);
});

test('changing available enemies uses the calculator target cap', () => {
  const op = operator('chen');
  const [one] = trendPoints([op], profiles, { ...scenario, y: 'total-skill-damage', skill: '2' });
  const [six] = trendPoints([op], profiles, { ...scenario, y: 'total-skill-damage', skill: '2', enemies: 20 });
  const result = calculate(build('chen', 2, 20), initialTarget);
  assert.equal(six.y.targets, result.targetCount);
  assert.ok(six.y.targets! > one.y.targets!);
  assert.equal(six.y.value, result.damage);
});

test('direct healing scales to its cap and both skill axes use the same winning skill', () => {
  const op = operator('plosis');
  const pick = { ...scenario, x: 'skill-healing-per-hit', y: 'skill-hps', allies: 10 } as const;
  const [point] = trendPoints([op], profiles, pick);
  const [first] = trendPoints([op], profiles, { ...pick, skill: '1' });
  const [second] = trendPoints([op], profiles, { ...pick, skill: '2' });
  assert.equal(point.y.targets, 3);
  assert.equal(point.y.value, Math.max(first.y.value, second.y.value));
  assert.equal(point.x.value, point.skill?.slot === first.skill?.slot ? first.x.value : second.x.value);
  const heal = calculate(build('plosis', point.skill!.slot), initialTarget).healing!;
  assert.equal(point.x.value, heal.direct!.amount * 3);
});

test('a regeneration aura scales to allies but a permanent skill has no finite total', () => {
  const op = operator('skadi2');
  const pick = { ...scenario, y: 'skill-hps', skill: '2', allies: 5 } as const;
  const [point] = trendPoints([op], profiles, pick);
  assert.equal(point.y.value, calculate(build('skadi2', 2), initialTarget).hps! * 5);
  assert.equal(point.y.targets, 5);
  assert.deepEqual(trendPoints([op], profiles, { ...pick, y: 'total-skill-healing' }), []);
});

test('pins override the global slot, retain the whole healing comparison and respect metric availability', () => {
  const pinnedSkills = new Map([['monstr', 2], ['agoat2', 2], ['lumen', 3], ['haruka', 2]]);
  const ops = [...pinnedSkills.keys(), 'plosis'].map(operator);
  const pick = { ...scenario, y: 'skill-healing-per-hit', allies: 4, skill: '1', pinnedSkills, onlyPinned: true } as const;
  const points = trendPoints(ops, profiles, pick);
  assert.deepEqual(points.map(point => [point.operator.name, point.skill?.slot, point.y.targets, +point.y.value.toFixed(2)]), [
    ['Mon3tr', 2, 3, 1483.93], ['Eyjafjalla the Hvít Aska', 2, 4, 1876], ['Lumen', 3, 1, 906.75], ['Haruka', 2, 2, 1123.5],
  ]);
  assert.ok(trendPoints(ops, profiles, { ...pick, onlyPinned: false }).some(point => point.operator.name === operator('plosis').name));
  assert.deepEqual(trendPoints(ops, profiles, { ...pick, y: 'skill-hps' }).map(point => point.operator.name), ['Mon3tr', 'Lumen', 'Haruka']);
  assert.deepEqual(trendPoints(ops, profiles, { ...pick, y: 'total-skill-healing' }).map(point => point.operator.name),
    ['Mon3tr', 'Eyjafjalla the Hvít Aska']);
  for (const allies of [1, 2, 4]) {
    for (const [axis, measure] of [
      ['skill-healing-per-hit', 'healingPerHeal'], ['skill-hps', 'hps'], ['total-skill-healing', 'totalHealing'],
    ] as const) {
      const byName = new Map(trendPoints(ops, profiles, { ...pick, y: axis, allies }).map(point => [point.operator.name, point.y.value]));
      for (const [id, slot] of pinnedSkills) {
        const selected = build(id, slot);
        const healing = calculate(selected, initialTarget).healing!;
        assert.equal(byName.get(selected.character.name) ?? null, healingMeasures(selected, healing, allies)[measure]);
      }
    }
  }
});

test('portrait labels use available space without drawing twice at the same plot position', () => {
  const points = [
    { name: 'Ansel', x: 0.1, y: 0.4 },
    { name: 'Hibiscus', x: 0.1, y: 0.4 },
    { name: 'Ptilopsis', x: 0.85, y: 0.7 },
  ];
  const laidOut = placePortraits(points, 360, 250, 40, 24);
  assert.deepEqual([...laidOut.keys()], ['Ansel', 'Ptilopsis']);
  assert.equal(laidOut.get('Ansel'), 'right');
  assert.equal(laidOut.get('Ptilopsis'), 'left');
});

test('pinned portraits reserve space before unpinned neighbors and are kept when they overlap', () => {
  const points = [
    { name: 'Ansel', x: 0.1, y: 0.4 },
    { name: 'Hibiscus', x: 0.1, y: 0.4 },
    { name: 'Ptilopsis', x: 0.12, y: 0.4 },
    { name: 'Warfarin', x: 0.85, y: 0.7 },
  ];
  const laidOut = placePortraits(points, 360, 250, 40, 24, new Set(['Hibiscus', 'Ptilopsis']));
  assert.deepEqual([...laidOut.keys()], ['Hibiscus', 'Ptilopsis', 'Warfarin']);
});

test('Eyjafjalla’s pinned S3 and module override use the shared HP and Elemental Injury calculation', () => {
  const op = { ...operator('agoat2'), stats: [1500, 469] };
  const chosen = { ...scenario, x: 'skill-hps', y: 'skill-elemental-per-second', allies: 4,
    module: 'p2', modules: new Map([['agoat2', 'a3' as const]]), pinnedSkills: new Map([['agoat2', 3]]), injuredAlly: true } as const;
  const [point] = trendPoints([op], profiles, chosen);
  const selected = { ...build('agoat2', 3), stage: 3, alternateModule: true, traitActive: true };
  const measures = healingMeasures(selected, calculate(selected, initialTarget).healing!, 4);
  assert.equal(point.skill?.slot, 3);
  assert.equal(point.x.value, measures.hps);
  assert.equal(point.y.value, measures.elementalPerSecond);
  const [stat] = trendPoints([op], profiles, { ...chosen, x: 'releaseDate', y: 'atk' });
  assert.equal(stat.y.value, effectiveRosterStat(op, 'atk')! + 60);
});

const fullRoster = () => mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, profiles);

test('an imported build supplies both stat and combat axes and editing one skill recalculates its point', () => {
  const roster = fullRoster();
  const profile = roster.find(p => p.id === 'agoat2')!;
  const owned: Owned = { elite: 2, level: 60, potential: 4, trust: 50, skillLevel: 7,
    masteries: { 0: 2, 2: 1 }, equippedModule: 1, modules: { 1: 1 } };
  const op = operator('agoat2');
  const chosen = { ...scenario, x: 'atk', y: 'skill-hps', allies: 4,
    accountBuilds: { [op.name]: owned }, pinnedSkills: new Map([['agoat2', 3]]) } as const;
  const module = importedTrendModule(profile, owned);
  assert.equal(module, 'a2');
  const base = trendBuild(profile, module, false, owned);
  const build = trendSkill(base, 3, owned);
  const normal = calculate({ ...build, skill: 0 }, initialTarget);
  const result = calculate(build, initialTarget);
  const [point] = trendPoints([op, operator('lumen')], roster, chosen);
  assert.equal(build.rank, 8);
  assert.equal(trendSkill(base, 1, owned).rank, 9);
  assert.equal(point.x.value, normal.atk);
  assert.equal(point.y.value, healingMeasures(build, result.healing!, 4).hps);
  const edits = new Map([['agoat2', { level: 65, ranks: { 3: 10 } }]]);
  const [edited] = trendPoints([op], roster, { ...chosen, edits });
  assert.ok(edited.x.value > point.x.value && edited.y.value > point.y.value);
  assert.equal(owned.level, 60);
  assert.equal(owned.masteries[2], 1);
});

test('archived modules use their own flat stats and reviewed modules keep their trait and talent data', () => {
  const roster = fullRoster();
  const eunectes = roster.find(profile => profile.id === 'zumama')!;
  const ops = [{ name: eunectes.name, class: null, branch: eunectes.branch, rarity: 6, stats: [2000, 800],
    releaseAt: '2020-01-16T16:00:00Z' }];
  const selected = { ...scenario, y: 'atk', module: 'p1' } as const;
  assert.equal(eunectes.module?.statsOnly, true);
  const baseline = trendPoints(ops, roster, { ...selected, module: 'none' })[0].y.value;
  assert.equal(trendPoints(ops, roster, selected)[0].y.value, baseline + 80);
  assert.equal(trendPoints(ops, roster, { ...selected, module: 'a1' })[0].y.value, baseline + 70);
  const ebenholz = roster.find(profile => profile.id === 'ebnhlz')!;
  assert.equal(ebenholz.module?.name, 'MSC-D');
  assert.deepEqual(new Set([ebenholz.alternateModule?.name, ebenholz.thirdModule?.name]), new Set(['MSC-X', 'MSC-Y']));
  assert.equal(ebenholz.module?.statsOnly, undefined);
  assert.equal(roster.find(profile => profile.id === 'ifrit')!.thirdModule, undefined);
});

test('all roster slots use the same damage and healing measures as the calculator, including unavailable values', () => {
  const roster = fullRoster();
  const ops = roster.map(({ name, branch, rarity }) => ({ name, branch, rarity, class: null,
    releaseAt: '2020-01-16T16:00:00Z' }));
  for (const module of ['none', 'p3'] as const) {
    for (const slot of [0, 1, 2, 3] as const) {
      const chosen = { ...scenario, module, allies: 4, enemies: 4, skill: slot ? String(slot) as '1' | '2' | '3' : 'best' } as const;
      const axes: Axis[] = slot ? [
        'skill-damage-per-hit', 'skill-dps', 'total-skill-damage', 'skill-healing-per-hit', 'skill-hps',
        'total-skill-healing', 'skill-elemental-per-second', 'skill-injury-barrier',
      ] : ['damage-per-hit', 'normal-dps', 'healing-per-hit', 'normal-hps', 'normal-elemental-per-second'];
      const values = axes.map(y => new Map(trendPoints(ops, roster, { ...chosen, y }).map(point => [point.operator.name, point.y.value])));
      for (const profile of roster) {
        const build = { ...trendBuild(profile, module), skill: slot, targetCount: chosen.enemies };
        if (slot && !profile.skills.some(skill => skill.slot === slot && skill.elite <= build.elite)) continue;
        const result = calculate(build, chosen.target);
        const healing = result.healing && healingMeasures(build, result.healing, chosen.allies);
        const utility = utilityKind(build);
        const ordinary = utility === 'pause' || utility === 'continue';
        const expected = [ordinary ? undefined : result.damagePerHit, ordinary ? undefined : result.dps, ...(slot ? [damagePerActivation(build, chosen.target, result)] : []),
          healing?.healingPerHeal, healing?.hps, ...(slot ? [healing?.totalHealing] : []),
          healing?.elementalPerSecond, ...(slot ? [healing?.injuryBarrier] : [])];
        expected.forEach((amount, i) => {
          const label = `${profile.name} S${slot} ${module} ${axes[i]}`;
          if (amount != null) assert.ok(Number.isFinite(amount) && amount >= 0, label);
          assert.equal(values[i].get(profile.name), amount && amount > 0 ? amount : undefined, label);
        });
      }
    }
  }
});
