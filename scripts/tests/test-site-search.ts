import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { managedPages } from '../../lib/page-visibility/settings';
import { NAV_ORDER } from '../../lib/nav/navLinks';
import { releaseRoutes } from '../../lib/routes/catalogue.cjs';
import { contentUrl } from '../../lib/content/urls';
import {
  SITE_SEARCH_FEEDS_PATH, SITE_SEARCH_KIND_LABEL, SITE_SEARCH_PATH, loadSiteSearch, loadSiteSearchFeeds, searchSite, siteSearchHref,
  siteSearchIcon, siteSearchJump, siteSearchLabel, siteSearchOffSite, siteSearchSub, withOfficialNames, type SiteSearchEntry, type SiteSearchOfficialNames,
} from '../../lib/search/siteSearch';
import { buildSiteSearchEntries, buildSiteSearchFeedEntries, type SiteSearchFeeds, type SiteSearchSources } from '../../lib/search/siteSearchIndex';
import { channels as YOUTUBE_CHANNELS } from '../../data/youtube-creators.json';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

const op = (title: string, terms?: string[]): SiteSearchEntry => ({ kind: 'operator', title, href: `/operators/${encodeURIComponent(title)}`, rarity: 6, ...(terms ? { terms } : {}) });
const ENTRIES: SiteSearchEntry[] = [
  op('Amiya', ['Amiya (Guard)']),
  op('Amiya (Guard)', ['Amiya']),
  op('Ch\'en'),
  op('Ch\'en the Holungday', ['Ch\'en']),
  op('W', ['Wiš\'adel']),
  op('Wiš\'adel', ['W']),
  op('Kal\'tsit Esperanta', ['Kal\'tsit']),
  op('Franka'),
  { kind: 'page', title: 'Skins', href: '/skins' },
  { kind: 'event', title: 'Act or Die', href: '/events/Act%20or%20Die' },
  { kind: 'content', title: 'Act or Die', href: '/stages/content/act43side', sub: 'AD', terms: ['AD'] },
  { kind: 'stage', title: '1-7', href: '/stages/browse?s=1-7', sub: 'Episode 01', terms: ['The Dawn Will Come'] },
  { kind: 'stage', title: '1-7', href: '/stages/browse?s=tough_1-7', sub: 'Tough', terms: ['The Dawn Will Come'] },
  { kind: 'enemy', title: 'Originium Slug', href: '/enemies?e=slug', sub: 'B1' },
  { kind: 'stage', title: '6-17', href: '/stages/browse?s=6-17', sub: 'Partial Necrosis', terms: ['Winter\'s End'] },
  { kind: 'stage', title: '11-7', href: '/stages/browse?s=11-7', sub: 'Return To Mist', terms: ['Unto the Flood'] },
  { kind: 'song', title: '阿米娅', href: '/music/discover?q=%E9%98%BF%E7%B1%B3%E5%A8%85', terms: ['Amiya'] },
];
const titles = (query: string) => searchSite(ENTRIES, query).map((r) => `${r.entry.kind}:${r.entry.title}`);

test('alternate scripts find operators without adding other kinds or triggering exact-match navigation', () => {
  const rows: SiteSearchEntry[] = [
    op('Amiya', ['アーミヤ']), op('Texas'), op('Texas the Omertosa', ['Texas2']),
    { kind: 'song', title: 'Amiya', href: '/music' },
  ];
  for (const query of ['Амия', 'Ами', 'あーみや']) {
    const results = searchSite(rows, query);
    assert.deepEqual(results.map(result => result.entry), [rows[0]]);
    assert.equal(siteSearchJump(results), null);
  }
  assert.deepEqual(searchSite(rows, 'Техас 2').map(result => result.entry), [rows[2]]);
  assert.deepEqual(searchSite(rows, 'Ам'), []);
  assert.equal(siteSearchJump(searchSite(rows, 'アーミヤ')), rows[0]);
  assert.equal(siteSearchJump(searchSite([...rows, op('Амия')], 'Амия'))?.title, 'Амия');
});

