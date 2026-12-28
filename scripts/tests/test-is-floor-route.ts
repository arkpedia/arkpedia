import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  chooseLayout, defaultFloorDraft, matchingLayouts, moveFloor, planFloor, readFloorDraft,
  setNode, toggleEdge, undoFloor, type FloorDraft, type FloorTwoData,
} from '../../lib/is-planner/floorRoute';
import { routeStatus } from '../../lib/is-planner/guide';
import type { RunData } from '../../lib/is-planner/runTypes';

const data: FloorTwoData = {
  width: 5, height: 4, artifacts: [], source: { credit: '', url: '', license: '', notice: '' },
  layouts: [{ id: 1, start: 0, nodes: [0, 1, 2, 5, 6, 7, 10], exits: [2],
    edges: [[0, 1], [1, 2], [0, 5], [5, 6], [6, 7], [7, 2], [5, 10]] }],
};
function sample(energy: number): FloorDraft {
  return { ...chooseLayout(defaultFloorDraft(), data.layouts[0]), energy,
    nodes: { 1: 'BATTLE_NORMAL', 5: 'EMPTY', 7: 'REST', 10: 'EXPEDITION' } };
}

test('manual observations reject invalid links, trace undirected paths, and stop on an impossible exit', () => {
  const empty = defaultFloorDraft();
  assert.equal(planFloor(empty, data).issue, 'position');
  let map = setNode(empty, 0, 'start');
  assert.equal(planFloor(map, data).issue, 'exit');
  map = setNode(map, 2, 'exit');
  assert.equal(planFloor(map, data).issue, 'unreachable');
  assert.equal(toggleEdge(map, 4, 5), map);
  assert.equal(toggleEdge(map, 0, 6), map);
  map = toggleEdge(toggleEdge(map, 1, 0), 1, 2);
  assert.deepEqual(planFloor(map, data).paths[0].cells, [0, 1, 2]);
  assert.equal(planFloor(toggleEdge(map, 2, 1), data).issue, 'unreachable');
  assert.equal(matchingLayouts(setNode(map, 3, 'start'), data).length, 0);
});

test('safer and reward routes respect the budget, never budgeting a refill at a Safe House', () => {
  const plan = planFloor(sample(4), data, undefined, 10);
  const [direct, safe, reward, via] = plan.paths;
  assert.equal(direct.combat, 1);
  assert.deepEqual(direct.cells, [0, 1, 2]);
  assert.deepEqual(safe.cells, [0, 5, 6, 7, 2]);
  assert.equal(safe.unknown, 1);
  assert.equal(safe.combat, 0);
  assert.equal(reward.rewards, 1);
  assert.equal(via.goal, 'via');
  assert.equal(via.energy, 6);
  assert.equal(via.shortage, 2);
  assert.equal(via.rewards, 2);
  assert.deepEqual(via.cells, [0, 5, 10, 5, 6, 7, 2]);
  const full = planFloor(sample(6), data);
  assert.equal(full.paths[2].rewards, 2);
  assert.equal(planFloor(sample(3), data).paths[1].combat, 1);
  assert.equal(planFloor(sample(1), data).paths[0].shortage, 1);
});

test('only one affordable step advances, leaving marks a tile complete and undo restores state', () => {
  const start = sample(2);
  const [first, second] = planFloor(start, data).paths[0].steps;
  assert.equal(moveFloor(start, data, second), start);
  const arrived = moveFloor(start, data, { ...first, energy: 0, gain: 100 });
  assert.equal(arrived.current, 1);
  assert.equal(arrived.energy, 1);
  assert.equal(planFloor(arrived, data).issue, undefined);
  assert.ok(planFloor(arrived, data).moves.some(move => move.to === second.to));
  const done = moveFloor(arrived, data, second);
  assert.ok(done.resolved.includes(1));
  assert.equal(done.energy, 0);
  assert.equal(planFloor(done, data).issue, 'arrived');
  assert.deepEqual(undoFloor(undoFloor(done)), start);
  const short = sample(0);
  assert.equal(moveFloor(short, data, first), short);
});

