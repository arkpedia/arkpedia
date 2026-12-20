import assert from 'node:assert/strict';
import test from 'node:test';
import { backlogWithStageCosts, restoreTrackerBacklog, trackerBacklogData } from '@/lib/pulls/backlogPageData';
import { freeRewardsForAccount } from '@/lib/pulls/freeRewards';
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

test('only an exact forecast can share the tracker list, including past and current beginner programmes', () => {
  const reward = { id: 'new', group: 'Login', name: 'Welcome', forecast: true, rewards: [{ id: 'op', name: 'OP', count: 1, op: 1 }] };
  const current = { ...reward, beginner: { id: 'current', current: true, startTs: 200 } };
  const old = { ...reward, id: 'old', beginner: { id: 'old', current: false, startTs: 100, endTs: 199 } };
  const rewards = [current, { ...reward, id: 'timed', forecast: false }, old];
  const original: BacklogSources = {
    chapters: [], playable: [], resources: [], annihilation: [], originiteByStageType: {}, annihilationOrundum: 0,
    freeRewards: [current], beginnerRewards: [old],
  };
  const sent = trackerBacklogData(original, rewards);
  assert.equal(sent.sharedForecast, true);
  assert.equal(sent.freeRewards, undefined);
  assert.equal(sent.beginnerRewards, undefined);
  const restored = restoreTrackerBacklog(JSON.parse(JSON.stringify(sent)), rewards);
  assert.deepEqual(restored, original);
  for (const [registered, expected] of [[150, old], [250, current]] as const) {
    const account = { server: 'en', profile: { registeredAt: new Date(registered * 1000).toISOString() } };
    assert.deepEqual(freeRewardsForAccount([...restored.freeRewards!, ...restored.beginnerRewards!], account), [expected]);
  }
  for (const mismatch of [[current], [current, { ...old, rewards: [] }]]) {
    const legacy = trackerBacklogData(original, mismatch);
    assert.deepEqual(legacy, original);
    assert.deepEqual(restoreTrackerBacklog(legacy, mismatch), original);
  }
});
