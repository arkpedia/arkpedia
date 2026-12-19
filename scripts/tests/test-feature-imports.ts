import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathToTarget } from './browser-graph';

test('replay requests can wait for admission or cloud pacing without loading the sync queue', () => {
  for (const entry of ['lib/replays/cloud.ts', 'lib/replays/permit.ts']) {
    assert.equal(pathToTarget(entry, ['lib/replays/queue.ts'], { clientOnly: false, lazy: false }), null);
  }
});

test('reward cards can trigger a dialog without loading the provider that renders them', () => {
  for (const entry of ['components/events/RewardTile.tsx', 'components/events/RewardSummary.tsx', 'components/events/EventExtras.tsx']) {
    assert.equal(pathToTarget(entry, ['components/events/RewardDetails.tsx'], { clientOnly: false, lazy: false }), null);
  }
});
