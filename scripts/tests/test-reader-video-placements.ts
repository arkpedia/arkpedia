import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleEventVideos } from '../../components/events/EventVideos';
import { placedCommunityVideos, placedEventVideos, placedStageVideos } from '../../lib/dashboard/readerVideoPlacements';
import { withOperatorGuides } from '../../lib/dashboard/operatorGuideStore';
import type { VideoValue } from '../../lib/dashboard/videoPlacements';
import type { EventVideo } from '../../lib/events/eventVideos';
import { discoveryVideoTopic } from '../../lib/music/youtubeDiscovery';
import { EMPTY_VIDEO_CONTEXT, rankDiscoveryVideos } from '../../lib/music/youtubeRelevance';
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
      results: sql.includes('operator_guide_edits') || sql.includes('video_placement_order') ? [] : targets[target] ?? [],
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

test('saved Admin video order controls public ordering across Community, Operator guides, CCB, HCM and Event PVs', async () => {
  const key = Symbol.for('__cloudflare-context__');
  const runtime = globalThis as unknown as Record<symbol, unknown>;
  const previous = runtime[key];

  const orders: Record<string, string[]> = {
    community: ['olderVid002', 'newerVid001'],
    'operator:char_1': ['opGuide0002', 'opGuide0001'],
    'ccb:5:stage_ink': ['clearVid002', 'kyoENguide1'],
    'hcm:1:stage_hcm': ['hcmClear002', 'hcmGuide001'],
    'event:[Side Story] OrderTest': ['eventPV0002', 'eventPV0001'],
  };
  const edits: Record<string, Array<{ value_json: string; revision: number; removed: number }>> = {};

  runtime[key] = { env: { ARKPEDIA_DASHBOARD_ORIGIN: 'https://admin.example.invalid', ARKPEDIA_ACCOUNTS_DB: {
    prepare: (sql: string) => ({ bind: (target: string) => ({ all: async () => ({
      results: sql.includes('operator_guide_edits')
        ? []
        : sql.includes('video_placement_order')
          ? (orders[target] ? [{ order_json: JSON.stringify(orders[target]), revision: 1 }] : [])
          : (edits[target] ?? []),
    }) }) }),
  } } };

  try {
    // 1. Community gallery: Admin order overrides publishedAt / rankDiscoveryVideos default sort,
    // and a newly imported video appears cleanly after the explicitly ordered sequence.
    const newer = { videoId: 'newerVid001', title: 'Newer Upload', url: '', thumbnail: '', channelLabel: 'Creator A',
      publishedAt: '2026-12-09T12:00:00Z', isLivestream: false, liveStatus: 'none' as const };
    const older = { videoId: 'olderVid002', title: 'Older Upload', url: '', thumbnail: '', channelLabel: 'Creator B',
      publishedAt: '2026-12-01T12:00:00Z', isLivestream: false, liveStatus: 'none' as const };
    const fresh = { videoId: 'freshVid003', title: 'Brand New Import', url: '', thumbnail: '', channelLabel: 'Creator C',
      publishedAt: '2026-12-10T12:00:00Z', isLivestream: false, liveStatus: 'none' as const };
    const communityPlaced = await placedCommunityVideos([newer, older, fresh]);
    const communityRanked = rankDiscoveryVideos(communityPlaced, EMPTY_VIDEO_CONTEXT, Date.parse('2026-12-10T13:00:00Z'));
    assert.deepEqual(communityRanked.map(v => v.videoId), ['olderVid002', 'newerVid001', 'freshVid003']);

    // 2. Operator guides: pure reorder (no video_placement_edits rows) still applies!
    const operator = {
      internalName: 'char_1',
      guides: [{ videoId: 'opGuide0001', label: 'First' }, { videoId: 'opGuide0002', label: 'Second' }],
    } as Operator;
    const op = await withOperatorGuides({ operator });
    assert.deepEqual(op.operator.guides?.map(g => g.videoId), ['opGuide0002', 'opGuide0001']);

    // 3. CCB maps: Admin order overrides selectStageRecommendations' preferred-creator/English-first sort.
    const kyo = { kind: 'guides' as const, guidanceLanguage: 'en', channelId: 'UCWwuijyo4x78iXup5hOvkbw',
      score: 10, relevanceLabel: 'Ink-Stained Archive', video: { ...newer, videoId: 'kyoENguide1', title: 'Kyo Guide' } };
    const clear = { kind: 'clears' as const, score: 5, relevanceLabel: 'Ink-Stained Archive',
      video: { ...older, videoId: 'clearVid002', title: 'High Risk Clear' } };
    const ccb = await placedStageVideos([kyo, clear], 'stage_ink', { mode: 'ccb', seasonNumber: 5, mapName: 'Ink-Stained Archive' });
    assert.deepEqual(ccb.map(row => row.video.videoId), ['clearVid002', 'kyoENguide1']);

    // 4. HCM stages: same guarantee for matrix mode.
    const hcmGuide = { kind: 'guides' as const, guidanceLanguage: 'en', score: 10, relevanceLabel: 'HCM · 7-18',
      video: { ...newer, videoId: 'hcmGuide001', title: 'HCM Guide' } };
    const hcmClear = { kind: 'clears' as const, score: 5, relevanceLabel: 'HCM · 7-18',
      video: { ...older, videoId: 'hcmClear002', title: 'HCM Clear' } };
    const hcm = await placedStageVideos([hcmGuide, hcmClear], 'stage_hcm', { mode: 'matrix', seasonNumber: 1, mapName: 'Death of a Patriot', stageCode: '7-18' });
    assert.deepEqual(hcm.map(row => row.video.videoId), ['hcmClear002', 'hcmGuide001']);

    // 5. Event PVs: visibleEventVideos preserves the saved Admin order.
    const pv1: EventVideo = { videoId: 'eventPV0001', kind: 'trailer', title: 'PV 1', published: '2026-12-01', region: 'EN' };
    const pv2: EventVideo = { videoId: 'eventPV0002', kind: 'special', title: 'PV 2', published: '2026-12-02', region: 'EN' };
    const event = await placedEventVideos([pv1, pv2], '[Side Story] OrderTest');
    assert.deepEqual(visibleEventVideos(event).map(v => v.videoId), ['eventPV0002', 'eventPV0001']);
  } finally {
    if (previous === undefined) delete runtime[key];
    else runtime[key] = previous;
  }
});
