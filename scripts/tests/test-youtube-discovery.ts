import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoveryVideoTopic, featuredChannelVideos, videoDate, videoTopic, FEATURED_VIDEO_WINDOW_MS } from '../../lib/music/youtubeDiscovery';
import type { YouTubeVideo } from '../../lib/music/youtube';

const now = Date.parse('2026-11-06T12:00:00Z');
const video = (id: string, channel: string, ageHours: number, extra: Partial<YouTubeVideo> = {}): YouTubeVideo => ({
  videoId: id, channelLabel: channel, title: 'Arknights video', publishedAt: new Date(now - ageHours * 3600000).toISOString(),
  thumbnail: '', url: `https://www.youtube.com/watch?v=${id}`, isLivestream: false, liveStatus: 'none', ...extra,
});

test('video dates use the same UTC day during hydration and retain the reader’s locale', () => {
  const published = '2026-09-27T01:14:00+07:00';
  assert.equal(videoDate(published, 'en-GB'), '26 Sept 2026');
  assert.equal(videoDate(published, 'ja'), '2026年9月26日');
  assert.equal(videoDate(published, 'en-US'), 'Sep 26, 2026');
  assert.equal(videoDate('', 'en-GB'), '');
});

test('WebKit’s short September matches the server on English pages', t => {
  t.mock.getter(Intl.DateTimeFormat.prototype, 'format', () => () => '26 Sep 2026');
  assert.equal(videoDate('2026-09-26T18:14:00Z', 'en-GB'), '26 Sept 2026');
});

test('homepage rotates the newest recent upload per channel, sorted by time and deduplicated', () => {
  const selected = featuredChannelVideos([
    video('a-old', 'A', 5), video('b', 'B', 2), video('a-new', 'A', 1), video('old', 'Old', 49),
    video('boundary', 'C', 48), video('b', 'B', 2),
    video('future', 'Future', -1), video('invalid', 'Invalid', 0, { publishedAt: 'invalid' }),
    video('live', 'Live', 1, { isLivestream: true }), video('upcoming', 'Upcoming', 1, { liveStatus: 'upcoming' }),
    video('other', 'Other', 1, { title: 'A different game' }), video('banned', 'Banned', 1, { title: 'Arknights Endfield' }),
  ], now);
  assert.deepEqual(selected.map(v => v.videoId), ['a-new', 'b', 'boundary']);
  assert.equal(FEATURED_VIDEO_WINDOW_MS, 48 * 3600000);
});

test('a quiet two days falls back to the three newest available channels instead of an empty panel', () => {
  assert.deepEqual(featuredChannelVideos([video('a', 'A', 72), video('b', 'B', 73), video('a-older', 'A', 74),
    video('c', 'C', 75), video('ancient', 'D', 8000)], now).map(v => v.videoId), ['a', 'b', 'c']);
  assert.deepEqual(featuredChannelVideos([], now), []);
});

test('titles classify across creators, with specific formats winning over generic words', () => {
  const cases = [
    ['Arknights update: new event announced', 'news'],
    ['New operator announced! Arknights news', 'news'],
    ['Should You Save For Talulah? | Arknights', 'operators'],
    ['Explaining Why People Think Talulah Is Bad | Arknights', 'operators'],
    ['Arknights Annihilation 35 Low Rarity & Easy Guide', 'guides'],
    ['MT-8 3 operators | Arknights', 'clears'],
    ['MT-8 明日方舟 攻略', 'guides'],
    ['No Sword? Viviana LIVE2D Skin Comparison!! [Arknights]', 'skins'],
    ['Arknights Animation PV - The Masses’ Travels Rerun', 'media'],
    ['ARKNIGHTS X ARCAEA SONG LIST REACTION', 'media'],
    ['Arknights update reaction and thoughts', 'news'],
    ['Arknights: my opinion', 'discussions'],
    ['Is IS4 The Hardest IS? [Arknights]', 'discussions'],
    ['Arknights Integrated Strategies 5 challenge', 'clears'],
    ['Talulah and Tocka Pulls!! [Arknights]', 'pulls'],
    ['New Arknights Players Can Get 700 FREE PULLS (and counting) | Arkpedia', 'discussions'],
    ['The Absolute Limit of Arknights RNG', 'discussions'],
    ['Track your pulls: Arkpedia tracker tutorial', 'discussions'],
    ['MT-8 RNG solo challenge | Arknights', 'clears'],
    ['12-20 AFK low rarity guide | Arknights', 'guides'],
    ['Arknights event farming tutorial', 'guides'],
    ['Arknights beginner guide', 'other'],
    ['Is Arknights worth playing in 2026?', 'reviews'],
    ['Arknights review', 'reviews'],
    ['Arknights: a very surprising day', 'other'],
  ] as const;
  for (const [title, expected] of cases) assert.equal(videoTopic(title), expected, title);
});

test('upcoming outfits and Stronghold audio use their specific categories instead of Other', () => {
  const cases = [
    ['Upcoming Operators/Outfits - Monster Hunter Collab 2 | Arknights 近日実装 オペレーター', 'skins'],
    ['Upcoming outfits announced | Arknights', 'skins'],
    ['Arknights skins and costumes preview', 'skins'],
    ['Stronghold Protocol: Regulation Mix | Arknights 坚守协议 BGM集', 'media'],
    ['Closure Stronghold Protocol JP Voice Lines | Arknights 坚守协议 クロージャボイス集', 'media'],
    ['Arknights voice-line compilation', 'media'],
    ['Arknights BGM compilation', 'media'],
    // The mode itself is not a music keyword: its guides and news stay separate.
    ['Stronghold Protocol Regulation AFK Guide | Arknights', 'guides'],
    ['Stronghold Protocol update announced | Arknights', 'news'],
  ] as const;
  for (const [title, expected] of cases) {
    assert.equal(discoveryVideoTopic(video('fixture', 'RiverV Workshop', 1, { title })), expected, title);
  }
});

test('Arknights Theme Play is a themed squad clear even with a saved media category', () => {
  const title = 'Violet Mizutsune, Kirin R Yato & The Monster Hunter Gang | Arknights Theme Play | TD-EX-1 to TD-EX-8';
  const run = video('theme-play', 'kukkikaze', 1, { title });
  assert.equal(videoTopic(run.title), 'clears');
  assert.equal(discoveryVideoTopic({ ...run, classifiedTopic: 'media' }), 'clears');
  assert.equal(discoveryVideoTopic({ ...run, topicHint: 'operators' }), 'operators');
  assert.equal(videoTopic('Thunder in the Azure Dream | Arknights Theme Song'), 'media');
});