test('an exact name outranks a prefix, a prefix outranks the middle of a name, and a title outranks another name', () => {
  // The song is exactly "Amiya" only by its English title, so it ranks under a title that
  // merely starts with the query.
  assert.deepEqual(titles('amiya'), ['operator:Amiya', 'operator:Amiya (Guard)', 'song:阿米娅']);
  assert.deepEqual(titles('w').slice(0, 2), ['operator:W', 'operator:Wiš\'adel']);
  // "an" starts no title or word here and sits inside two names: the shorter first.
  assert.deepEqual(titles('an'), ['operator:Franka', 'operator:Kal\'tsit Esperanta']);
  assert.deepEqual(titles('chen'), ['operator:Ch\'en', 'operator:Ch\'en the Holungday']);
});

test('accents, apostrophes and every word of a query in any order find the name', () => {
  assert.deepEqual(titles('wisadel').slice(0, 1), ['operator:Wiš\'adel']);
  assert.deepEqual(titles('esperanta kal'), ['operator:Kal\'tsit Esperanta']);
  assert.deepEqual(titles('dawn will'), ['stage:1-7', 'stage:1-7']);
  assert.deepEqual(titles('   '), []);
});

test('a stage code keeps its hyphen: "1-7" is not "17"', () => {
  assert.deepEqual(titles('1-7'), ['stage:1-7', 'stage:1-7', 'stage:11-7'], '6-17 holds "17" but not "1-7"');
  assert.deepEqual(titles('6-17'), ['stage:6-17']);
});

test('/search jumps only to the one best exact answer', () => {
  const jump = (query: string) => siteSearchJump(searchSite(ENTRIES, query))?.href ?? null;
  assert.equal(jump('Amiya'), '/operators/Amiya', 'her alters answer to "Amiya" on another name, so they rank under her');
  assert.equal(jump('w'), '/operators/W');
  assert.equal(jump('kal\'tsit'), '/operators/Kal\'tsit%20Esperanta', 'an exact other name, with no exact title, still jumps');
  assert.equal(jump('skins'), '/skins');
  assert.equal(jump('Act or Die'), '/events/Act%20or%20Die', 'an event outranks the stage content of the same name');
  assert.equal(jump('1-7'), null, 'two stages with the same code are a question for the reader');
  assert.equal(jump('ami'), null, 'a prefix is not a request');
  assert.equal(jump('nothing like this'), null);
});

test('the query URL is /search?s=, the shape the OpenSearch description advertises', () => {
  assert.equal(siteSearchHref('  Ch\'en & co '), '/search?s=Ch\'en%20%26%20co');
  const opensearch = fs.readFileSync('public/opensearch.xml', 'utf8');
  assert.match(opensearch, /template="https:\/\/www\.arkpedia\.net\/search\?s=\{searchTerms\}"/);
  assert.match(fs.readFileSync('pages/_document.tsx', 'utf8'), /rel="search"[^>]*application\/opensearchdescription\+xml/);
  assert.match(fs.readFileSync('next.config.js', 'utf8'), /source: '\/',\s*has: \[\{ type: 'query', key: 's' \}\],\s*destination: '\/search'/, 'arkpedia.net/?s= reaches the search page too');
});

