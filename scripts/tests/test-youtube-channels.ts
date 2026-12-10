import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import {
  isValidYouTubeChannelId,
  mergeYouTubeChannels,
  parseChannelInput,
  type YouTubeChannelEdit,
} from '../../lib/dashboard/youtubeChannels';
import {
  deleteYouTubeChannelEdit,
  listYouTubeChannelEdits,
  saveYouTubeChannelEdit,
} from '../../lib/dashboard/youtubeChannelsStore';

const CH_1 = 'UC1111111111111111111111';
const CH_2 = 'UC2222222222222222222222';
const CH_3 = 'UC3333333333333333333333';

test('parseChannelInput handles UC IDs, channel URLs, handles, and rejects invalid input', () => {
  assert.deepEqual(parseChannelInput(CH_1), { kind: 'id', channelId: CH_1 });
  assert.deepEqual(parseChannelInput(`https://www.youtube.com/channel/${CH_1}/videos`), { kind: 'id', channelId: CH_1 });
  assert.deepEqual(parseChannelInput(`youtube.com/channel/${CH_1}`), { kind: 'id', channelId: CH_1 });
  assert.deepEqual(parseChannelInput('@KyoStinV'), { kind: 'handle', handle: '@KyoStinV' });
  assert.deepEqual(parseChannelInput('https://www.youtube.com/@KyoStinV/streams'), { kind: 'handle', handle: '@KyoStinV' });
  assert.deepEqual(parseChannelInput('https://m.youtube.com/@Eckogen_AK'), { kind: 'handle', handle: '@Eckogen_AK' });

  for (const bad of [
    '',
    'UCshort',
    'XX1111111111111111111111',
    '@a',
    'https://evil.example/channel/' + CH_1,
    'https://www.youtube.com/watch?v=abcdefghijk',
    'javascript:alert(1)',
  ]) {
    assert.equal(parseChannelInput(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }
  assert.equal(isValidYouTubeChannelId(CH_1), true);
  assert.equal(isValidYouTubeChannelId('UCshort'), false);
});

test('mergeYouTubeChannels handles base, add, rename, pause, remove, restore, and revert', () => {
  const base = [
    { id: CH_1, label: 'KyoStinV' },
    { id: CH_2, label: 'Eckogen' },
  ];
  const edits: YouTubeChannelEdit[] = [
    { channelId: CH_3, label: 'New Creator', enabled: true, removed: false, revision: 1, editor: 'admin', updatedAt: '2026-12-10T01:00:00Z' },
    { channelId: CH_1, label: 'KyoStinV (Renamed)', enabled: false, removed: false, revision: 2, editor: 'admin', updatedAt: '2026-12-10T02:00:00Z' },
    { channelId: CH_2, label: 'Eckogen', enabled: true, removed: true, revision: 1, editor: 'admin', updatedAt: '2026-12-10T03:00:00Z' },
  ];

  const merged = mergeYouTubeChannels(base, edits);
  assert.equal(merged.length, 3);
  assert.deepEqual(merged[0], {
    channelId: CH_3,
    label: 'New Creator',
    source: 'admin',
    enabled: true,
    removed: false,
    customized: true,
    revision: 1,
    editor: 'admin',
    updatedAt: '2026-12-10T01:00:00Z',
  });
  assert.deepEqual(merged[1], {
    channelId: CH_1,
    label: 'KyoStinV (Renamed)',
    source: 'imported',
    enabled: false,
    removed: false,
    customized: true,
    revision: 2,
    editor: 'admin',
    updatedAt: '2026-12-10T02:00:00Z',
    defaultLabel: 'KyoStinV',
  });
  assert.deepEqual(merged[2], {
    channelId: CH_2,
    label: 'Eckogen',
    source: 'imported',
    enabled: true,
    removed: true,
    customized: true,
    revision: 1,
    editor: 'admin',
    updatedAt: '2026-12-10T03:00:00Z',
    defaultLabel: 'Eckogen',
  });

  // After reverting CH_1 (deleting its edit), it returns to unmodified imported default.
  const afterRevert = mergeYouTubeChannels(base, edits.filter(e => e.channelId !== CH_1));
  const ch1 = afterRevert.find(c => c.channelId === CH_1)!;
  assert.equal(ch1.label, 'KyoStinV');
  assert.equal(ch1.enabled, true);
  assert.equal(ch1.customized, false);
  assert.equal(ch1.revision, 0);
});

test('youtubeChannelsStore supports graceful missing-table fallback and optimistic D1 CRUD', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = {
    prepare: (sql: string) => ({
      bind: (...args: (number | string)[]) => ({
        run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
        all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      }),
      all: async () => ({ results: sqlite.prepare(sql).all() }),
    }),
  } as unknown as D1Database;

  try {
    // Missing table returns [] cleanly so production never errors before migration 0047 is applied.
    assert.deepEqual(await listYouTubeChannelEdits(db), []);

    sqlite.exec(readFileSync('migrations/accounts/0047_youtube_channels.sql', 'utf8'));

    const created = await saveYouTubeChannelEdit(db, {
      channelId: CH_3,
      label: 'Creator Three',
      enabled: true,
      removed: false,
      expectedRevision: 0,
    }, 'editor-a');
    assert.ok(created);
    assert.equal(created.revision, 1);

    // Duplicate insert at revision 0 is rejected.
    assert.equal(await saveYouTubeChannelEdit(db, {
      channelId: CH_3,
      label: 'Conflict',
      enabled: true,
      removed: false,
      expectedRevision: 0,
    }, 'editor-b'), null);

    // Pause at revision 1 -> revision 2.
    const paused = await saveYouTubeChannelEdit(db, {
      channelId: CH_3,
      label: 'Creator Three',
      enabled: false,
      removed: false,
      expectedRevision: 1,
    }, 'editor-a');
    assert.ok(paused);
    assert.equal(paused.enabled, false);
    assert.equal(paused.revision, 2);

    // Stale delete at revision 1 fails; revision 2 succeeds.
    assert.equal(await deleteYouTubeChannelEdit(db, CH_3, 1), false);
    assert.equal(await deleteYouTubeChannelEdit(db, CH_3, 2), true);
    assert.deepEqual(await listYouTubeChannelEdits(db), []);
  } finally {
    sqlite.close();
  }
});