test('saved maps are bounded and invalid observations never make a path cheaper', () => {
  const draft = readFloorDraft({ current: 22, start: -1, layout: 77, exits: [2, 2, 31], energy: 9e8,
    edges: [[0, 1], [1, 0], [1, 1], [4, 5], [1, 2, 3], null], resolved: ['2', 1, 1],
    nodes: { '1': 'EVENTS', '2': 'BATTLE_NORMAL', '21': 'EMPTY' },
    uses: { prototype: 1, rogue_6_scrap_M_09: -2 }, history: Array(84).fill({ current: 1, energy: Infinity }) });
  assert.deepEqual(draft.edges, [[0, 1]]);
  assert.deepEqual(draft.resolved, [1]);
  assert.deepEqual(draft.nodes, { 2: 'BATTLE_NORMAL' });
  assert.deepEqual(draft.uses, {});
  assert.equal(draft.history.length, 32);
  assert.equal(draft.history[0].energy, 0);
  assert.equal(draft.energy, 0);
  assert.equal(draft.layout, null);
  assert.equal(draft.current, null);
  assert.deepEqual(readFloorDraft(null), defaultFloorDraft());
  assert.deepEqual(readFloorDraft(sample(6)), sample(6));
});

const file = 'data/is-planner/guide-7.json';
const guide = existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).floor2 as FloorTwoData;
const archive = guide ? test : test.skip;

archive('all ten floor maps have valid walking costs, unique matches and intact session round trips', () => {
  assert.ok(guide);
  assert.equal(guide.layouts.length, 10);
  const ambiguous = setNode(defaultFloorDraft(), 19, 'start');
  assert.deepEqual(matchingLayouts(ambiguous, guide).map(row => row.id), [9, 10]);
  assert.deepEqual(matchingLayouts(setNode(ambiguous, 9, 'exit'), guide).map(row => row.id), [10]);
  assert.deepEqual(matchingLayouts(setNode(ambiguous, 0, 'exit'), guide).map(row => row.id), [9]);
  assert.equal(matchingLayouts(setNode(ambiguous, 9, 'start'), guide).length, 0);
  for (const layout of guide.layouts) {
    const draft = chooseLayout(defaultFloorDraft(), layout);
    assert.deepEqual(readFloorDraft(draft), draft);
    assert.deepEqual(matchingLayouts(draft, guide).map(l => l.id), [layout.id]);
    const plan = planFloor(draft, guide);
    assert.equal(plan.issue, undefined);
    assert.equal(plan.paths[0].energy, [5, 5, 3, 4, 4, 4, 4, 5, 5, 4][layout.id - 1]);
    for (const path of plan.paths) {
      assert.equal(path.cells[0], layout.start);
      assert.ok(layout.exits.includes(path.cells.at(-1)!));
      assert.equal(path.energy, path.steps.length);
      assert.equal(path.shortage, path.energy);
    }
  }
});

archive('Reconcile and Reshape target outstanding nodes only, including dead ends', () => {
  assert.ok(guide);
  const run = JSON.parse(readFileSync('data/is-planner/runs-7.json', 'utf8')) as RunData;
  const status = (n: number, owned: string[]) => routeStatus(run.endings[n - 1], [], owned);
  const map = setNode(sample(5), 6, 'BATTLE_SHOP');
  const reconcile = planFloor(map, guide, status(3, []));
  assert.equal(reconcile.target, 'EXPEDITION');
  assert.equal(reconcile.paths.find(p => p.goal === 'ending')?.shortage, 1);
  assert.equal(planFloor(map, guide, status(3, ['rogue_6_relic_final_3'])).target, undefined);
  assert.equal(planFloor(map, guide, status(2, [])).target, 'BATTLE_SHOP');
  for (const suffix of ['1', '2', '3']) {
    assert.equal(planFloor(map, guide, status(2, ['rogue_6_relic_final_' + suffix])).target, undefined);
  }
  assert.equal(planFloor({ ...map, resolved: [...map.resolved, 10] }, guide, status(3, [])).paths.some(p => p.goal === 'ending'), false);
});