const SOURCES: SiteSearchSources = {
  pages: [{ href: '/operators', label: 'Operators', icon: 'roster' }],
  operators: [{ name: 'Kal\'tsit', rarity: 6 }, { name: 'Ambriel', rarity: 4, portraitPending: true }],
  operatorAliases: { 'Kal\'tsit': ['Kal\'tsit Esperanta'] },
  events: [{ name: 'Act or Die' }],
  contents: [{ id: 'act43side', name: 'Act or Die', label: 'AD' }, { id: 'camp_r_01', name: 'Annihilation', label: null }],
  stages: [
    { slug: 'ad-ex-1', code: 'AD-EX-1', name: 'Dusty Prop Room', variantOf: null, contentName: 'Act or Die' },
    { slug: 'ad-ex-1_challenge_mode', code: 'AD-EX-1', name: 'Dusty Prop Room', variantOf: 'ad-ex-1', contentName: 'Act or Die' },
    { slug: 'level_rogue4_b-9', code: null, name: null, variantOf: null, contentName: 'Sarkaz\'s Furnaceside Fables' },
  ],
  enemies: [
    { slug: 'originium_slug', name: 'Originium Slug', index: 'B1', icon: '/enemies-icons/Originium Slug.webp' },
    { slug: 'odd', name: 'Odd One', index: null, icon: '/enemies-icons/Odd One (alt).webp' },
    { slug: 'blank', name: 'Blank', index: null, icon: null },
  ],
  albums: [{ albumId: '4527', albumName: '明日方舟OST1', albumAltName: 'Arknights OST 1' }],
  songs: [{ title: 'Synthetech', altTitle: 'Synthetech', artist: 'BaoUner' }, { title: 'Synthetech', altTitle: null, artist: 'Again' }],
  creators: [{ id: 'UCaaaaaaaaaaaaaaaaaaaaaa', label: 'Test Creator' }],
  people: [
    { kind: 'artist', name: 'm9nokuro', operators: 4 },
    { kind: 'voice-actor', name: '赵爽', operators: 1, languages: ['Mandarin'], aliases: ['zhao shuang', 'zhaoshuang'] },
  ],
};

test('every row links to the URL its page reads', () => {
  const rows = buildSiteSearchEntries(SOURCES);
  const href = (kind: string, title: string) => rows.find((r) => r.kind === kind && r.title === title)?.href;
  assert.equal(href('page', 'Home'), '/');
  assert.equal(href('page', 'Operators'), '/operators');
  assert.equal(href('operator', 'Kal\'tsit'), '/operators/Kal\'tsit');
  assert.equal(href('event', 'Act or Die'), '/events/Act%20or%20Die');
  assert.equal(href('content', 'Act or Die'), '/stages/content/act43side');
  assert.equal(href('stage', 'AD-EX-1'), '/stages/browse?s=ad-ex-1');
  assert.equal(href('enemy', 'Originium Slug'), '/enemies?e=originium_slug');
  assert.equal(href('album', 'Arknights OST 1'), '/music/discover?facet=album%3A4527');
  assert.equal(href('song', 'Synthetech'), '/music/discover?q=Synthetech');
  assert.equal(href('artist', 'm9nokuro'), '/artists?q=m9nokuro');
  assert.equal(href('voice-actor', '赵爽'), '/voice-actors?q=%E8%B5%B5%E7%88%BD', 'the name the page shows, never an alias');
  assert.equal(href('creator', 'Test Creator'), 'https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa', 'the channel, where the community page links it');
});

test('the index lists every curated YouTube channel, and no video', () => {
  const rows = buildSiteSearchEntries({ ...SOURCES, creators: YOUTUBE_CHANNELS });
  const creators = rows.filter((r) => r.kind === 'creator');
  assert.deepEqual(creators.map((r) => r.title), YOUTUBE_CHANNELS.map((c) => c.label));
  assert.ok(creators.every((r) => r.href.startsWith('https://www.youtube.com/channel/UC') && siteSearchOffSite(r)));
  assert.ok(!rows.some((r) => r.kind === 'video' || r.kind === 'stream' || r.kind === 'streamer'),
    'a feed baked into the release would change it every export and outlive a stream');
  assert.match(fs.readFileSync('scripts/build/build-site-search.ts', 'utf8'), /creators: creators.channels/);
});

