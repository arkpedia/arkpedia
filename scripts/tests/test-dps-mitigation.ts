import test from 'node:test';
import assert from 'node:assert/strict';
import { burstThreshold, hitsRequired, initialTarget, mitigate, resist, weaknessType } from '../../lib/dps/mitigation';

test('a physical volley applies DEF and the five-percent minimum to each hit', () => {
  const target = { ...initialTarget, def: 99 };
  assert.equal(5 * mitigate(100, 'Physical', target), 25);
  assert.equal(mitigate(500, 'Physical', target), 401);
  assert.equal(mitigate(0, 'Physical', target), 0);
});

test('Arts, elemental damage and injury use their own resistance, and true damage ignores them', () => {
  const target = { ...initialTarget, res: -25, elementalRes: 75, injuryRes: 120 };
  assert.equal(mitigate(80, 'Arts', target), 100);
  assert.equal(mitigate(80, 'Elemental', target), 20);
  assert.equal(resist(80, target.injuryRes), 4);
  assert.equal(mitigate(80, 'True', target), 80);
});

test('weakness uses the effective target per packet and keeps Arts for ties within rounding error', () => {
  const target = { ...initialTarget, def: 20, res: 20 };
  assert.equal(weaknessType(50, target), 'Arts');
  assert.equal(weaknessType(100, target), 'Arts');
  assert.equal(weaknessType(200, target), 'Physical');
  assert.equal(weaknessType(100, { ...target, def: 20 - 1e-10 }), 'Arts');
  assert.equal(weaknessType(100, { ...target, def: 20 - 1e-8 }), 'Physical');
  assert.equal(weaknessType(100, { ...target, def: 900, res: 100 }), 'Arts');
});

test('burst thresholds respect the enemy tier and phase override without adding a hit for floating-point noise', () => {
  assert.equal(burstThreshold({ ...initialTarget, tier: 'Grunt' }), 1000);
  assert.equal(burstThreshold({ ...initialTarget, tier: 'Elite' }), 1000);
  assert.equal(burstThreshold({ ...initialTarget, tier: 'Boss' }), 2000);
  assert.equal(burstThreshold({ ...initialTarget, thresholdOverride: 3600 }), 3600);
  assert.equal(hitsRequired(0.1 * 14, 0.2), 7);
  assert.equal(hitsRequired(1.4001, 0.2), 8);
  assert.equal(hitsRequired(2000, 0), null);
  assert.equal(hitsRequired(2000, -1), null);
});
