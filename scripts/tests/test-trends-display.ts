import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boxStats, canLog, colorGroups, inRange, inYears, legendGroups, OTHER_COLOR, readKeys, readNumber, readYear, rollingMedian, SERIES_COLORS, spread, usesLog,
  writeKeys,
} from '../../lib/trends/display';
import { enemyKey, howObtained, keyOrder, operatorKey } from '../../lib/trends/groups';
import { logScale } from '../../lib/trends/plot';
import type { EnemySummary } from '../../lib/enemies/enemyTypes';

test('stat axes can use a log scale and start on it; dates, steps, groups and negative values cannot', () => {
  assert.equal(canLog(undefined, [0, 5, 3000]), true);
  assert.equal(canLog(undefined, [-1, 5]), false);
  assert.equal(canLog('date', [1, 2]), false);
  assert.equal(canLog('step', [1, 2]), false);
  assert.equal(canLog('category', [0, 1]), false);
  // Without a choice an axis follows its default; a choice in the address wins.
  assert.equal(usesLog('', true, true), true);
  assert.equal(usesLog('', true, false), false);
  assert.equal(usesLog('log', true, false), true);
  assert.equal(usesLog('linear', true, true), false);
  assert.equal(usesLog('log', false, true), false);
});

test('ranges and years read the address and keep values inside them', () => {
  assert.equal(readNumber(''), undefined);
  assert.equal(readNumber('  '), undefined);
  assert.equal(readNumber('abc'), undefined);
  assert.equal(readNumber('-2.5'), -2.5);
  assert.equal(inRange(5, {}), true);
  assert.equal(inRange(5, { min: 5, max: 5 }), true);
  assert.equal(inRange(4, { min: 5 }), false);
  assert.equal(inRange(6, { max: 5 }), false);
  assert.equal(readYear('2021'), 2021);
  assert.equal(readYear('21'), undefined);
  const day = Date.UTC(2021, 5, 1);
  assert.equal(inYears(day, 2021, 2021), true);
  assert.equal(inYears(day, 2022), false);
  assert.equal(inYears(day, undefined, 2020), false);
  // Without a year filter, an undated point stays; with one, it goes.
  assert.equal(inYears(undefined), true);
  assert.equal(inYears(undefined, 2021), false);
});

test('colour groups keep their order and fold past the eighth into Other', () => {
  const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  const groups = colorGroups(keys, new Map([['a', 3]]));
  assert.equal(groups[0].color, SERIES_COLORS[0]);
  assert.equal(groups[0].count, 3);
  assert.equal(groups[1].count, 0);
  assert.equal(groups[7].color, SERIES_COLORS[7]);
  assert.equal(groups[8].color, OTHER_COLOR);
  assert.equal(groups[9].color, OTHER_COLOR);
  assert.deepEqual([...readKeys(writeKeys(['Caster', 'A,B']))], ['Caster', 'A,B']);
  // The legend folds the groups past the eighth into one Other entry.
  const legend = legendGroups(colorGroups(keys, new Map([['i', 2], ['j', 3]])), 'Other');
  assert.equal(legend.length, 9);
  assert.deepEqual(legend.at(-1), { key: '', label: 'Other', color: OTHER_COLOR, count: 5, members: ['i', 'j'] });
  assert.equal(legendGroups(colorGroups(['a', 'b'], new Map()), 'Other').length, 2);
});

test('a rolling median follows the middle of the points, ignores outliers and leaves gaps where points are sparse', () => {
  assert.deepEqual(rollingMedian([{ x: 1, y: 1 }]), []);
  const points = Array.from({ length: 40 }, (_, index) => ({ x: index, y: index === 20 ? 1_000_000 : 10 }));
  const [line] = rollingMedian(points);
  assert.ok(line.length >= 2);
  assert.ok(line.every(point => point.y === 10));
  assert.ok(line.every((point, index) => index === 0 || point.x > line[index - 1].x));
  // A rising series gives a rising line.
  const [rising] = rollingMedian(Array.from({ length: 30 }, (_, index) => ({ x: index, y: index * 2 })));
  assert.ok(rising.at(-1)!.y > rising[0].y);
  // Many points on one x make one place, not a vertical run.
  const launch = [...Array.from({ length: 50 }, (_, index) => ({ x: 0, y: index })), ...Array.from({ length: 20 }, (_, index) => ({ x: 100 + index, y: 5 }))];
  const runs = rollingMedian(launch);
  assert.equal(new Set(runs.flat().map(point => point.x)).size, runs.flat().length);
  // Nothing between 0 and 100: the line breaks across the empty stretch.
  assert.equal(runs.length, 2);
});