const FEEDS: SiteSearchFeeds = {
  videos: [
    { videoId: 'v1', title: 'Arknights Amiya guide', channelLabel: 'Test Creator', thumbnail: 'https://i.ytimg.com/vi/v1/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=v1' },
    { videoId: 'v1', title: 'Arknights Amiya guide', channelLabel: 'Test Creator', thumbnail: 'https://i.ytimg.com/vi/v1/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=v1' },
    { videoId: 'v2', title: '', channelLabel: 'Test Creator', thumbnail: '', url: 'https://www.youtube.com/watch?v=v2' },
  ],
  streams: [
    { userLogin: 'teststreamer', displayName: 'TestStreamer', title: 'Arknights IS6 blind run', thumbnailUrl: 'https://static-cdn.jtvnw.net/previews-ttv/live_user_teststreamer-440x248.jpg', url: 'https://www.twitch.tv/teststreamer' },
    { userLogin: 'quiet', displayName: '', title: '  ', thumbnailUrl: '', url: 'https://www.twitch.tv/quiet' },
  ],
};

test('a video links out to YouTube under its title and creator; a stream and its streamer to the Twitch channel', () => {
  const rows = buildSiteSearchFeedEntries(FEEDS);
  const video = rows.filter((r) => r.kind === 'video');
  assert.equal(video.length, 1, 'a repeated video is one row, and a nameless one is left out');
  assert.deepEqual(video[0], {
    kind: 'video', title: 'Arknights Amiya guide', href: 'https://www.youtube.com/watch?v=v1', sub: 'Test Creator',
    terms: ['Test Creator'], icon: 'https://i.ytimg.com/vi/v1/hqdefault.jpg',
  });
  assert.equal(siteSearchIcon(video[0]), 'https://i.ytimg.com/vi/v1/hqdefault.jpg', 'the thumbnail the community card draws');
  const streamer = rows.find((r) => r.kind === 'streamer' && r.title === 'TestStreamer')!;
  const stream = rows.find((r) => r.kind === 'stream' && r.title === 'Arknights IS6 blind run')!;
  assert.equal(streamer.href, 'https://www.twitch.tv/teststreamer');
  assert.equal(stream.href, 'https://www.twitch.tv/teststreamer');
  assert.equal(stream.sub, 'TestStreamer');
  assert.equal(siteSearchIcon(streamer), null, 'Twitch gives no avatar');
  assert.match(siteSearchIcon(stream) ?? '', /static-cdn\.jtvnw\.net/);
  // A stream with no name and no title reads its login rather than taking the route down.
  assert.deepEqual(rows.filter((r) => r.href === 'https://www.twitch.tv/quiet').map((r) => `${r.kind}:${r.title}`), ['streamer:quiet', 'stream:quiet']);
  assert.ok(rows.every(siteSearchOffSite));
  assert.deepEqual([...new Set(rows.map((r) => SITE_SEARCH_KIND_LABEL[r.kind]))].sort(), ['Twitch', 'YouTube']);
  assert.equal(SITE_SEARCH_KIND_LABEL.creator, 'YouTube');
});

test('YouTube and Twitch rank under every row of the site\'s own, and /search never jumps to one', () => {
  const rows = [...ENTRIES, ...buildSiteSearchEntries(SOURCES).filter((r) => r.kind === 'creator'), ...buildSiteSearchFeedEntries(FEEDS)];
  // The video's title starts with "arknights amiya", a better tier than the song's other name.
  const amiya = searchSite(rows, 'amiya').map((r) => `${r.entry.kind}:${r.entry.title}`);
  assert.deepEqual(amiya, ['operator:Amiya', 'operator:Amiya (Guard)', 'song:阿米娅', 'video:Arknights Amiya guide']);
  assert.deepEqual(searchSite(rows, 'test creator').map((r) => r.entry.kind), ['creator', 'video'], 'the channel, then its videos');
  assert.deepEqual(searchSite(rows, 'teststreamer').map((r) => r.entry.kind), ['streamer', 'stream']);
  const jump = (query: string) => siteSearchJump(searchSite(rows, query))?.href ?? null;
  assert.equal(jump('Test Creator'), null, 'Enter is not a request to leave the site');
  assert.equal(jump('TestStreamer'), null);
  assert.equal(jump('Amiya'), '/operators/Amiya');
});

