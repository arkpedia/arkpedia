import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/ccb-matrix.json';
import { baseSelection, indicatorSlots, matrixScore, maximumMatrixScore, toggleIndicator, type MatrixArchive } from '../../lib/ccb/matrix';

const { batches } = archive as unknown as MatrixArchive;
const patriot = batches[0].stages[0];

test('the archive holds two batches of four stages with their medal thresholds', () => {
  assert.deepEqual(batches.map(batch => batch.stages.map(stage => stage.code)), [['7-18', 'LS-4', 'H5-1', 'H9-2'], ['M8-8', '11-6', 'H6-3', 'H11-1']]);
  for (const stage of batches.flatMap(batch => batch.stages)) {
    assert.deepEqual([stage.medalScore, stage.platedScore], [8, 15]);
    assert.ok(stage.indicators.some(row => row.essential && !row.exclusion), `${stage.code} has a fixed indicator`);
    assert.ok(stage.indicators.filter(row => row.essential).every(row => row.score === 0), 'base indicators give no score');
    assert.ok(maximumMatrixScore(stage) >= stage.platedScore);
  }
  assert.equal(patriot.name, 'Death of a Patriot');
  assert.equal(batches[1].stages[0].name, null);
});

test('base indicators: the fixed one stays, and each group always keeps exactly one', () => {
  const start = baseSelection(patriot);
  assert.deepEqual(start, ['base', 'enemy_leveltype_attribute_a']);
  assert.deepEqual(toggleIndicator(patriot, start, 'base'), start);
  assert.deepEqual(toggleIndicator(patriot, start, 'enemy_leveltype_attribute_a'), start, 'a base group cannot be emptied');
  assert.deepEqual(toggleIndicator(patriot, start, 'enemy_leveltype_attribute_b'), ['base', 'enemy_leveltype_attribute_b']);
  assert.equal(matrixScore(patriot, start), 0);
});

test('extra indicators toggle, alternatives replace each other, and only they score', () => {
  let selected = baseSelection(patriot);
  selected = toggleIndicator(patriot, selected, 'enemy_patrt_5');
  selected = toggleIndicator(patriot, selected, 'enemy_sotiab_2');
  assert.equal(matrixScore(patriot, selected), 7);
  selected = toggleIndicator(patriot, selected, 'enemy_sotiab_3');
  assert.ok(!selected.includes('enemy_sotiab_2'));
  assert.equal(matrixScore(patriot, selected), 8);
  selected = toggleIndicator(patriot, selected, 'enemy_patrt_5');
  assert.equal(matrixScore(patriot, selected), 3);
  // The game's rows: the free indicators, then the groups of alternatives.
  assert.deepEqual(indicatorSlots(patriot, false).map(slot => slot.alternatives.length), [1, 1, 1, 1, 1, 2, 2, 2, 3]);
  assert.deepEqual(indicatorSlots(patriot, true).map(slot => [slot.fixed, slot.alternatives.length]), [[true, 1], [false, 2]]);
  assert.equal(maximumMatrixScore(patriot), 5 + 3 + 2 + 2 + 2 + 3 + 3 + 3 + 2);
});
