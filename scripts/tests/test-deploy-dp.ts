import test from 'node:test';
import assert from 'node:assert/strict';
import { dpAt } from '../../lib/stages/deployDp';

const rules = { initial: 10, interval: 1, max: 99 };

test('DP climbs one point per interval and stops at the stage ceiling', () => {
  assert.equal(dpAt(rules, [], 0), 10);
  assert.equal(dpAt(rules, [], 5.9), 15);
  assert.equal(dpAt(rules, [], 500), 99);
  assert.equal(dpAt({ initial: 10, interval: 3, max: 99 }, [], 3), 11);
  assert.equal(dpAt({ initial: 10, interval: null, max: 99 }, [], 60), 10);
});

test('a deployment spends its cost and a retreat refunds it', () => {
  assert.equal(dpAt(rules, [{ at: 4, delta: -12 }], 4), 2);
  assert.equal(dpAt(rules, [{ at: 4, delta: -12 }], 10), 8);
  assert.equal(dpAt(rules, [{ at: 4, delta: -12 }, { at: 6, delta: 12 }], 10), 20);
});

test('DP that sat at the ceiling climbs again after a deployment', () => {
  assert.equal(dpAt(rules, [{ at: 200, delta: -20 }], 200), 79);
  assert.equal(dpAt(rules, [{ at: 200, delta: -20 }], 205), 84);
  assert.equal(dpAt(rules, [{ at: 200, delta: -20 }], 400), 99);
});

test('scrubbing back before a deployment still counts its cost, never below zero', () => {
  assert.equal(dpAt(rules, [{ at: 20, delta: -25 }], 16), 1);
  assert.equal(dpAt(rules, [{ at: 20, delta: -25 }], 2), 0);
});