test('the feeds are the deployment\'s route, read from the pages\' own feeds and cached as long', async () => {
  const requests: string[] = [];
  const fetcher = async (url: string) => { requests.push(url); return { ok: true, status: 200, json: async () => ({ entries: buildSiteSearchFeedEntries(FEEDS) }) }; };
  assert.equal((await loadSiteSearchFeeds(undefined, fetcher)).length, 5);
  assert.deepEqual(requests, [SITE_SEARCH_FEEDS_PATH]);
  await assert.rejects(() => loadSiteSearchFeeds(undefined, async () => ({ ok: false, status: 500, json: async () => ({}) })), /500/);
  const route = fs.readFileSync('pages/api/search-feeds.ts', 'utf8');
  const source = fs.readFileSync('lib/music/communityVideoSource.ts', 'utf8');
  assert.match(source, /filterDiscoveryVideos\(\[\.\.\.enriched, \.\.\.archive\]\.filter\(video => !video\.isLivestream\)\)/);
  assert.match(route, /communityVideoSource\(\)\.then\(placedCommunityVideos\)/);
  assert.match(route, /rankDiscoveryVideos\(videos, context, now\)/, 'site search ranks the same edited videos as the gallery');
  assert.match(route, /s-maxage=1500/, 'as old as the pages\' revalidate: 1500, and no older');
  const community = fs.readFileSync('pages/world.tsx', 'utf8');
  assert.match(community, /revalidate: 1500/);
  assert.match(community, /filterDiscoveryVideos\(\[\.\.\.enriched, \.\.\.archive\]\.filter\(\(v\) => !v\.isLivestream\)\)/);
  const gallery = fs.readFileSync('components/community/YouTubeVideoGallery.tsx', 'utf8');
  assert.match(gallery, /rankDiscoveryVideos\(videos, context, now\)/, 'the visible gallery uses the same relevance rules');
});

test('rows carry the other names, and no duplicate or variant rows', () => {
  const rows = buildSiteSearchEntries(SOURCES);
  assert.deepEqual(rows.find((r) => r.title === 'Kal\'tsit')?.terms, ['Kal\'tsit Esperanta']);
  assert.equal(rows.find((r) => r.title === 'Ambriel')?.portraitPending, true);
  assert.equal(rows.filter((r) => r.kind === 'stage').length, 1, 'Challenge Mode is a tab on its parent stage, not a second row');
  assert.equal(rows.filter((r) => r.kind === 'song').length, 1, 'a song listed on two albums is one row');
  assert.equal(rows.find((r) => r.kind === 'song')?.terms, undefined, 'an alt title equal to the title is not another name');
  assert.equal(rows.find((r) => r.title === 'Annihilation')?.terms, undefined);
  const stage = rows.find((r) => r.kind === 'stage')!;
  assert.equal(siteSearchLabel(stage), 'AD-EX-1 Dusty Prop Room');
  assert.equal(stage.sub, 'Act or Die');
});

test('a row with no name is never written: one null took the whole search box down', () => {
  assert.ok(buildSiteSearchEntries(SOURCES).every((r) => typeof r.title === 'string' && r.title), 'a nameless stage is left out');
  assert.throws(() => buildSiteSearchEntries({ ...SOURCES, events: [{ name: null as unknown as string }] }), /no name/);
});

test('an enemy row names its icon only when it is not the usual file, and says when there is none', () => {
  const rows = buildSiteSearchEntries(SOURCES);
  const enemy = (title: string) => rows.find((r) => r.kind === 'enemy' && r.title === title)!;
  assert.equal(enemy('Originium Slug').icon, undefined);
  assert.equal(siteSearchIcon(enemy('Originium Slug')), '/enemies-icons/Originium Slug.webp');
  assert.equal(siteSearchIcon(enemy('Odd One')), '/enemies-icons/Odd One (alt).webp');
  assert.equal(siteSearchIcon(enemy('Blank')), null);
  assert.equal(siteSearchIcon(rows.find((r) => r.kind === 'operator')!), null);
});

