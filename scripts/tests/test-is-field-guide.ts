import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { readFloorMaps, nodePriorities, routeEncounter, routePriority, routeStatus, searchEncounters, withGuide, type FieldGuide } from '../../lib/is-planner/guide';
import { plannerLink, readPlannerLink } from '../../lib/is-planner/session';
import type { Ending, RunData } from '../../lib/is-planner/runTypes';

const model: Ending = {
  id: 'target', name: 'Target', source: '', steps: ['Get one', 'Bonus', 'Finish'],
  stepKeys: ['one', 'bonus', 'finish'],
  stepItems: [[{ id: 'a', how: '' }, { id: 'b', how: '' }], [{ id: 'c', how: '', kind: 'optional' }], [{ id: 'd', how: '', kind: 'avoid' }]],
};
test('either artifact advances the route, optional goals never block it and a conflict takes precedence over a checked step', () => {
  for (const items of [['a'], ['b'], ['a', 'b']]) {
    assert.equal(routeStatus(model, [], items).next?.key, 'finish');
    assert.equal(routeStatus(model, ['finish'], items).next, undefined);
    assert.equal(routeStatus(model, ['finish'], [...items, 'd']).conflict?.id, 'd');
    assert.equal(routeStatus(model, ['finish'], [...items, 'd']).completed, 1);
  }
  assert.equal(routeStatus(model, [], []).next?.key, 'one');
  assert.equal(routeStatus(model, ['one'], []).next?.key, 'finish');
});

const file = 'data/is-planner/guide-7.json';
test('IS7 nodes and next steps resolve the right event when multiple events share a node', { skip: !existsSync(file) }, () => {
  const guide = JSON.parse(readFileSync(file, 'utf8')) as FieldGuide;
  const route = (endingId: string) => nodePriorities(guide, endingId).find(row => row.node.id === 'STORY');
  assert.equal(route('ro6_ending_3')?.scene?.name.en, 'Ritual of Harmony');
  assert.equal(route('ro6_ending_2')?.scene?.name.en, 'Peeking in the Box');
  assert.equal(routeEncounter(guide.encounters, 'ro6_ending_2', 2)?.name.en, 'Peeking in the Box');
  const tree = guide.encounters.find(row => row.name.en === 'Uncharted Tree')!;
  assert.equal(routePriority(tree, 'ro6_ending_1'), -1);
  assert.equal(routePriority(tree, 'ro6_ending_3'), 3);
  for (const word of ['未踏の樹', '발길이 닿지 않은 나무', 'tree’s origin']) {
    assert.ok(searchEncounters(guide.encounters, word).includes(tree));
  }
  const run: RunData = { season: 7, artifacts: [], squads: [], mechanics: [], endings: [model] };
  assert.equal(withGuide(run, null), run);
  const query = plannerLink({ season: 7, floor: '1', surface: 'guide', section: 'encounters', encounter: tree.id });
  const read = (extra = {}) => readPlannerLink({ ...query, ...extra }, { floors: ['1'] }, withGuide(run, guide));
  assert.equal(read().encounter, tree.id);
  assert.equal(read({ encounter: 'removed' }).encounter, undefined);
  assert.equal(read({ ending: 'target' }).section, undefined);
  assert.equal(read({ ending: 'target' }).ending, 'target');
  assert.equal(readPlannerLink({ ...query }, { floors: ['1'] }, run).section, undefined);
});

test('a Floor 2 route link opens the isolated example only on a compatible season', { skip: !existsSync(file) }, () => {
  const guide = JSON.parse(readFileSync(file, 'utf8')) as FieldGuide;
  if (!guide.floor2) return;
  const run = { guide, endings: [] };
  const book = { floors: ['1', '2', '3'] };
  const query = plannerLink({ season: 7, floor: '2', surface: 'route', stage: 'stale', example: true });
  assert.deepEqual(query, { season: '7', floor: '2', view: 'route', example: '1' });
  assert.equal(readPlannerLink({ ...query }, book, run).example, '1');
  const third = readPlannerLink({ ...query, floor: '3' }, book, run);
  assert.equal(third.view, guide.floorLayouts?.[3] ? 'route' : undefined);
  assert.equal(third.example, undefined);
  const sixth = readPlannerLink({ ...query, floor: '6' }, { floors: ['Bestia Aristócrata'] }, run);
  assert.equal(sixth.view, guide.floorLayouts?.[6] ? 'route' : undefined);
  assert.equal(readPlannerLink({ ...query, floor: 'Hunt' }, { floors: ['Hunt'] }, run).view, undefined);
  assert.equal(readPlannerLink({ ...query }, book, { endings: [] }).view, undefined);
  assert.equal(readPlannerLink({ ...query, example: 'false' }, book, run).example, undefined);
  assert.equal(readPlannerLink({ ...query, view: 'guide' }, book, run).example, undefined);
});

test('legacy Floor 2 sessions upgrade once and unrelated floor entries remain isolated', () => {
  const legacy = { layout: 1, start: 0, energy: 3, current: 0 };
  const saved = readFloorMaps({ 1: { ...legacy, floor: 1, energy: 7 }, 3: legacy, 9: {} }, legacy);
  assert.deepEqual(Object.keys(saved), ['1', '2']);
  assert.equal(saved[2]?.energy, 3);
  assert.equal(saved[1]?.energy, 7);
  assert.deepEqual(readFloorMaps(saved, { energy: 40 }), saved);
});
