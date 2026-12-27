import assert from 'node:assert/strict';
import test from 'node:test';
import { groupSpawnPaths } from '../../lib/stages/spawnPaths';

test('path numbers follow first use, including repeated groups and enemies that share paths', () => {
  const spawn = (at: number, routeIndex: number, enemyId = 'a') =>
    ({ at, routeIndex, enemyId, enemy: 'Guard', speed: 1 });
  const groups = groupSpawnPaths([
    spawn(0, 8), spawn(0, 8), spawn(0, 1), spawn(3, 8, 'b'), spawn(3.5, 5), spawn(6, 1),
  ]);
  assert.deepEqual(groups, [
    { enemy: 'Guard', enemyId: 'a', first: 0, count: 4, paths: [
      { routeIndex: 8, number: 1, count: 2 }, { routeIndex: 1, number: 2, count: 2 },
    ] },
    { enemy: 'Guard', enemyId: 'b', first: 3, count: 1, paths: [{ routeIndex: 8, number: 1, count: 1 }] },
    { enemy: 'Guard', enemyId: 'a', first: 3.5, count: 1, paths: [{ routeIndex: 5, number: 3, count: 1 }] },
  ]);
  assert.deepEqual(groupSpawnPaths([]), []);
});