test('the index is read from the content release, falling back to the deployment copy', async () => {
  assert.equal(contentUrl(SITE_SEARCH_PATH, release), `${release.baseUrl}/public/site-search.json`);
  const requests: string[] = [];
  const fetcher = async (url: string) => {
    requests.push(url);
    return url.startsWith('https://')
      ? { ok: false, status: 404, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => ({ entries: ENTRIES }) };
  };
  assert.equal((await loadSiteSearch(`${release.baseUrl}/public/site-search.json`, undefined, fetcher)).length, ENTRIES.length);
  assert.deepEqual(requests, [`${release.baseUrl}/public/site-search.json`, SITE_SEARCH_PATH]);
  await assert.rejects(() => loadSiteSearch(SITE_SEARCH_PATH, undefined, async () => ({ ok: true, status: 200, json: async () => ({ rows: [] }) })), /invalid/);
});

test('site search can use the bundled operator aliases with an older content index', async () => {
  const url = contentUrl(SITE_SEARCH_PATH, release);
  const target: SiteSearchEntry = { kind: 'operator', title: 'Тоска', href: '/operators/Тоска', terms: ['冻河'] };
  const event: SiteSearchEntry = { kind: 'event', title: 'Existing event', href: '/events' };
  const entries = await loadSiteSearch(url, undefined, async input => ({
    ok: true, status: 200, json: async () => input === url ? { entries: [target, event] }
      : { operators: [{ name: 'Тоска', rarity: 6, aliases: ['toska', 'Fyodor'] }] },
  }));
  assert.deepEqual(entries[1], event);
  assert.equal(searchSite(entries, 'toska')[0]?.entry.title, 'Тоска');
  assert.equal(searchSite(entries, 'fyodor')[0]?.entry.title, 'Тоска');
  assert.equal(searchSite(entries, '冻河')[0]?.entry.title, 'Тоска');
});

test('site search keeps a numbered operator query on its intended form', () => {
  const records: SiteSearchEntry[] = [
    { kind: 'operator', title: "Ch'en", href: '/operators/Ch%27en' },
    { kind: 'operator', title: "Ch'en the Holungday", href: '/operators/Ch%27en%20the%20Holungday', terms: ['Chen2', 'Chen 2', 'Chen alter'] },
    { kind: 'operator', title: "Ch'en the Dawnstreak", href: '/operators/Ch%27en%20the%20Dawnstreak', terms: ['Chen3', 'Chen 3', 'Chen alter alter'] },
  ];
  for (const [query, index] of [['chen2', 1], ['chen 2', 1], ['chen3', 2], ['chen 3', 2]] as const) {
    assert.deepEqual(searchSite(records, query).map(result => result.entry), [records[index]]);
  }
});

/* /search shipped without a data function, so it carried no release and read the deployment's
   copy of the index -- 70 rows behind dev's release within the hour. It is where ?s= and a
   browser's search engine land, so it has to be a release page. */
