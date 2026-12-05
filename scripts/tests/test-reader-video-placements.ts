import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleEventVideos } from '../../components/events/EventVideos';
import { placedCommunityVideos, placedEventVideos, placedStageVideos } from '../../lib/dashboard/readerVideoPlacements';
import { withOperatorGuides } from '../../lib/dashboard/operatorGuideStore';
import type { VideoValue } from '../../lib/dashboard/videoPlacements';
import type { EventVideo } from '../../lib/events/eventVideos';
import { discoveryVideoTopic } from '../../lib/music/youtubeDiscovery';
import type { Operator } from '../../lib/operators/operatorTypes';

test('each public placement uses its own target, preserves source video metadata and carries chapter links', async () => {
  const key = Symbol.for('__cloudflare-context__');
  const runtime = globalThis as unknown as Record<symbol, unknown>;
  const previous = runtime[key];
  const add: VideoValue = { videoId: 'manualCLIP0', title: 'A new placement', creator: 'Creator', kind: 'guides', startSeconds: 3723 };
  const removed: VideoValue = { ...add, videoId: 'removedCLIP' };
  const rows = (kind: string) => [add, removed].map((value, index) => ({
    value_json: JSON.stringify({ ...value, kind }), revision: 1, removed: index,
  }));
  const targets: Record<string, ReturnType<typeof rows>> = {
    community: rows('media'), 'operator:char_1': rows('guides'), 'ccb:2:stage': rows('guides'),
    'event:[Side Story] Test': rows('special'),
  };
  runtime[key] = { env: { ARKPEDIA_DASHBOARD_ORIGIN: 'https://admin.example.invalid', ARKPEDIA_ACCOUNTS_DB: {
    prepare: (sql: string) => ({ bind: (target: string) => ({ all: async () => ({
      results: sql.includes('operator_guide_edits') ? [] : targets[target] ?? [],
    }) }) }),
  } } };
  try {
    const video = { videoId: removed.videoId, title: 'An import', url: '', thumbnail: '', channelLabel: 'Original',
      publishedAt: '', isLivestream: false, liveStatus: 'none' as const };
    const [community] = await placedCommunityVideos([video]);
    assert.equal(community.videoId, add.videoId);
    assert.equal(discoveryVideoTopic(community), 'media');
    assert.equal(community.url, 'https://www.youtube.com/watch?v=manualCLIP0&t=3723s');
    const operator = { internalName: 'char_1', guides: [{ videoId: removed.videoId }] } as Operator;
    const op = await withOperatorGuides({ operator });
    assert.deepEqual(op.operator.guides, [{ videoId: add.videoId, label: add.title, creator: add.creator,
      startSeconds: 3723, editorialCaption: { label: add.title, creator: add.creator } }]);

    const kyo = { kind: 'guides' as const, guidanceLanguage: 'en', channelId: 'UCWwuijyo4x78iXup5hOvkbw',
      score: 10, relevanceLabel: 'Stage', video: { ...video, videoId: 'kyoENguide1', title: 'Guide' } };
    const query = { mode: 'ccb' as const, seasonNumber: 2, mapName: 'Stage' };
    const ccb = await placedStageVideos([kyo], 'stage', query);
    assert.deepEqual(ccb.map(row => row.video.videoId), [kyo.video.videoId, add.videoId]);
    assert.equal(ccb[1].video.startSeconds, 3723);
    assert.deepEqual(await placedStageVideos([kyo], 'stage', { ...query, mode: 'matrix' }), [kyo]);

    const cn: EventVideo = { videoId: 'BV1234567890', kind: 'trailer', title: 'Original CN PV', published: '',
      region: 'CN', platform: 'bilibili', bvid: 'BV1234567890', voice: 'jp' };
    const event = await placedEventVideos([cn], '[Side Story] Test');
    assert.deepEqual(visibleEventVideos(event).map(v => v.videoId), [add.videoId, cn.videoId]);
    assert.deepEqual(event[1], cn);
    assert.equal(event[0].kind, 'special');
    assert.equal(event[0].creator, 'Creator');
    assert.equal(event[0].url, community.url);
  } finally {
    if (previous === undefined) delete runtime[key];
    else runtime[key] = previous;
  }
});