archive('movement items respect offsets, target restrictions, remaining uses, refunds and random exclusions', () => {
  assert.ok(guide);
  const map = setNode(sample(2), 6, 'SCRAP_SHOP');
  const equip = (number: number) => {
    const item = guide.artifacts.find(a => a.id.endsWith('_' + String(number).padStart(2, '0')))!;
    const draft = { ...map, uses: { [item.id]: item.uses } };
    const moves = planFloor(draft, guide).moves.filter(move => move.artifact);
    for (const move of moves) {
      const after = moveFloor(draft, guide, move);
      assert.equal(after.uses[item.id], item.uses - 1);
      assert.equal(after.energy, draft.energy - item.energyCost + item.energyGain);
      assert.deepEqual(undoFloor(readFloorDraft(after)), draft);
    }
    return moves.map(move => move.to).sort((a, b) => a - b);
  };
  assert.equal(guide.artifacts.length, 12);
  for (let i = 1; i <= 12; i++) assert.equal(equip(i).length === 0, i === 7);
  assert.deepEqual(equip(1), [1, 2, 5, 10]);
  assert.deepEqual(equip(2), [1, 5, 6]);
  assert.deepEqual(equip(9), [5, 7, 10]);
  assert.deepEqual(equip(10), [6]);
  const id = 'rogue_6_scrap_M_12';
  const free = { ...sample(0), uses: { [id]: 1 } };
  const direct = planFloor(free, guide).paths[0];
  assert.equal(direct.shortage, 0);
  assert.equal(direct.steps[0].artifact, id);
  assert.equal(direct.steps.slice(1).some(step => step.artifact), false);
  const used = moveFloor(free, guide, direct.steps[0]);
  assert.equal(used.energy, 3);
  assert.equal(used.uses[id], 0);
  const restart = setNode(used, 0, 'current');
  assert.equal(moveFloor(restart, guide, direct.steps[0]), restart);
});

test('both exit tile types end the path until the exit is removed or reclassified', () => {
  for (const kind of ['EVACUATE', 'FINAL']) {
    const draft = setNode(sample(3), 1, kind);
    assert.deepEqual(planFloor(draft, data).paths[0].cells, [0, 1]);
    assert.deepEqual(readFloorDraft({ ...draft, exits: [2] }), draft);
    const removed = setNode(draft, 1, 'exit');
    assert.equal(removed.nodes[1], undefined);
    assert.deepEqual(removed.exits, [2]);
    assert.deepEqual(planFloor(setNode(draft, 1, 'EMPTY'), data).paths[0].cells, [0, 1, 2]);
  }
});

test('legacy saves use Floor 2, while other floors have independent bounds, positions, items and undo histories', () => {
  const legacy = { current: 19, resolved: [19], edges: [[19, 18]], energy: 8, uses: { rogue_6_scrap_M_04: 1 } };
  assert.deepEqual(readFloorDraft(legacy), { ...defaultFloorDraft(), ...legacy });
  assert.deepEqual(readFloorDraft(legacy, 3), defaultFloorDraft(3));
  assert.deepEqual(readFloorDraft({ ...legacy, floor: 3, width: 999 }, 3), defaultFloorDraft(3));
  const fifth = chooseLayout(readFloorDraft(legacy), {
    floor: 5, width: 10, height: 5, id: 1, nodes: [47, 48, 49], edges: [[47, 48], [48, 49]], start: 47,
    exits: [], bosses: [49],
  });
  assert.deepEqual(fifth.uses, {});
  assert.equal(fifth.energy, 0);
  assert.deepEqual(fifth.exits, [49]);
  assert.equal(fifth.nodes[49], 'BATTLE_BOSS');
  assert.deepEqual(readFloorDraft(fifth, 5), fifth);
  assert.deepEqual(readFloorDraft(fifth, 2), defaultFloorDraft(2));
  const previous = { ...fifth, energy: 2 };
  const plan = planFloor(previous, data);
  assert.equal(plan.paths[0].combat, 1);
  const moved = moveFloor(previous, data, plan.moves[0]);
  assert.equal(moved.current, 48);
  assert.deepEqual(undoFloor(readFloorDraft(moved)), previous);
  assert.deepEqual(chooseLayout(moved, data.layouts[0]).history, []);
  assert.equal(toggleEdge(fifth, 9, 10), fifth);
  assert.equal(toggleEdge(fifth, 49, 50), fifth);
  assert.equal(setNode(fifth, 50, 'BATTLE_BOSS'), fifth);
  const manual = setNode(fifth, 48, 'BATTLE_BOSS');
  assert.deepEqual(planFloor(manual, data).paths[0].cells, [47, 48]);
  assert.equal(setNode(manual, 48, 'exit').nodes[48], undefined);
});