test('/search is a content page, so its rows come from the release rather than the deployment', () => {
  assert.ok(releaseRoutes.includes('/search'), 'the route declares release publication');
  assert.match(fs.readFileSync('pages/search.tsx', 'utf8'), /withContentPage\s*(?:<[^>]*>)?\s*\(\s*'\/search'/);
});

test('the export writes the index after the stage and enemy builders whose files it reads', () => {
  const exporter = fs.readFileSync('scripts/content/export.mjs', 'utf8');
  const at = (script: string) => exporter.indexOf(`'scripts/build/${script}'`);
  assert.ok(at('build-site-search.ts') > 0, 'export.mjs runs build-site-search.ts');
  assert.ok(at('build-site-search.ts') > at('build-stage-details.ts') && at('build-site-search.ts') > at('build-enemy-details.mjs'));
  const generate = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['generate:public'] as string;
  assert.ok(generate.indexOf('build-site-search.ts') > generate.indexOf('build-stage-details.ts'), 'prebuild and predev write the deployment copy');
});

/* A Japanese reader's names, as the official-names files give them: real client names. */
const JA: SiteSearchOfficialNames = {
  lang: 'ja',
  operator: name => ({ Amiya: 'アーミヤ', 'Amiya (Guard)': 'アーミヤ', Jessica: 'ジェシカ', Blitz: 'Blitz' } as Record<string, string>)[name] ?? null,
  event: name => ({ 'Act or Die': '傀影と猩紅孤鉆' } as Record<string, string>)[name] ?? null,
  enemy: slug => ({ slug: 'オリジムシ', slug_b: 'オリジムシα' } as Record<string, string>)[slug ?? ''] ?? null,
  stage: slug => ({ '1-7': '暴君' } as Record<string, string>)[slug ?? ''] ?? null,
};
const OFFICIAL_ROWS: SiteSearchEntry[] = [
  op('Amiya', ['Amiya (Guard)']),
  op('Amiya (Guard)', ['Amiya']),
  op('Jessica'),
  op('Blitz'),
  { kind: 'event', title: 'Act or Die', href: '/events/Act%20or%20Die' },
  { kind: 'stage', title: '1-7', href: '/stages/browse?s=1-7', sub: 'Episode 01', terms: ['The Dawn Will Come'] },
  { kind: 'enemy', title: 'Originium Slug', href: '/enemies?e=slug', sub: 'B1' },
  { kind: 'enemy', title: 'Originium Slug α', href: '/enemies?e=slug_b', sub: 'B2' },
  { kind: 'song', title: 'Jessica', href: '/music?song=jessica' },
];

test('a reader of an official language finds and reads the game\'s own names; the link and icon stay English', () => {
  const rows = withOfficialNames(OFFICIAL_ROWS, JA);
  const find = (q: string) => searchSite(rows, q).map(r => `${r.entry.kind}:${r.entry.title}`);
  assert.deepEqual(find('オリジムシ').slice(0, 2), ['enemy:Originium Slug', 'enemy:Originium Slug α']);
  assert.deepEqual(find('暴君'), ['stage:1-7']);
  assert.deepEqual(find('傀影'), ['event:Act or Die']);
  // The name the row prints ranks as its title: the operator before a song of the same English name.
  assert.deepEqual(find('ジェシカ'), ['operator:Jessica']);
  assert.equal(siteSearchJump(searchSite(rows, 'ジェシカ'))?.href, '/operators/Jessica', 'an exact official name jumps');
  // English still finds every row.
  assert.deepEqual(find('originium slug').slice(0, 2), ['enemy:Originium Slug', 'enemy:Originium Slug α']);
  const slug = rows.find(r => r.title === 'Originium Slug')!;
  assert.deepEqual(slug.official, { name: 'オリジムシ', lang: 'ja' });
  assert.equal(siteSearchLabel(slug), 'オリジムシ');
  assert.equal(siteSearchIcon(slug), '/enemies-icons/Originium Slug.webp');
  assert.equal(slug.href, '/enemies?e=slug');
  // Under an official name the English title is the second line, so the forms the game names
  // alike are told apart; a row with a second line of its own keeps it.
  assert.deepEqual(rows.filter(r => r.kind === 'operator' && r.title.startsWith('Amiya')).map(r => [siteSearchLabel(r), siteSearchSub(r)]),
    [['アーミヤ', 'Amiya'], ['アーミヤ', 'Amiya (Guard)']]);
  assert.equal(siteSearchSub(slug), 'B1');
  assert.equal(siteSearchSub(OFFICIAL_ROWS[2]), undefined, 'an English reader\'s row has no second line it did not have');
  // A stage prints its code, then its name in the reader's language.
  assert.equal(siteSearchLabel(rows.find(r => r.kind === 'stage')!), '1-7 暴君');
  // A name equal to the English title (Blitz is Blitz in Japan) adds nothing, and a song has no official name.
  // One that is already a wiki alias still prints, and ranks as the title: 阿米娅 is Amiya before the song 阿米娅.
  const zh = withOfficialNames([op('Amiya', ['阿米娅']), { kind: 'song', title: '阿米娅', href: '/music?song=amiya' }], { ...JA, lang: 'zh-CN', operator: name => (name === 'Amiya' ? '阿米娅' : null) });
  assert.equal(siteSearchLabel(zh[0]), '阿米娅');
  assert.deepEqual(searchSite(zh, '阿米娅').map(r => r.entry.kind), ['operator', 'song']);
  assert.equal(rows.find(r => r.title === 'Blitz')!.official, undefined);
  assert.equal(rows.find(r => r.kind === 'song')!.official, undefined);
  // English readers' rows are the index's own.
  const none: SiteSearchOfficialNames = { lang: 'en', operator: () => null, event: () => null, enemy: () => null, stage: () => null };
  assert.deepEqual(withOfficialNames(OFFICIAL_ROWS, none), OFFICIAL_ROWS);
});

test('official names match as a reader types them: half-width kana, a prefix, Hangul, two Chinese characters', () => {
  const rows = withOfficialNames(OFFICIAL_ROWS, JA);
  const first = (q: string) => searchSite(rows, q)[0]?.entry.title ?? null;
  assert.equal(first('ｵﾘｼﾞﾑｼ'), 'Originium Slug', 'half-width katakana, dakuten and all');
  assert.equal(first('オリジ'), 'Originium Slug');
  assert.equal(first('ア－ミヤ'), null, 'a different character is not a typo of a four-letter name');
  const ko = withOfficialNames(OFFICIAL_ROWS, { ...JA, lang: 'ko', enemy: slug => (slug === 'slug' ? '원석충' : null), operator: () => null, event: () => null, stage: () => null });
  assert.equal(searchSite(ko, '원석충')[0]?.entry.title, 'Originium Slug');
  assert.equal(searchSite(ko, '원석')[0]?.entry.title, 'Originium Slug', 'a prefix of whole syllables');
  const zh = withOfficialNames(OFFICIAL_ROWS, { ...JA, lang: 'zh-CN', enemy: slug => (slug === 'slug' ? '源石虫' : null), operator: name => (name === 'Amiya' ? '阿米娅' : null), event: () => null, stage: () => null });
  assert.equal(searchSite(zh, '源石')[0]?.entry.title, 'Originium Slug');
  // Two characters take no typo: 源虫 is not 源石虫.
  assert.deepEqual(searchSite(zh, '源虫').map(r => r.entry.title), []);
  assert.equal(searchSite(zh, '阿米娅')[0]?.entry.title, 'Amiya');
});

test('Home Screen stays out of the public search index until listed', () => {
  const entries = buildSiteSearchEntries({ ...SOURCES, pages: NAV_ORDER });
  assert.equal(entries.some(entry => entry.href === '/home-screen'), false);
  const page = managedPages['home-screen'];
  const listed: SiteSearchEntry[] = [...entries, { ...page, kind: 'page', terms: [...page.terms] }];
  for (const query of ['Home Screen', 'backgrounds', 'UI themes']) {
    assert.equal(searchSite(listed, query)[0]?.entry.href, '/home-screen', query);
  }
});

test('Rhodes Island Lobby is searchable by name and route only when listed', () => {
  const entries = buildSiteSearchEntries({ ...SOURCES, pages: NAV_ORDER });
  const page = managedPages.landship;
  assert.equal(entries.some(entry => entry.href === page.href), false);
  const listed: SiteSearchEntry[] = [...entries, { ...page, kind: 'page', terms: [...page.terms] }];
  for (const query of ['Rhodes Island Lobby', 'Landship', '3D lobby']) {
    assert.equal(searchSite(listed, query)[0]?.entry.href, page.href, query);
  }
});

test('searching for passive skills opens the activation record in Techniques', () => {
  const entries = buildSiteSearchEntries({ ...SOURCES, pages: NAV_ORDER });
  for (const query of ['Passive', 'Passive skills', 'Passive activation']) {
    assert.equal(siteSearchJump(searchSite(entries, query))?.href, '/techniques?q=Passive&t=Passive');
  }
});
