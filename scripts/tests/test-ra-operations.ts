import { test } from 'node:test';
import assert from 'node:assert/strict';
import index from '../../public/stages-index.json';
import { readOperations, type OperationMap } from '../../lib/stages/raOperations';
import { raMapData } from '../../lib/stages/raMap';
import { stageHref } from '../../lib/stages/stageLinks';

test('surveyed RA map stays with Tales Within the Sand', () => {
  assert.ok(raMapData('sandbox_1'));
  assert.equal(raMapData('sandbox_2'), null);
  assert.equal(readOperations('sandbox_1', []), null);
});

test('Relaunch Anchor exposes all published sublevels through their parent operations', () => {
  const rows = index.filter(row => row.contentId === 'sandbox_2');
  const board = readOperations('sandbox_2', rows.map(row => ({ code: row.code ?? '', slug: row.slug })));
  // A compatible release predating V3 may still serve the page during deployment.
  if (!rows.length) return assert.equal(board, null);
  assert.ok(board && board.stages.length >= 29);
  const reachable = new Set(board.stages.flatMap(s => s.slots).filter(Boolean));
  assert.equal(reachable.size, rows.length);
  for (const row of rows) {
    assert.ok(row.code && reachable.has(row.code));
    const map: OperationMap = board.maps[row.code];
    assert.ok(map.art || map.tiles.length);
    assert.equal(stageHref(map.slug, true), '/stages/browse?s=' + row.slug);
  }
});
