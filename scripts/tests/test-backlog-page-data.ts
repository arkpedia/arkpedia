import assert from 'node:assert/strict';
import test from 'node:test';
import { backlogWithStageCosts } from '@/lib/pulls/backlogPageData';
import { rerunOriginalStages, type BacklogSources } from '@/lib/pulls/pulls';
import { remainingSanity } from '@/lib/pulls/rewardOverview';

test('sanity costs include the permanent backlog, manual unclaims and original stages for upcoming reruns', () => {
  const backlog: BacklogSources = {
    originiteByStageType: {}, annihilationOrundum: 0,
    chapters: [{ id: 'story', name: 'Chapter', label: 'Chapter', op: 2, stages: ['stage1', 'stage2'] }],
    playable: [{ id: 'event', name: 'Event', op: 1, stages: ['ex'] }],
    resources: [{ id: 'daily:ls', name: 'Supplies', amount: 1 }],
    annihilation: [{ id: 'annihilation:city', name: 'City', amount: 1 }],
    stageSanity: { stage1: 5, stage2: 6, ex: 7, ls: 10, city: 20, act42side_1: 9, other: 4 },
  };
  const event = { cnAct: 'act42sre' };
  const tracker = backlogWithStageCosts(backlog);
  const planner = backlogWithStageCosts(backlog, [event]);
  assert.deepEqual(tracker.stageSanity, { stage1: 5, stage2: 6, ex: 7, ls: 10, city: 20 });
  assert.deepEqual(rerunOriginalStages(event, planner.stageSanity), ['act42side_1']);
  for (const cleared of [null, new Set(['stage1']), new Set(['stage1', 'stage2'])]) {
    const cost = (data: BacklogSources) => remainingSanity(data, new Set(), new Set(), false, cleared);
    assert.equal(cost(tracker), cost(backlog));
    assert.equal(cost(planner), cost(backlog));
  }
  assert.equal(backlog.stageSanity!.other, 4);
  const legacy = { ...backlog, stageSanity: undefined };
  assert.equal(backlogWithStageCosts(legacy), legacy);
});
