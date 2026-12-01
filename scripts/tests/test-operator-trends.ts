import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Profile } from '../../lib/dps/calculator';
import { damageTimeline } from '../../lib/dps/damageTimeline';
import { healingMeasures } from '../../lib/dps/healing';
import { operatorRelease } from '../../lib/operators/operatorAvailability';
import { effectiveRosterStat } from '../../lib/operators/rosterSort';
import { placePortraits } from '../../lib/operator-trends/chartLayout';

import { trendPoints, type TrendsOperator } from '../../lib/operator-trends/metrics';

const profiles = archive.operators as unknown as Profile[];
const scenario = { x: 'releaseDate', y: 'hp', skill: 'best', target: initialTarget,
  enemies: 1, allies: 1, today: Date.UTC(2026, 10, 30) } as const;
const operator = (id: string): TrendsOperator => {
  const profile = profiles.find(entry => entry.id === id)!;
  return { name: profile.name, class: null, branch: profile.branch, rarity: profile.rarity, releaseAt: '2020-01-16T16:00:00Z' };
};
const build = (id: string, skill: number, targetCount = 1) =>
  ({ ...createBuild(profiles.find(entry => entry.id === id)!, 0), stage: 0, skill, targetCount });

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
