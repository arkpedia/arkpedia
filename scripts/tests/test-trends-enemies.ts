import test from 'node:test';
import assert from 'node:assert/strict';
import { getEnemyContents, getEnemySummaries } from '../../lib/enemies/enemies';
import { listedEnemies } from '../../lib/enemies/enemyListing';
import type { EnemySummary } from '../../lib/enemies/enemyTypes';
import { logScale, logTicks } from '../../lib/trends/plot';
import {
  NO_TYPE, availableEnemyAxes, enemyAxisValue, enemyPoints, enemyRank, filterEnemies, formatEnemyAxis, introductionDay,
} from '../../lib/trends/enemies';

const enemy = (fields: Partial<EnemySummary>): EnemySummary => ({
  slug: 'slug', name: 'Enemy', index: 'B1', rank: 'Normal', sort: 1, hidden: false, icon: null, race: null,
  movement: 'Ground', attack_position: 'Melee', damage_type: ['Physical'], introduced_by: 'main_0', appears_in: ['main_0'],
  hp: 550, atk: 130, def: 0, res: 0, weight: 0, ...fields,
});
const contents = new Map([
  ['main_0', { name: 'Evil Time Part 1', label: 'EP 00', release_date: '2020-01-16' }],
  ['undated', { name: 'Undated', label: null, release_date: null }],
]);

test('enemy axes read the handbook index and date an enemy by the content that introduced it', () => {
  const slug = enemy({});
  assert.equal(enemyAxisValue('hp', slug, contents), 550);
  assert.equal(enemyAxisValue('def', slug, contents), 0);
  assert.equal(enemyAxisValue('introduced', slug, contents), Date.UTC(2020, 0, 16));
  assert.equal(formatEnemyAxis('introduced', Date.UTC(2020, 0, 16), 'en-GB'), '16 Jan 2020');
  assert.equal(formatEnemyAxis('introduced', Date.UTC(2026, 8, 1), 'en-GB', true), 'Sept 2026');
  assert.equal(formatEnemyAxis('introduced', Date.UTC(2020, 0, 16), 'ja'), '2020年1月16日');
  assert.equal(formatEnemyAxis('hp', 100_000_000, 'en-GB', true), '100M');
  assert.equal(introductionDay(enemy({ introduced_by: 'undated' }), contents), undefined);
  assert.equal(introductionDay(enemy({ introduced_by: 'missing' }), contents), undefined);
  // A missing stat or date leaves the enemy off the plot. A declared zero stays on it.
  const points = enemyPoints([slug, enemy({ slug: 'no-weight', weight: null }), enemy({ slug: 'late', introduced_by: 'undated' })], contents, 'introduced', 'weight');
  assert.deepEqual(points, [{ enemy: slug, x: Date.UTC(2020, 0, 16), y: 0 }]);
});

test('enemy filters use rank, type, movement, attack range and attack type', () => {
  const rows = [
    enemy({ slug: 'a' }),
    enemy({ slug: 'b', rank: 'Boss', race: 'Sarkaz', movement: 'Flying', attack_position: 'Ranged', damage_type: ['Arts'] }),
    enemy({ slug: 'c', rank: 'Elite', race: 'Sarkaz', attack_position: 'Melee and Ranged', damage_type: ['Physical', 'Arts'] }),
    enemy({ slug: 'd', attack_position: null, damage_type: ['No Damage'] }),
  ];
  const slugs = (filters: Parameters<typeof filterEnemies>[1]) => filterEnemies(rows, filters).map(row => row.slug).join('');
  assert.equal(slugs({}), 'abcd');
  assert.equal(slugs({ rank: 'Boss' }), 'b');
  assert.equal(slugs({ type: 'Sarkaz' }), 'bc');
  assert.equal(slugs({ type: NO_TYPE }), 'ad');
  assert.equal(slugs({ movement: 'Flying' }), 'b');
  // An enemy that attacks both ways matches either range.
  assert.equal(slugs({ position: 'Melee' }), 'ac');
  assert.equal(slugs({ position: 'Ranged' }), 'bc');
  assert.equal(slugs({ damage: 'Arts' }), 'bc');
  assert.equal(slugs({ damage: 'No Damage' }), 'd');
  assert.equal(slugs({ rank: 'Elite', damage: 'Physical', position: 'Ranged' }), 'c');
  assert.equal(slugs({ rank: 'Boss', movement: 'Ground' }), '');
});

test('the enemy finder ranks a name ahead of a handbook code and drops everything else', () => {
  const rank = enemyRank('sar');
  assert.equal(rank({ name: 'Sarkaz Swordsman', index: 'B9' }), 0);
  assert.equal(rank({ name: 'Elite Sarkaz', index: 'B9' }), 1);
  assert.equal(rank({ name: 'Slug', index: 'SAR1' }), 2);
  assert.equal(rank({ name: 'Slug', index: null }), Infinity);
  assert.equal(enemyRank('  ')({ name: 'Slug', index: null }), 0);
});

