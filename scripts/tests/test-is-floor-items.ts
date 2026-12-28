import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  carryCharges, chooseLayout, confirmCharges, defaultFloorDraft, flagObservedMove, floorSnapshot, moveFloor, planFloor,
  readFloorDraft, setCharges, toggleEdge, tradeoffText, undoFloor, type FloorDraft, type FloorTwoData,
} from '../../lib/is-planner/floorRoute';
import { routeStatus, type FieldGuide } from '../../lib/is-planner/guide';
import type { RunData } from '../../lib/is-planner/runTypes';

const file = 'data/is-planner/guide-7.json';
const guide = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as FieldGuide : undefined;
const data = guide?.floor2 as FloorTwoData;
const archive = data ? test : test.skip;
const id = (n: number) => 'rogue_6_scrap_M_' + String(n).padStart(2, '0');
function board(uses: FloorDraft['uses'], edits?: Partial<FloorDraft>): FloorDraft {
  return { ...defaultFloorDraft(), current: 0, resolved: [0], exits: [7], uses, energy: 8,
    nodes: { 10: 'BATTLE_NORMAL' }, edges: [[0, 5], [5, 10], [10, 11], [11, 12], [12, 7]], ...edits };
}

archive('two full Air Cushions survive reload and spend one use at a time', () => {
  const key = id(5);
  const draft = readFloorDraft(setCharges(board({}), key, 4));
  assert.equal(draft.uses[key], 4);
  const jump = planFloor(draft, data).moves.find(move => move.artifact === key);
  assert.ok(jump);
  const after = moveFloor(draft, data, jump);
  assert.equal(after.uses[key], 3);
  assert.equal(undoFloor(readFloorDraft(after)).uses[key], 4);
});

archive('compare the same goal, spend later only on explicit confirmation, and reconsider corrected roads', () => {
  const draft = board({ [id(1)]: 1 });
  const plan = planFloor(draft, data, undefined, 5, 'save');
  const { walk, save, spend } = plan.options;
  assert.equal(plan.paths, save);
  assert.equal(walk[0].energy, 5);
  assert.equal(save[0].energy, 5);
  assert.deepEqual(spend[0].cells, [0, 5, 7]);
  assert.equal(spend[0].energy, 2);
  assert.equal(spend[0].left, 6);
  assert.deepEqual(spend[0].remaining, { [id(1)]: 0 });
  assert.match(tradeoffText(spend[0], walk[0], data), /Discarded Wheel on move 2 · 0 left.*3 less starting Energy.*1 fewer known fight/);
  for (const paths of [walk, save, spend]) assert.ok(paths.find(p => p.goal === 'via')?.cells.includes(5));
  const [first, second] = spend[0].steps;
  assert.equal(moveFloor(draft, data, second), draft);
  const moved = moveFloor(draft, data, first);
  assert.equal(moved.uses[id(1)], 1);
  const jumped = moveFloor(moved, data, second);
  assert.ok(jumped.resolved.includes(5));
  assert.equal(jumped.uses[id(1)], 0);
  assert.equal(jumped.energy, 6);
  assert.deepEqual(undoFloor(undoFloor(readFloorDraft(jumped))), draft);
  const corrected = toggleEdge(toggleEdge(draft, 5, 6), 6, 7);
  assert.equal(planFloor(corrected, data).options.walk[0].energy, 3);
  assert.equal(planFloor({ ...draft, energy: 2 }, data).options.save[0].energy, 2);
});

archive('save protects reusable charges, spends expiring Heavy Spring first and never counts a random landing', () => {
  const map = board({ [id(4)]: 1, [id(8)]: 1, [id(7)]: 1 }, { exits: [10] });
  const { walk, save, spend } = planFloor(map, data).options;
  assert.equal(walk[0].energy, 2);
  for (const path of [save[0], spend[0]]) {
    assert.deepEqual(path.spent, { [id(4)]: 1 });
    assert.equal(path.remaining[id(8)], 1);
    assert.match(tradeoffText(path, walk[0], data), /expires this floor/);
  }
  const saved = setCharges(map, id(4), 0);
  assert.deepEqual(planFloor(saved, data).options.save[0].spent, {});
  assert.deepEqual(planFloor(saved, data).options.spend[0].spent, { [id(8)]: 1 });
  const random = setCharges(saved, id(8), 0);
  assert.deepEqual(planFloor(random, data).options.spend[0].spent, {});
  assert.deepEqual(planFloor(board({ [id(1)]: 1 }, { exits: [5] }), data).paths[0].spent, {});
});

archive('a later Energy gain cannot fund an earlier step and the search spends at most two real charges', () => {
  const draft = board({ [id(12)]: 1 }, { energy: 0, nodes: {}, edges: [[0, 1], [7, 8], [8, 9]], exits: [9] });
  const plan = planFloor(draft, data, undefined, undefined, 'walk');
  assert.equal(plan.issue, 'unreachable');
  const path = plan.options.spend[0];
  assert.equal(path.energy, 1);
  assert.equal(path.shortage, 1);
  assert.equal(path.steps[1].gain, 3);
  assert.equal(moveFloor(draft, data, path.steps[0]), draft);
  assert.match(tradeoffText(path, undefined, data), /No walking route/);
  const diagonal = board({ [id(3)]: 2 }, { edges: [], exits: [12], nodes: { 6: 'EMPTY' } });
  const pair = planFloor(diagonal, data).paths[0];
  assert.deepEqual(pair.spent, { [id(3)]: 2 });
  assert.deepEqual(pair.cells, [0, 6, 12]);
  assert.equal(planFloor(setCharges(diagonal, id(3), 1), data).issue, 'unreachable');
  const far = board({ [id(3)]: 3 }, { edges: [], exits: [18], nodes: { 6: 'EMPTY', 12: 'EMPTY' } });
  assert.equal(planFloor(far, data).issue, 'unreachable');
  // The wheel reaches both 1 and 3 from the preceding tile, but only the
  // prosthetic can be spent first without stranding us at 1.
  const split = board({ [id(1)]: 1, [id(2)]: 1 }, { edges: [], nodes: { 1: 'EMPTY' }, exits: [3] });
  assert.deepEqual(planFloor(split, data).paths[0].steps.map(s => s.artifact), [id(2), id(1)]);
});