test('box stats give quartiles and whiskers on the axis’s own scale', () => {
  assert.equal(boxStats([]), undefined);
  const stats = boxStats([1, 2, 3, 4, 5, 6, 7, 8, 9, 100])!;
  assert.equal(stats.median, 5.5);
  assert.equal(stats.q1, 3.25);
  assert.equal(stats.q3, 7.75);
  assert.equal(stats.low, 1);
  // 100 lies past 1.5 interquartile ranges: the whisker stops at 9.
  assert.equal(stats.high, 9);
  assert.equal(stats.count, 10);
  // 20 is an outlier on a linear scale and inside the whiskers on a log one.
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 20];
  assert.equal(boxStats(values)!.high, 9);
  const log = logScale(values);
  const logged = boxStats(values, log.forward, log.inverse)!;
  assert.ok(Math.abs(logged.high - 20) < 1e-9);
});

test('a point spreads across its column the same way on every render', () => {
  assert.equal(spread('Amiya'), spread('Amiya'));
  assert.notEqual(spread('Amiya'), spread('Kal’tsit'));
  for (const id of ['a', 'b', 'Surtr', 'the_boons_of_art']) {
    assert.ok(spread(id) >= -1 && spread(id) <= 1);
  }
});

test('operators group by rarity, class, how they are obtained and release year', () => {
  assert.equal(howObtained(['recruitment', 'standard']), 'standard');
  assert.equal(howObtained(['limited']), 'limited');
  assert.equal(howObtained(['recruitment', 'recruitment-only']), 'recruitment-only');
  assert.equal(howObtained(['welfare']), 'welfare');
  assert.equal(howObtained(undefined), 'other');
  const operator = { rarity: 6, class: 'Guard', obtain: { methods: ['limited' as const] }, release: Date.UTC(2022, 0, 25) };
  assert.equal(operatorKey('rarity', operator), '6');
  assert.equal(operatorKey('class', operator), 'Guard');
  assert.equal(operatorKey('obtain', operator), 'limited');
  assert.equal(operatorKey('year', operator), '2022');
  assert.equal(operatorKey('year', { ...operator, release: undefined }), '');
  assert.deepEqual(keyOrder('rarity', ['6', '1', '4', '', '6']), ['1', '4', '6']);
  assert.deepEqual(keyOrder('year', ['2024', '2019']), ['2019', '2024']);
  assert.deepEqual(keyOrder('obtain', ['welfare', 'limited', 'other']), ['limited', 'welfare', 'other']);
  assert.deepEqual(keyOrder('class', ['Vanguard', 'Caster']), ['Caster', 'Vanguard']);
});

test('enemies group by rank, type, movement, range, attack type and introduction year', () => {
  const enemy = {
    slug: 'slug', name: 'Enemy', index: 'B1', rank: 'Boss', sort: 1, hidden: false, icon: null, race: null,
    movement: 'Ground', attack_position: 'Melee and Ranged', damage_type: ['Arts', 'Physical'], introduced_by: 'main_0', appears_in: ['main_0'],
    hp: 550, atk: 130, def: 0, res: 0, weight: 0,
  } as unknown as EnemySummary;
  const contents = new Map([['main_0', { name: 'Evil Time Part 1', label: 'EP 00', release_date: '2020-01-16' }]]);
  assert.equal(enemyKey('rank', enemy, contents), 'Boss');
  assert.equal(enemyKey('type', enemy, contents), 'No type');
  assert.equal(enemyKey('range', enemy, contents), 'Melee and Ranged');
  assert.equal(enemyKey('attack', enemy, contents), 'Arts');
  assert.equal(enemyKey('year', enemy, contents), '2020');
  assert.deepEqual(keyOrder('rank', ['Boss', 'Normal', 'Elite']), ['Normal', 'Elite', 'Boss']);
});
