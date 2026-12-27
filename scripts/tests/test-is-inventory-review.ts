import assert from 'node:assert/strict';
import test from 'node:test';
import { collectHits } from '../../lib/is-planner/inventory';
import { readFloorMaps, storedFloorMaps } from '../../lib/is-planner/guide';
import { defaultFloorDraft } from '../../lib/is-planner/floorDraft';

const item = { kind: 'movement', id: 'rogue_6_scrap_M_03' } as const;
const beacon = { kind: 'collectible', id: 'rogue_6_relic_final_3' } as const;

test('scrolling needs consecutive identifications and keeps items seen earlier', () => {
  const first = collectHits([], [beacon, item], []);
  assert.deepEqual(first, []);
  const second = collectHits(first, [beacon], [beacon, item]);
  assert.deepEqual(second, [beacon]);
  assert.deepEqual(collectHits(second, [], [beacon]), [beacon]);
  assert.deepEqual(collectHits(second, [item], [item]).map(hit => hit.id), [beacon.id, item.id]);
  assert.deepEqual(collectHits([], [beacon]), [beacon]);
});

test('unknown counts need corroboration and conflicting counts wait for user correction', () => {
  const full = { ...item, charges: 3 };
  const partial = { ...item, charges: 1 };
  const first = collectHits([], [partial], [full]);
  assert.equal(first[0].charges, undefined);
  const confirmed = collectHits(first, [partial], [partial]);
  assert.equal(confirmed[0].charges, 1);
  const conflict = collectHits(confirmed, [full], [full]);
  assert.equal(collectHits(conflict, [full], [full])[0].charges, undefined);
  assert.equal(collectHits(confirmed, [item], [item])[0].charges, 1);
  assert.equal(collectHits([], [item])[0].charges, undefined);
});

test('explicitly reset floors stay reset after JSON storage, untouched floors can still inherit charges', () => {
  const maps = { 2: defaultFloorDraft(2), 3: undefined };
  const restored = readFloorMaps(JSON.parse(JSON.stringify(storedFloorMaps(maps))));
  assert.equal(restored[2]?.floor, 2);
  assert.ok(3 in restored);
  assert.equal(restored[3], undefined);
  assert.ok(!(4 in restored));
  assert.equal(readFloorMaps({ 2: null }, maps[2])[2], undefined);
});