test('the bundled handbook plots nearly every listed enemy on the default axes', () => {
  const listed = listedEnemies(getEnemySummaries());
  const introductions = new Map(getEnemyContents().map(content => [content.id, content]));
  const points = enemyPoints(listed, introductions, 'introduced', 'hp');
  assert.ok(listed.length > 1500);
  assert.ok(points.length / listed.length > 0.95, `${points.length} of ${listed.length}`);
  for (const axis of availableEnemyAxes(listed)) {
    assert.ok(enemyPoints(listed, introductions, axis.value, 'hp').length > 1000, axis.value);
  }
  const slug = listed.find(row => row.slug === 'originium_slug_enemy_1007_slime')!;
  assert.deepEqual([slug.hp, slug.atk, slug.def, slug.res, slug.rank], [550, 130, 0, 0, 'Normal']);
});

test('attack interval and move speed are axes only when the index carries them', () => {
  const older = [enemy({}), enemy({ slug: 'b' })];
  const base = ['introduced', 'hp', 'atk', 'def', 'res', 'weight'];
  assert.deepEqual(availableEnemyAxes(older).map(axis => axis.value), base);
  assert.deepEqual(availableEnemyAxes([]).map(axis => axis.value), base);
  assert.equal(enemyAxisValue('attack_interval', older[0], contents), undefined);
  assert.deepEqual(enemyPoints(older, contents, 'attack_interval', 'move_speed'), []);
  // A newer index: zero is a real value (never attacks, never moves) and null is no value.
  const newer = [
    enemy({ slug: 'slug', attack_interval: 1.7, move_speed: 1 }),
    enemy({ slug: 'still', attack_interval: 0, move_speed: 0 }),
    enemy({ slug: 'civilian', attack_interval: null, move_speed: 0.65 }),
  ];
  assert.deepEqual(availableEnemyAxes(newer).map(axis => axis.value), [...base, 'attack_interval', 'move_speed']);
  assert.deepEqual(enemyPoints(newer, contents, 'attack_interval', 'move_speed').map(point => [point.enemy.slug, point.x, point.y]),
    [['slug', 1.7, 1], ['still', 0, 0]]);
  assert.equal(enemyPoints(newer, contents, 'move_speed', 'hp').length, 3);
  assert.equal(formatEnemyAxis('attack_interval', 1.7, 'en-GB'), '1.7 s');
  assert.equal(formatEnemyAxis('move_speed', 0.65, 'en-GB'), '0.65');
  // Only one of the two fields present offers only that axis.
  assert.deepEqual(availableEnemyAxes([enemy({ move_speed: 1 })]).map(axis => axis.value), [...base, 'move_speed']);
});

test('the log scale keeps zero at the origin, orders every value and round-trips', () => {
  const hp = logScale([0, 550, 45000, 100_000_000]);
  assert.equal(hp.forward(0), 0);
  assert.ok(hp.forward(550) > 0 && hp.forward(550) < hp.forward(45000) && hp.forward(45000) < hp.forward(100_000_000));
  assert.ok(Math.abs(hp.inverse(hp.forward(45000)) - 45000) < 1e-6);
  // Negative values cannot occur for these stats; they clamp to zero instead of breaking the axis.
  assert.equal(hp.forward(-5), 0);
  // Small values spread too: the unit is the smallest positive value plotted.
  const speed = logScale([0, 0.4, 1, 5]);
  assert.equal(speed.unit, 0.4);
  assert.ok(speed.forward(0.4) > 0.25 && speed.forward(5) - speed.forward(1) > 0.5);
  assert.equal(logScale([0, 0]).forward(0), 0);
  // Ticks: zero plus round values, thinning to powers of ten across many decades.
  assert.deepEqual(logTicks(0, 100_000_000, 550, 6), [0, 1000, 10000, 100000, 1000000, 10000000, 100000000]);
  assert.deepEqual(logTicks(0, 5, 0.4, 6), [0, 0.2, 0.5, 1, 2, 5]);
  assert.deepEqual(logTicks(0, 100_000_000, 550, 3), [0, 1000, 100000, 10000000]);
  assert.deepEqual(logTicks(200, 900, 1, 6), [200, 500]);
  assert.deepEqual(logTicks(5, 5, 1, 6), []);
});

test('the page words enemy axes and their seconds as the English helpers do', async () => {
  const { TRENDS_TEXT } = await import('../../components/trends/strings');
  const { formatMessage } = await import('../../lib/i18n/siteText');
  const { ENEMY_AXES, enemyAxisInSeconds, formatEnemyNumber } = await import('../../lib/trends/enemies');
  for (const axis of ENEMY_AXES) {
    assert.equal(TRENDS_TEXT.messages[`enemies.axis.${axis.value}`], axis.label);
    assert.equal(TRENDS_TEXT.messages[`enemies.axisGroup.${axis.group}`], axis.group);
    const number = formatEnemyNumber(axis.value, 1.7, 'en-GB');
    assert.equal(enemyAxisInSeconds(axis.value) ? formatMessage(TRENDS_TEXT.messages['unit.seconds'], { value: number }, 'en') : number,
      formatEnemyAxis(axis.value, 1.7, 'en-GB'));
  }
});
