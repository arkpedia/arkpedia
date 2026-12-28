import assert from 'node:assert/strict';
import test from 'node:test';
import { scanRoster } from '../../lib/is-planner/ownedView';
import { collectHits, confirmedHits, syncInventory } from '../../lib/is-planner/inventory';
import { readFloorMaps, storedFloorMaps } from '../../lib/is-planner/guide';
import { defaultFloorDraft } from '../../lib/is-planner/floorDraft';

const item = { kind: 'movement', id: 'rogue_6_scrap_M_03' } as const;
const beacon = { kind: 'collectible', id: 'rogue_6_relic_final_3' } as const;

test('only a complete stable Operator visit removes stale recruits across scrolls', () => {
  const run = { owned: [], recruited: ['Nightmare', 'Orchid', 'Click'] };
  const team = (...ids: string[]) => ids.map(id => ({ id, kind: 'operator' as const }));
  const first = scanRoster(3, team('Beagle', 'Click'), run.recruited);
  const left = scanRoster(3, team('Beagle', 'Click'), run.recruited, first.page);
  assert.equal(left.hits.some(hit => hit.removed), false);
  const moving = scanRoster(3, team('Click', 'Yu'), run.recruited, left.page);
  assert.equal(moving.hits.some(hit => hit.removed), false);
  const right = scanRoster(3, team('Click', 'Yu'), run.recruited, moving.page);
  assert.deepEqual(right.hits.filter(hit => hit.removed).map(hit => hit.id), ['Nightmare', 'Orchid']);
  assert.equal(confirmedHits(right.hits, moving.hits).some(hit => hit.removed), false);
  const sync = (hits: typeof first.hits) => syncInventory(run, defaultFloorDraft(1), [], hits).recruited;
  assert.deepEqual(sync([...left.hits, ...confirmedHits(right.hits, right.hits)]), ['Click', 'Beagle', 'Yu']);
  assert.deepEqual(sync(team('Carnelian')), run.recruited);
  for (const count of [undefined, 4]) {
    assert.equal(scanRoster(count, team('Click', 'Yu'), run.recruited, right.page).hits.some(hit => hit.removed), false);
  }
});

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

test('automatic inventory requires consecutive owned views, preserves unknowns and merges absolute counts', () => {
  const draft = defaultFloorDraft(1);
  const run = { owned: ['sold'], recruited: ['existing'], materials: { moss: 3 } };
  const engine = { ...item, ownedView: true, charges: 2 };
  const movement = [{ ...item, uses: 3, name: 'Engine', description: '', energyCost: 0, offsets: null,
    targets: [], random: false, energyGain: 0, expires: false }];
  const hits = [{ ...beacon, ownedView: true }, { ...beacon, id: 'sold', ownedView: true, removed: true },
    { kind: 'operator' as const, id: 'new', ownedView: true }, engine, { ...engine, id: 'moss', material: true, copies: 1, partial: true }];
  assert.deepEqual(confirmedHits(hits, []), []);
  assert.deepEqual(confirmedHits([engine], [{ ...engine, partial: true }]), []);
  const next = syncInventory(run, draft, movement, confirmedHits(hits, hits));
  assert.deepEqual(next.owned, [beacon.id]);
  assert.deepEqual(next.recruited, ['existing', 'new']);
  assert.equal(next.materials?.moss, 3);
  assert.equal(next.draft.uses[item.id], 2);
  assert.deepEqual(next.review, []);
  const repeat = syncInventory(next, next.draft, movement, hits);
  assert.equal(repeat.draft, next.draft);
  assert.equal(repeat.recruited, next.recruited);
  assert.equal(repeat.owned, next.owned);
  const uncertain = [beacon, { ...beacon, ownedView: true, variants: ['a', 'b'] },
    { ...engine, charges: undefined }, { ...engine, charges: 0, partial: true, removed: true }];
  const result = syncInventory(next, next.draft, movement, uncertain);
  assert.deepEqual(result.review, uncertain);
  assert.equal(result.draft.uses[item.id], 2);
  const removed = syncInventory(next, next.draft, movement, [{ ...engine, charges: 0, removed: true },
    { ...engine, id: 'moss', material: true, copies: 1 }]);
  assert.equal(removed.draft.uses[item.id], 0);
  assert.equal(removed.materials?.moss, 1);
});

test('a full Receptacle restores routing and replaces a stale total, one equipped copy cannot lower it', () => {
  const id = 'rogue_6_scrap_M_05';
  const movement = [{ id, name: 'Air Cushion', uses: 2, description: '', offsets: null, targets: [],
    energyCost: 1, energyGain: 0, random: false, expires: false }];
  const pair = { kind: 'movement' as const, id, copies: 2, charges: 4, ownedView: true };
  const draft = { ...defaultFloorDraft(), checkCharges: true, unknownUses: [id] };
  const synced = syncInventory({ owned: [] }, draft, movement, [pair]);
  assert.equal(synced.draft.uses[id], 4);
  assert.equal(synced.draft.checkCharges, undefined);
  assert.equal(synced.draft.unknownUses, undefined);
  const one = { ...pair, charges: 2, copies: 1, partial: true };
  assert.equal(syncInventory(synced, synced.draft, movement, [one]).draft.uses[id], 4);
  const spent = { ...pair, charges: 3 };
  assert.equal(syncInventory(synced, synced.draft, movement, [spent]).draft.uses[id], 3);
  assert.deepEqual(collectHits([pair], [spent], [spent]), [spent]);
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