test('fully connected 10×5 custom board handles high IDs, arbitrary waypoints and dense rewards', () => {
  let board = setNode(defaultFloorDraft(5), 0, 'start');
  for (let id = 0; id < 50; id++) {
    board = setNode(board, id, 'WISH');
    board = toggleEdge(toggleEdge(board, id, id + 1), id, id + 10);
  }
  board = setNode(board, 49, 'BATTLE_BOSS');
  assert.deepEqual(readFloorDraft(board), board);
  assert.equal(board.edges.length, 85);
  const routes = planFloor({ ...board, energy: 20 }, data, undefined, 32);
  assert.equal(routes.paths[0].energy, 13);
  const via = routes.paths.find(path => path.goal === 'via')!;
  assert.equal(via.energy, 13);
  assert.ok(via.cells.includes(32));
  assert.equal(via.combat, 1);
});

const otherLayouts = existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).floorLayouts as Record<string, FloorTwoData['layouts']>;
const allFloors = guide && otherLayouts ? test : test.skip;

allFloors('all 44 maps match and have exact nearest exits or bosses, without crossing any earlier exit', () => {
  assert.ok(guide && otherLayouts);
  const layouts = [...guide.layouts, ...Object.values(otherLayouts).flat()];
  assert.equal(layouts.length, 44);
  for (const layout of layouts) {
    const floor = layout.floor ?? 2;
    const level: FloorTwoData = { ...guide, floor, layouts: floor === 2 ? guide.layouts : otherLayouts[floor] };
    const map = chooseLayout(defaultFloorDraft(), layout);
    assert.equal(map.width, layout.width ?? 5);
    assert.equal(map.height, layout.height ?? 4);
    assert.deepEqual(readFloorDraft(map, floor), map);
    assert.deepEqual(matchingLayouts(map, level).map(match => match.id), [layout.id]);
    // Independent distance relaxation on the source edges from each possible
    // position verifies arbitrary camera starts, not just published starts.
    const distances = Array<number>(map.width * map.height).fill(Infinity);
    for (const id of [...layout.exits, ...layout.bosses ?? []]) distances[id] = 0;
    for (let i = 0; i < layout.nodes.length; i++) {
      for (const [a, b] of layout.edges) {
        distances[a] = Math.min(distances[a], distances[b] + 1);
        distances[b] = Math.min(distances[b], distances[a] + 1);
      }
    }
    for (const id of layout.nodes) {
      const plan = planFloor(setNode(map, id, 'current'), level);
      if (!distances[id]) {
        assert.equal(plan.issue, 'arrived');
        continue;
      }
      if (!Number.isFinite(distances[id])) {
        assert.equal(plan.issue, 'unreachable');
        continue;
      }
      const direct = plan.paths[0];
      assert.equal(direct.energy, distances[id], `Floor ${floor}, layout ${layout.id}, cell ${id}`);
      assert.ok(map.exits.includes(direct.cells.at(-1)!));
      assert.ok(direct.cells.slice(0, -1).every(cell => !map.exits.includes(cell)));
      assert.equal(direct.combat, layout.bosses?.length ? 1 : 0);
    }
  }
});

allFloors('the nine-column Floor 5 candidate matches by coordinates and uses its own artifact offsets', () => {
  assert.ok(guide && otherLayouts);
  const layouts = otherLayouts['5'];
  const level: FloorTwoData = { ...guide, floor: 5, width: 10, height: 5, layouts };
  const preview = setNode(defaultFloorDraft(5), 36, 'start');
  const candidates = matchingLayouts(preview, level);
  assert.deepEqual(candidates.map(match => match.id), [8]);
  const map = chooseLayout(preview, candidates[0]);
  assert.equal(map.width, 9);
  assert.equal(map.start, 33);
  assert.equal(toggleEdge(map, 8, 9), map);
  const uses = { rogue_6_scrap_M_01: 1 };
  const moves = planFloor({ ...map, uses }, level).moves.filter(move => move.artifact);
  assert.ok(moves.length > 0);
  for (const { from, to } of moves) {
    assert.ok(from % 9 === to % 9 || Math.floor(from / 9) === Math.floor(to / 9));
    assert.ok([1, 2, 9, 18].includes(Math.abs(from - to)));
  }
});
