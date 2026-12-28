import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import {
  chooseLayout, defaultFloorDraft, readFloorDraft, toggleEdge, undoFloor,
  type Floor2Layout, type FloorDraft, type FloorTwoData,
} from '../../lib/is-planner/floorDraft';
import { planFloor } from '../../lib/is-planner/floorRoute';
import { automaticRoads, undoRoad, verifyRoads, type Road, type RoadEvidence } from '../../lib/is-planner/roadEvidence';

const layout: Floor2Layout = {
  id: 1, start: 0, exits: [2], nodes: [0, 1, 2, 5, 6, 7],
  edges: [[0, 5], [5, 6], [6, 1], [1, 2], [6, 7]],
};
const data: FloorTwoData = {
  width: 5, height: 4, layouts: [layout], artifacts: [],
  source: { credit: '', url: '', license: '', notice: '' },
};
const grid = { x: .62, y: .32, pitch: .19 };
const add = { a: 0, b: 1, connected: true };
const remove = { a: 5, b: 6, connected: false };
const agreement = { a: 1, b: 2, connected: true };

function initial(map = layout): FloorDraft {
  return { ...chooseLayout(defaultFloorDraft(), map), energy: 4, uses: { rogue_6_scrap_M_02: 1 },
    history: [{ energy: 5, current: 5, uses: {}, resolved: [5] }] };
}

function camera(draft = initial(), map = layout) {
  let prior: RoadEvidence | undefined;
  let now = 0;
  const frame = (roads?: Road[]) => ({ layout: map, grid, current: map.start, roads });
  function read(sample?: Parameters<typeof verifyRoads>[2], elapsed = 650) {
    now += elapsed;
    const result = verifyRoads(prior, draft, sample, now);
    prior = result.evidence;
    draft = result.draft;
    return result;
  }
  function repeat(times: number, ...roads: Road[]) {
    let result = read(frame(roads));
    for (let i = 1; i < times; i++) result = read(frame(roads));
    return result;
  }
  return { read, repeat, frame, pause: () => { prior = undefined; } };
}

test('live correction shortens the route without mutating the template, resources or movement history', () => {
  const before = initial();
  const c = camera(before);
  const original = structuredClone(layout);
  assert.equal(planFloor(before, data).paths[0].energy, 4);
  assert.equal(c.repeat(4, add, add, agreement).draft, before);
  const checked = c.repeat(1, add, agreement);
  assert.deepEqual(checked.roads, [add, agreement]);
  assert.deepEqual(automaticRoads(checked.draft), [add]);
  assert.equal(planFloor(checked.draft, data).paths[0].energy, 2);
  assert.equal(checked.draft.history, before.history);
  assert.equal(checked.draft.uses, before.uses);
  assert.equal(checked.draft.energy, 4);
  assert.equal(checked.draft.layout, 1);
  assert.deepEqual(layout, original);
  assert.equal(c.repeat(4, add).draft, checked.draft);
  assert.deepEqual(undoFloor(checked.draft).autoRoads, [add]);
  const saved = JSON.parse(JSON.stringify(checked.draft));
  assert.deepEqual(readFloorDraft(saved), checked.draft);
  assert.ok(!('grid' in saved || 'evidence' in saved || 'streaks' in saved));
});

test('removal needs five explicit negatives; silence, partial reads and missing pairs erase only the evidence', () => {
  const before = initial();
  const c = camera(before);
  assert.equal(c.repeat(4, remove).confirmed, 0);
  assert.equal(c.repeat(1, agreement).confirmed, 0);
  assert.equal(c.repeat(4, remove).draft, before);
  assert.equal(c.read(undefined).evidence, undefined);
  assert.equal(c.repeat(4, remove).draft, before);
  assert.equal(c.read(c.frame([])).evidence, undefined);
  assert.equal(c.repeat(4, remove).draft, before);
  const changed = c.repeat(1, remove).draft;
  assert.deepEqual(changed.autoRoads, [remove]);
  assert.equal(planFloor(changed, data).issue, 'unreachable');
  assert.equal(c.repeat(20, remove).draft, changed);
  assert.deepEqual(layout.edges[1], [5, 6]);
});

test('a switch, shifted or slowly drifting marker, drop, pause, stale timestamp or contradictory pair breaks the streak', () => {
  const before = initial();
  const frame = camera().frame([add]);
  for (const interrupted of [
    { ...frame, layout: { ...layout, floor: 3 } },
    { ...frame, layout: { ...layout, id: 2 } },
    { ...frame, layout: { ...layout, width: 9 } },
    { ...frame, layout: { ...layout, start: 6 } },
    { ...frame, current: 6 }, { ...frame, grid: undefined },
    { ...frame, grid: { ...grid, x: grid.x + .03 } },
    { ...frame, grid: { ...grid, pitch: grid.pitch * 1.05 } },
    { ...frame, roads: [add, { ...add, connected: false }] },
    { ...frame, roads: [{ ...add, connected: false }] },
  ]) {
    const c = camera(before);
    c.repeat(4, add);
    assert.equal(c.read(interrupted).draft, before);
    assert.equal(c.repeat(2, add).draft, before);
  }
  const c = camera(before);
  c.repeat(4, add);
  c.pause();
  assert.equal(c.repeat(2, add).draft, before);
  assert.equal(c.read(frame, 4000).draft, before);
  assert.equal(c.read(frame, 0).draft, before);
  assert.equal(c.read({ ...frame, grid: { ...grid, x: grid.x + .006 } }).draft, before);
  assert.equal(c.read({ ...frame, grid: { ...grid, x: grid.x + .012 } }).draft, before);
});

