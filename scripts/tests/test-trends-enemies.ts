import test from 'node:test';
import assert from 'node:assert/strict';
import { getEnemyContents, getEnemySummaries } from '../../lib/enemies/enemies';
import { listedEnemies } from '../../lib/enemies/enemyListing';
import type { EnemySummary } from '../../lib/enemies/enemyTypes';
import {
  ENEMY_AXES, NO_TYPE, enemyAxisValue, enemyPoints, enemyRank, filterEnemies, formatEnemyAxis, introductionDay,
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
  assert.equal(formatEnemyAxis('introduced', Date.UTC(2020, 0, 16)), '16 Jan 2020');
  assert.equal(formatEnemyAxis('hp', 100_000_000, true), '100M');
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
  for (const axis of ENEMY_AXES) {
    assert.ok(enemyPoints(listed, introductions, axis.value, 'hp').length > 1000, axis.value);
  }
  const slug = listed.find(row => row.slug === 'originium_slug_enemy_1007_slime')!;
  assert.deepEqual([slug.hp, slug.atk, slug.def, slug.res, slug.rank], [550, 130, 0, 0, 'Normal']);
});
