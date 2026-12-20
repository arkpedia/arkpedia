import assert from 'node:assert/strict';
import test from 'node:test';
import { rankStat } from '../../lib/operators/statRanks';

test('higher stats rank the largest value best and the smallest worst', () => {
  assert.deepEqual(rankStat([3906, 2560, 2891], 'higher'), ['best', 'worst', undefined]);
});

test('lower-is-better stats such as DP cost flip the direction', () => {
  assert.deepEqual(rankStat([12, 20, 23, 21], 'lower'), ['best', undefined, 'worst', undefined]);
});

test('a neutral stat such as Block is never marked', () => {
  assert.deepEqual(rankStat([0, 2, 3], 'neutral'), [undefined, undefined, undefined]);
});

test('ties share the mark', () => {
  assert.deepEqual(rankStat([15, 10, 15, 10], 'higher'), ['best', 'worst', 'best', 'worst']);
});

test('nothing is marked when every value is equal or fewer than two are known', () => {
  assert.deepEqual(rankStat([70, 70, 70], 'lower'), [undefined, undefined, undefined]);
  assert.deepEqual(rankStat([500, undefined], 'higher'), [undefined, undefined]);
  assert.deepEqual(rankStat([], 'higher'), []);
});

test('a missing value is never ranked, even as the worst', () => {
  assert.deepEqual(rankStat([undefined, 300, 200], 'higher'), [undefined, 'best', 'worst']);
  assert.deepEqual(rankStat([Number.NaN, 300, 200], 'higher'), [undefined, 'best', 'worst']);
});