test('confirmed links and gaps stay fixed across pauses and reloads until edited or reset', () => {
  const saved = camera().repeat(5, add, remove, agreement).draft;
  const loaded = readFloorDraft(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(loaded.checkedRoads, [agreement]);
  const c = camera(loaded);
  c.pause();
  const result = c.repeat(30, ...[add, remove, agreement].map(r => ({ ...r, connected: !r.connected })));
  assert.equal(result.draft, loaded);
  assert.equal(result.visible, 0);
  assert.equal(result.evidence, undefined);
  const edited = toggleEdge(loaded, agreement.a, agreement.b);
  assert.equal(edited.checkedRoads, undefined);
  assert.deepEqual(edited.manualRoads, [{ ...agreement, connected: false }]);
  const reset = chooseLayout(edited, layout);
  assert.equal(reset.manualRoads, undefined);
  assert.equal(reset.autoRoads, undefined);
  assert.equal(reset.checkedRoads, undefined);
  assert.deepEqual(camera(reset).repeat(5, agreement).draft.checkedRoads, [agreement]);
});

test('individual undo and manual additions or removals are protected on every later read and reload', () => {
  const both = camera().repeat(5, add, remove).draft;
  assert.deepEqual(automaticRoads(both), [add, remove]);
  const edited = undoRoad(both, add.b, add.a);
  assert.deepEqual(automaticRoads(edited), [remove]);
  assert.deepEqual(edited.manualRoads, [{ ...add, connected: false }]);
  assert.equal(undoRoad(edited, add.a, add.b), edited);
  assert.equal(edited.layout, 1);
  assert.equal(edited.history, both.history);
  const loaded = readFloorDraft(JSON.parse(JSON.stringify(edited)));
  assert.deepEqual(loaded, edited);
  const result = camera(loaded).repeat(10, add, remove);
  assert.equal(result.draft, loaded);
  assert.deepEqual(result.roads, []);
  for (const road of [add, remove]) {
    const before = initial();
    const manual = toggleEdge(before, road.b, road.a);
    assert.equal(manual.layout, before.layout);
    assert.equal(manual.history, before.history);
    assert.deepEqual(manual.manualRoads, [road]);
    const saved = readFloorDraft(manual);
    assert.equal(camera(saved).repeat(10, { ...road, connected: !road.connected }).draft, saved);
  }
});

test('invalid geometry, phantom endpoints and forged or conflicting edit metadata do not change a road', () => {
  const before = initial();
  const invalid = [[-1, 0], [4, 5], [1, 1], [0, 6], [2, 3], [0, 1.5], [19, 20], [1, 0]]
    .map(([a, b]) => ({ a, b, connected: true }));
  assert.equal(camera(before).repeat(7, ...invalid).draft, before);
  assert.equal(camera({ ...before, layout: null }).repeat(7, add).evidence, undefined);
  const saved = readFloorDraft({ ...before, autoRoads: [null, agreement, agreement, add, ...invalid],
    manualRoads: [{ ...agreement, extra: true }, { ...remove, connected: 'false' }] });
  assert.deepEqual(saved.manualRoads, [agreement]);
  assert.deepEqual(automaticRoads(saved), []);
  assert.deepEqual(readFloorDraft(saved, 4), defaultFloorDraft(4));
});

const file = 'data/is-planner/guide-7.json';
const guide = existsSync(file) && JSON.parse(readFileSync(file, 'utf8'));
test('every Global layout accepts its own explicit road readings without editing shared layout data', { skip: !guide?.floorLayouts }, () => {
  const layouts: Floor2Layout[] = [...guide.floor2.layouts, ...Object.values(guide.floorLayouts as Record<string, Floor2Layout[]>).flat()];
  assert.equal(layouts.length, 44);
  for (const map of layouts) {
    const before = initial(map);
    const readings = map.edges.map(([a, b]) => ({ a: Math.min(a, b), b: Math.max(a, b), connected: true }));
    const c = camera(before, map);
    const agreed = c.repeat(5, ...readings);
    assert.equal(agreed.draft.edges, before.edges);
    assert.deepEqual(agreed.draft.checkedRoads, readings);
    assert.equal(agreed.confirmed, map.edges.length);
    const edit = { ...readings.at(-1)!, connected: false };
    assert.equal(c.repeat(10, edit).draft, agreed.draft);
    const updated = camera(before, map).repeat(5, edit).draft;
    assert.equal(updated.edges.length + 1, map.edges.length);
    assert.deepEqual(readFloorDraft(updated, before.floor).autoRoads, [edit]);
    assert.deepEqual(undoRoad(updated, edit.a, edit.b).manualRoads, [readings.at(-1)!]);
  }
});
