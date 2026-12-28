import assert from 'node:assert/strict';
import test from 'node:test';
import { applyObservation, cameraReference, stableBoard, stableObservation } from '../../lib/is-planner/liveFloor';
import { planFloor, setNode, undoFloor, type FloorTwoData } from '../../lib/is-planner/floorRoute';
import type { FloorObservation } from '../../lib/is-planner/mapCapture';

const data: FloorTwoData = { width: 5, height: 4, artifacts: [], source: { credit: '', url: '', license: '', notice: '' },
  layouts: [{ id: 1, start: 0, nodes: [0, 1, 2, 5, 6], exits: [2], edges: [[0, 1], [1, 2], [0, 5], [5, 6], [6, 1]] }] };
const initial: FloorObservation = { layout: data.layouts[0], current: 0, energy: 3, nodes: { 1: 'BATTLE_NORMAL', 5: 'REST' } };

test('each visible field needs two matching readings from the same map and position', () => {
  assert.equal(stableObservation(undefined, initial), undefined);
  assert.equal(stableObservation(initial, undefined), undefined);
  assert.equal(stableObservation(initial, { ...initial, current: 1 }), undefined);
  assert.equal(stableObservation(initial, { ...initial, layout: { ...initial.layout, id: 2 } }), undefined);
  const noisy = stableObservation(initial, { ...initial, energy: 8, nodes: { 1: 'WISH', 5: 'REST' } })!;
  assert.deepEqual(noisy.nodes, { 5: 'REST' });
  assert.equal(noisy.energy, undefined);
  assert.deepEqual(stableObservation(initial, initial), initial);
});

test('stable frames replan from observed positions and absolute Energy without spending resources twice', () => {
  const draft = { ...applyObservation(initial), uses: { rogue_6_scrap_M_01: 1 } };
  assert.equal(planFloor(draft, data).paths[0].energy, 2);
  const move = { ...initial, current: 1, energy: 2 };
  const updated = applyObservation(move, draft);
  assert.equal(updated.energy, 2);
  assert.equal(updated.uses.rogue_6_scrap_M_01, 1);
  assert.equal(planFloor(updated, data).paths[0].energy, 1);
  assert.equal(applyObservation(move, updated), updated);
  assert.deepEqual(undoFloor(updated), draft);
  const unseen = applyObservation({ ...move, energy: undefined, current: 6 }, updated);
  assert.equal(unseen.energy, 2);
  assert.ok(unseen.resolved.includes(1));
  assert.equal(applyObservation({ ...move, energy: 0 }, unseen).energy, 0);
});

test('unseen tiles may fill in but a correction, explicit clear or different layout cannot be overwritten', () => {
  const draft = setNode(setNode(applyObservation(initial), 1, 'STORY'), 5, 'unknown');
  const sample = { ...initial, nodes: { ...initial.nodes, 2: 'EMPTY', 6: 'INCIDENT', 7: 'EXPEDITION' } };
  const next = applyObservation(sample, draft, new Set([5]));
  assert.deepEqual(next.nodes, { 1: 'STORY', 6: 'INCIDENT' });
  assert.deepEqual(next.exits, [2]);
  assert.equal(applyObservation({ ...sample, layout: { ...sample.layout, id: 2 } }, next), next);
  assert.equal(applyObservation({ ...sample, current: 12 }, next), next);
});

test('camera continuity carries confirmed visual landmarks and the latest grid, never inventing movement on calibration', () => {
  const zoom = { ...initial, grid: { x: .5, y: .7, pitch: .25 }, nodes: { 6: 'WISH' }, current: 1 };
  const stable = stableObservation(zoom, zoom)!;
  const camera = cameraReference(stable, initial);
  assert.deepEqual(camera.grid, zoom.grid);
  assert.deepEqual(camera.nodes, { ...initial.nodes, 6: 'WISH' });
  const departed = cameraReference({ ...zoom, current: 6, nodes: {} }, camera);
  assert.deepEqual(departed.nodes, { 5: 'REST', 6: 'WISH' });
  assert.deepEqual(cameraReference(zoom, { ...initial, layout: { ...initial.layout, id: 8 } }), zoom);
  const draft = applyObservation(zoom);
  assert.deepEqual(draft.history, []);
  assert.equal('grid' in draft, false);
  const corrected = applyObservation({ ...initial, current: 5 }, draft, undefined, true);
  assert.deepEqual(corrected.history, []);
  assert.deepEqual(corrected.resolved, draft.resolved);
  assert.equal(corrected.current, 5);
});

test('identical template IDs across floors cannot share landmarks, progress or Energy', () => {
  const third = { ...initial, layout: { ...initial.layout, floor: 3 }, nodes: {}, energy: 7 };
  const draft = applyObservation(initial);
  assert.equal(stableObservation(initial, third), undefined);
  assert.equal(cameraReference(third, initial), third);
  assert.equal(applyObservation(third, draft), draft);
  const next = applyObservation(third);
  assert.equal(next.floor, 3);
  assert.equal(next.energy, 7);
  assert.deepEqual(next.nodes, {});
  assert.deepEqual(next.history, []);
});

test('progress requires consecutive board evidence at the next start, even if HUD detection repeats', () => {
  const found = { ...initial, layout: { ...initial.layout, floor: 3 } };
  const observation = { found, hud: 3 };
  const cropped = { found, hud: undefined };
  assert.equal(stableBoard(2, true, observation), undefined);
  assert.equal(stableBoard(2, true, observation, { hud: 3 }, observation), undefined);
  assert.equal(stableBoard(2, true, observation, cropped), undefined);
  assert.equal(stableBoard(2, true, cropped, cropped), undefined);
  assert.equal(stableBoard(1, true, observation, observation), undefined);
  assert.equal(stableBoard(4, true, observation, observation), undefined);
  assert.deepEqual(stableBoard(2, true, observation, observation), found);
  assert.deepEqual(stableBoard(2, true, cropped, cropped, cropped), found);
  assert.deepEqual(stableBoard(4, false, observation, observation), found);
});
