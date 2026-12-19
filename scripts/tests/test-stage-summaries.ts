import assert from 'node:assert/strict';
import { test } from 'node:test';
import indexData from '../../public/stages-index.json';
import { getStageSummaries, getStageSiblings } from '../../lib/stages/stages';
import { createStageIndexReader } from '../../lib/stages/stageIndex';
import { compareStageSummaries } from '../../lib/stages/stageSort';
import type { StageSummary } from '../../lib/stages/stageTypes';

test('cached stage ordering preserves the full index and independent caller arrays', () => {
  const expected = (indexData as StageSummary[]).slice().sort(compareStageSummaries);
  const first = getStageSummaries();
  assert.deepEqual(first, expected);
  first.reverse();
  first.pop();
  assert.deepEqual(getStageSummaries(), expected);
  const stage = expected.find((entry) => entry.contentId);
  assert.ok(stage);
  assert.deepEqual(getStageSiblings(stage.slug), expected.filter((entry) => entry.contentId === stage.contentId));
  assert.deepEqual(getStageSiblings('not-a-real-stage'), []);
  const ungrouped = expected.find(entry => !entry.contentId);
  if (ungrouped) {
    const group = getStageSiblings(ungrouped.slug);
    group.reverse();
    assert.deepEqual(getStageSiblings(ungrouped.slug), expected.filter(entry => entry.stageType === ungrouped.stageType));
  }
});

test('a cold Worker reads its own stage index, retries failures and shares completed data only', async () => {
  const sample = (indexData as StageSummary[]).slice(0, 15).reverse();
  const pending = Promise.withResolvers<void>();
  let requests = 0;
  const reader = createStageIndexReader({
    root: 'missing-worker-filesystem',
    assets: { async fetch(request) {
      assert.equal(request.url, 'https://assets.local/stages-index.json');
      ++requests;
      if (requests === 1) return new Response('', { status: 503 });
      if (requests === 2) return Response.json({});
      if (requests === 3) await pending.promise;
      return Response.json(sample);
    } },
  });
  await assert.rejects(reader.readStageIndex(), /HTTP 503/);
  await assert.rejects(reader.readStageIndex(), /Invalid stage index/);
  const slow = reader.readStageIndex();
  const other = reader.readSortedStageIndex();
  pending.resolve();
  const [rows, sorted] = await Promise.all([slow, other]);
  assert.equal(requests, 4, 'neither request borrowed the other request’s pending I/O');
  assert.deepEqual(rows, sample);
  assert.deepEqual(sorted, sample.slice().sort(compareStageSummaries));
  sorted.pop();
  assert.deepEqual(await reader.readSortedStageIndex(), sample.slice().sort(compareStageSummaries));
  assert.equal(await reader.readStageIndex(), rows);
  assert.equal(requests, 4);
});