archive('unknown movement suspends item advice until review, including on reload and undo', () => {
  const before = setCharges(board({ [id(8)]: 1 }), id(2), undefined);
  const after = flagObservedMove(before, { ...before, current: 11, history: [floorSnapshot(before)], resolved: [0, 11] });
  assert.equal(after.checkCharges, true);
  assert.deepEqual(after.uses, before.uses);
  const saved = readFloorDraft(after);
  assert.deepEqual(saved, after);
  assert.deepEqual(undoFloor(saved), before);
  assert.equal(planFloor(saved, data).moves.some(move => move.artifact), false);
  const confirmed = confirmCharges(saved);
  const jump = planFloor(confirmed, data).paths[0].steps[0];
  assert.equal(jump.artifact, id(8));
  assert.equal(moveFloor(saved, data, jump), saved);
  const walked = moveFloor(saved, data, planFloor(saved, data).moves[0]);
  assert.deepEqual(undoFloor(confirmCharges(walked)), saved);
  assert.equal(flagObservedMove(before, { ...before, current: 5 }).checkCharges, undefined);
  assert.deepEqual(readFloorDraft({ ...before, uses: { ...before.uses, [id(2)]: 1 } }).uses, before.uses);
});

archive('forward transitions carry only known positive reusable charges once, without reviving depleted charges', () => {
  const draft = setCharges(board({ [id(8)]: 1, [id(7)]: 1, [id(4)]: 1, [id(2)]: 0, [id(1)]: 3 }), id(3), undefined);
  const next = defaultFloorDraft(3);
  const carried = carryCharges(draft, next, data);
  assert.deepEqual(carried.uses, { [id(8)]: 1 });
  assert.equal(carried.carriedFrom, 2);
  assert.deepEqual(readFloorDraft(carried), carried);
  assert.equal(carryCharges(draft, carried, data), carried);
  const depleted = setCharges(carried, id(8), 0);
  assert.equal(carryCharges(draft, depleted, data), depleted);
  assert.equal(carryCharges({ ...draft, checkCharges: true }, next, data), next);
  assert.equal(carryCharges(undefined, next, data), next);
  assert.deepEqual(carryCharges(draft, defaultFloorDraft(4), data).uses, {});
  assert.deepEqual(carryCharges(draft, defaultFloorDraft(1), data).uses, {});
  assert.deepEqual(carryCharges(draft, setCharges(next, id(2), undefined), data).uses, {});
});

archive('ending comparisons include the required stop until completed or blocked, independently of manual waypoints', () => {
  const run = JSON.parse(readFileSync('data/is-planner/runs-7.json', 'utf8')) as RunData;
  const status = (n: number, owned: string[]) => routeStatus(run.endings[n - 1], [], owned);
  const draft = board({ [id(8)]: 1 }, { nodes: { 5: 'EXPEDITION', 11: 'BATTLE_SHOP' } });
  for (const n of [2, 3]) {
    const plan = planFloor(draft, data, status(n, []), 12);
    for (const options of Object.values(plan.options)) {
      assert.ok(options.find(p => p.goal === 'ending')?.cells.includes(n === 2 ? 11 : 5));
      assert.ok(options.find(p => p.goal === 'via')?.cells.includes(12));
    }
    for (const relic of n === 2 ? [1, 2, 3] : [3]) {
      const done = planFloor(draft, data, status(n, ['rogue_6_relic_final_' + relic]));
      assert.ok(Object.values(done.options).every(options => !options.some(p => p.goal === 'ending')));
    }
  }
});

archive('all 44 equipped layouts keep exact walking routes and every strategy replays one legal move at a time', () => {
  const layouts = [...data.layouts, ...Object.values(guide!.floorLayouts!).flat()];
  assert.equal(layouts.length, 44);
  for (const layout of layouts) {
    const map = chooseLayout(defaultFloorDraft(), layout);
    map.energy = 80;
    const walk = planFloor(map, data, undefined, layout.nodes[3]).paths[0];
    const uses = Object.fromEntries(data.artifacts.map(item => [item.id, item.uses]));
    const equipped = { ...map, uses };
    const plan = planFloor(equipped, data, undefined, layout.nodes[3]);
    assert.deepEqual(plan.options.walk[0].cells, walk.cells);
    assert.equal(plan.options.spend[0].energy, 0);
    for (const paths of Object.values(plan.options)) {
      for (const path of paths) {
        let board = equipped;
        for (const step of path.steps) {
          board = moveFloor(board, data, step);
          assert.equal(board.current, step.to);
        }
        assert.ok(board.exits.includes(board.current!));
        assert.equal(board.energy, path.left);
        assert.deepEqual(board.uses, path.remaining);
        assert.equal(path.spent[id(7)], undefined);
        assert.ok(path.steps.filter(step => step.artifact).length <= 2);
      }
    }
  }
});
