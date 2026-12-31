import { eventPageFixture } from './event-page-fixture';
import './css-modules';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ImageConfigContext } from 'next/dist/shared/lib/image-config-context.shared-runtime';
import { imageConfigDefault } from 'next/dist/shared/lib/image-config';
import EventDetailPage from '../../pages/events/[slug]';
import { tableRewardStores } from '../../lib/events/tableRewards';
import { totalRewards } from '../../lib/events/rewardTotals';
import { withPreviewEventMail } from '../../lib/events/previewMail';

/*
 * /events/[slug] with nothing linked, or with less than every section.
 *
 * An event with no banner, no reward store and no skins read "No banner, reward store
 * or skins are linked to this event yet." and then, underneath, "No banner linked to
 * this event.": the chosen section fell back to 'banner' when the event had no
 * sections, so the banner body rendered its own empty state as well (seen on
 * /events/Duel Channel: Ivy Vine, 2026-09-26). A section body renders only for a
 * section the event has.
 */

// tsx compiles the page's JSX to React.createElement (tsconfig keeps JSX for Next).
(globalThis as { React?: typeof React }).React = React;
const render = (element: ReactElement) => renderToStaticMarkup(
  createElement(ImageConfigContext.Provider, { value: { ...imageConfigDefault, unoptimized: true } }, eventPageFixture(element)));

type PageProps = Parameters<typeof EventDetailPage>[0];
const page = (over: Partial<PageProps>) => render(createElement(EventDetailPage, {
  name: 'Test Event', poster: null, images: [], artAspect: '1024 / 328', dateRange: '2026/09/25–2026/10/09', isPredicted: false,
  bannerName: null, bannerImage: null, lineupPending: null, featuredOperators: [], skins: [], rewardStores: [], materialOrder: [], ...over,
}));

/** The section column under the art (.event-detail-right, from when it sat beside the art),
 *  where the tabs, the empty state and the section bodies are. */
function column(html: string): string {
  const start = html.indexOf('class="event-detail-right"');
  assert.ok(start >= 0, 'the page renders its section column');
  return html.slice(start);
}

test('event and linked banner keep their own date range and confidence', () => {
  const html = page({ releaseTiming: 'datamined', bannerName: 'Linked',
    bannerDates: { dateRange: '2026/09/25–2026/10/02', releaseTiming: 'cn-estimate' } });
  assert.match(html, /Release: 2026\/09\/25–2026\/10\/09[^]*?Datamined/);
  assert.match(column(html), /Banner 2026\/09\/25–2026\/10\/02[^]*?Estimated \(CN\)/);
  assert.match(page({ releaseTiming: 'confirmed' }), /Release: 2026\/09\/25–2026\/10\/09[^]*?Confirmed/);
});

test('an event with nothing linked shows exactly one empty-state hint and no section body', () => {
  const right = column(page({}));
  assert.equal((right.match(/class="hint"/g) ?? []).length, 1, right);
  assert.match(right, /No banner, reward store or skins are linked to this event yet\./);
  assert.doesNotMatch(right, /op-section/, 'no section body under the empty state');
  assert.doesNotMatch(right, /role="group"/, 'no section tabs');
});

test('an event with only a reward store opens on it, with no banner body or banner hint', () => {
  const right = column(page({
    rewardStores: [{ type: 'Event Store', name: 'Store', items: [{ name: 'Device', quantity: 1, price: 10, currency: 'Token', stock: '3', iconPath: null }] }],
  }));
  assert.doesNotMatch(right, /No banner|No banner, reward store/);
  assert.match(right, /event-reward-total-name">Device</, 'the rewards body is the one on screen');
  assert.doesNotMatch(right, /event-detail-banner-art-wrap/);
});

test('an event with a banner opens on the banner', () => {
  const right = column(page({ bannerName: 'Test Pool #1' }));
  assert.match(right, /event-detail-banner-art-wrap/);
  assert.equal((right.match(/No banner/g) ?? []).length, 0);
});

const extras = (over: Partial<NonNullable<PageProps['extras']>>) => ({ packs: [], furniture: [], notices: [], news: [], board: [], ...over });

test('announcements stay in Rewards when the event also sells packs', () => {
  // Rhodes Island Icebreaker Games, Wishes from Stars and eleven more: no store and no table
  // blocks, so there is nothing to total and no All tab to open on "Nothing here.".
  const right = column(page({
    extras: extras({
      notices: [{ title: 'Login gifts', source: 'https://example.invalid/post', lines: ['REWARDS: 10 Headhunting Permits'] }],
      packs: [{ title: 'Packs', source: 'https://example.invalid/post', packs: [{ name: 'Starter Pack', start: '2026-09-16T15:00:00.000Z', end: null, contents: [] }] }],
    }),
  }));
  assert.match(right, /id="event-section-panel-rewards"/, 'the Rewards body is on screen');
  assert.match(right, /REWARDS: 10 Headhunting Permits/, 'it opens on Announced');
  assert.doesNotMatch(right, /Nothing here\./);
  assert.doesNotMatch(right, />All</, 'no All tab with nothing to total');
  assert.match(right, /id="event-section-tab-packs"/);
  assert.match(right, /id="event-section-panel-packs"/);
});

test('a published event can show a standalone background when its props predate the preview', () => {
  const right = column(page({ name: "[Side Story – Celebration] Vremya, v Put'!", extras: extras({}) }));
  assert.match(right, /id="event-section-panel-packs"/);
  assert.match(right, /aria-label="Preview background"/);
  assert.match(right, /src="\/event-preview\/bg_anniversary_1\/background\.webp"/);
});

test('All is the reward card when the release carries one', () => {
  const right = column(page({
    rewardStores: [{ type: 'Login event', name: 'Sign-in', items: [{ name: 'Orundum', quantity: 600, price: null, currency: '', stock: '1', iconPath: null }] }],
    summary: { rows: [{ label: 'Headhunting', items: [{ name: 'Orundum', count: 600, iconPath: null }] }], sources: ['Login event'] },
  }));
  assert.match(right, /class="reward-summary"/);
  assert.match(right, /reward-summary-label">Headhunting</);
  assert.match(right, /Free rewards: Login event/);
  assert.doesNotMatch(right, /event-reward-totals/, 'the totals row is only the fallback');
});

test('mail-only notices open directly and shared login inventory is counted once', () => {
  const source = 'https://ak.hypergryph.com/news/9681';
  const notice = { kind: 'mail' as const, title: 'Daily mail rewards', region: 'CN', source, items: [], lines: ['Claim your reward from in-game mail.'] };
  const right = column(page({ rewardStores: tableRewardStores([notice], () => null) }));
  assert.match(right, />Mail</);
  assert.match(right, /Claim your reward from in-game mail/);
  assert.match(right, /Official notice/);
  assert.doesNotMatch(right, />All</);

  const item = { name: 'Full Moon Headhunting Permit', id: 'LINKAGE_TKT_GACHA_7701', kind: 'permit', count: 10 };
  const mail = { ...notice, items: [item] };
  const stores = tableRewardStores([mail], () => null);
  assert.deepEqual(totalRewards(stores), [{ name: item.name, total: 10, iconPath: null }]);
  const login = { kind: 'login' as const, title: 'Sign-in', source, items: [item] };
  const repeated = tableRewardStores([login, { ...mail, includedInLogin: true }], () => null);
  assert.deepEqual(totalRewards(repeated), totalRewards(stores));
});

test('Preview can review the Persona 3 mail once without overriding published mail', () => {
  const props = {
    name: '[Side Story ‐ Crossover] Sur le lac lune vivante',
    rewardStores: tableRewardStores([], () => null),
    summary: { sources: ['Login event'], rows: [{ label: 'Headhunting', items: [{ name: 'Full Moon ten-roll', count: 2, iconPath: null }] }] },
  };
  const preview = withPreviewEventMail(props);
  assert.deepEqual(preview.summary.sources, ['Login event', 'Mail']);
  assert.deepEqual(preview.summary.rows[0].items.map(item => item.count), [2, 10]);
  assert.equal(withPreviewEventMail(preview), preview);
  const otherEvent = { ...props, name: 'Another event' };
  assert.equal(withPreviewEventMail(otherEvent), otherEvent);
});

test('an event with announced news has a News tab after its other sections; one without has none', () => {
  const news = [{ title: 'SANITY LIMIT INCREASE', source: 'https://www.arknights.global/news/4814', published: '2026-10-09T10:58:00.000Z',
    lines: ['UPDATE TIME: October 14, 2026, 08:00 (UTC-7)', 'DETAILS: After the update, all players will receive a 30-point increase to max Sanity.', 'Note:', '- One', '- Two'], art: [], postArt: null }];
  const store = [{ type: 'Event Store', name: 'Store', items: [{ name: 'Device', quantity: 1, price: 10, currency: 'Token', stock: '3', iconPath: null }] }];
  const right = column(page({ rewardStores: store, extras: extras({ news }) }));
  assert.match(right, />Rewards<[\s\S]*>News</, 'News comes after Rewards');
  assert.match(right, /id="event-section-panel-rewards"[\s\S]*id="event-section-panel-news"[\s\S]*SANITY LIMIT INCREASE/, 'News section renders after Rewards');
  // Only news: the page opens on it, keys as labels, a "- " list as a list, the post linked once.
  const only = column(page({ extras: extras({ news }) }));
  assert.match(only, /<h3>SANITY LIMIT INCREASE<\/h3>/);
  assert.match(only, /event-news-key">Update time<\/span> October 14, 2026/);
  assert.match(only, /<ul><li>One<\/li><li>Two<\/li><\/ul>/);
  assert.match(only, /From the official announcement of 2026\/10\/09\./);
  assert.equal((only.match(/href="https:\/\/www\.arknights\.global\/news\/4814"/g) ?? []).length, 1);
  assert.doesNotMatch(column(page({ rewardStores: store, extras: extras({}) })), />News</, 'no news, no tab');
  // A page compiled by a release from before the News tab: no `news` key at all.
  const older = { packs: [], furniture: [], notices: [] } as unknown as NonNullable<PageProps['extras']>;
  assert.doesNotMatch(column(page({ rewardStores: store, extras: older })), />News</);
});

test("the News tab shows the official pictures where the post has them, and the board's banner art above the posts", () => {
  const image = (name: string) => `https://webusstatic.yo-star.com/web-cms-test/upload/content/2026/10/09/${name}.jpg`;
  const news = [{ title: 'SANITY LIMIT INCREASE', source: 'https://www.arknights.global/news/4814', published: '2026-10-09T10:58:00.000Z',
    lines: ['UPDATE TIME: October 14, 2026, 08:00 (UTC-7)', 'DETAILS: Max Sanity +30.'], art: [{ url: image('title'), at: -1 }, { url: image('middle'), at: 1 }, { url: image('end'), at: 2 }], postArt: image('lead') }];
  const board = [{ server: 'en' as const, name: null, title: 'Sealed With Time', source: 'https://ark-us-static-online.yo-star.com/announce/Android/announcement/1634.html', shown: '2026-10-14',
    image: 'https://ark-us-static-online.yo-star.com/announce/images/20261009/8aebe82a214826a0ed47455f8b70a821.jpg' }];
  const html = column(page({ extras: extras({ news, board }) }));
  const at = (text: string) => html.indexOf(text);
  assert.ok(at('On the in-game notice board.') < at('From the official announcement'), 'the board first');
  assert.match(html, /class="event-news-board-art"[^>]*alt="Sealed With Time"/);
  assert.match(html, /Shown from 2026\/10\/14\./);
  assert.ok(at(image('lead')) < at(image('title')) && at(image('title')) < at('SANITY LIMIT INCREASE'), "the post's own picture, then the section's title picture above its heading");
  assert.ok(at('UPDATE TIME') < at(image('middle')) && at(image('middle')) < at('Max Sanity'), 'a picture between the lines it stood between');
  assert.ok(at('Max Sanity') < at(image('end')), 'and one at the end of its section');
  assert.match(html, /loading="lazy"/);
  // Only the board: the tab is there.
  assert.match(column(page({ extras: extras({ board }) })), /On the in-game notice board\./);
  // A release from before the art: news sections without it, and no board, still render.
  const older = { packs: [], furniture: [], notices: [], news: news.map(({ art: _art, postArt: _lead, ...section }) => section) } as unknown as NonNullable<PageProps['extras']>;
  assert.match(column(page({ extras: older })), /SANITY LIMIT INCREASE/);
});

test("Server news keeps official board titles, site-language controls and a Global fallback", () => {
  const board = [
    { server: 'en' as const, name: null, title: 'Sealed With Time', source: null, shown: '2026-10-14', image: 'https://ark-us-static-online.yo-star.com/announce/images/20261009/8aebe82a214826a0ed47455f8b70a821.jpg' },
    { server: 'jp' as const, name: '[Celebration] Sealed With Time', title: 'スカウト 約諾', source: 'https://ark-jp-static-online.yo-star.com/announce/Android/announcement/1431.html', shown: '2026-10-14',
      image: 'https://ark-jp-static-online.yo-star.com/announce/images/20260923/962dcf6a97e61897ddbff7a68877b55c.png' },
    { server: 'jp' as const, name: '[Celebration] Critical Phase Transition', title: '10月14日 新章公開！', source: null, shown: '2026-10-09', image: null },
  ];
  const html = column(page({ extras: extras({ board }) }));
  // Every server's block is rendered, whatever the reader picked: CSS shows one (events.css).
  assert.match(html, /class="event-news-server" data-server="jp"/);
  assert.match(html, /class="event-news-server" data-server="kr"/);
  assert.match(html, /class="event-news-server" data-server="en"/);
  assert.match(html, /data-own-jp=""/, 'JP has its own items');
  assert.doesNotMatch(html, /data-own-kr/, 'KR has none');
  assert.match(html, /The KR in-game notice board has shown nothing for this event yet/);
  assert.match(html, /<h3 lang="ja">スカウト 約諾<\/h3>/);
  assert.doesNotMatch(html, /\[Celebration\]/, 'board titles take precedence over English event names');
  assert.match(html, /href="https:\/\/ark-jp-static-online\.yo-star\.com\/announce\/Android\/announcement\/1431\.html"[^>]*>In-game notice /);
  assert.match(html, /On the JP in-game notice board\./);
  assert.match(html, /src="https:\/\/ark-jp-static-online\.yo-star\.com\/announce\/images\/20260923\/962dcf6a97e61897ddbff7a68877b55c\.png"/);
  // A JP item whose picture was too large to load is still its notice, without a picture.
  assert.match(html, /<h3 lang="ja">10月14日 新章公開！<\/h3>/);
  const kr = column(page({ extras: extras({ board: [{ ...board[2], server: 'kr', title: '신규 에피소드 공개' }] }) }));
  assert.match(kr, /data-event-section="news" data-news-regions="kr"/);
  assert.doesNotMatch(html, /data-news-regions=/, 'Global fallback keeps the section available everywhere');
  assert.match(kr, /data-own-kr=""/);
  assert.match(kr, /<h3 lang="ko">신규 에피소드 공개<\/h3>/);
  assert.doesNotMatch(kr, /data-own-jp/);
});

test('the reward note is worded from its kind, and an older release\'s English sentence is read back as one', () => {
  // getStaticProps sends a kind (rewards.note.* in components/events/strings.ts). A release
  // compiled by the app before it sends the English sentence: the page reads that back to its
  // kind, so a translated page words it too, and leaves a sentence it does not know as it is.
  const store = [{ type: 'Event Store', name: 'Store', items: [{ name: 'Device', quantity: 1, price: 10, currency: 'Token', stock: '3', iconPath: null }] }];
  const note = (rewardNote: PageProps['rewardNote']) => /class="hint event-reward-note">([^<]*)</.exec(column(page({ rewardStores: store, rewardNote })))?.[1];
  assert.match(note({ kind: 'rerun' }) ?? '', /^First-clear rewards are once per account: a stage cleared in the original run gives none in the rerun\.$/);
  assert.match(note({ kind: 'cn' }) ?? '', /^Rewards marked CN use CN sources/);
  assert.match(note({ kind: 'original', event: 'Old Event' }) ?? '', /\(Old Event\) until this rerun/);
  const legacy = 'Missions, first clears and furniture are the original run\'s (Old Event) until this rerun\'s own are in the game data: a rerun repeats them. Its store is its own. First-clear rewards are once per account: a stage cleared before gives none again.';
  assert.match(note(legacy) ?? '', /\(Old Event\) until this rerun/);
  assert.equal(note('CN rewards · Global dates and rewards await confirmation'), 'CN rewards · Global rewards await confirmation');
  assert.equal(note(null), undefined);
});

test('Music is a section only on events with albums, after Operators and with direct Discover links', () => {
  const albums = [
    { id: '9369', cover: null, title: 'OST album', trackIds: ['msr:461108', 'msr:232216'] },
    { id: '0227', cover: null, title: 'EP album', operator: 'Clementia', trackIds: ['msr:953934'] },
  ];
  const banner = { bannerName: 'Test Pool #1' };
  assert.doesNotMatch(column(page(banner)), /event-section-(tab|panel)-music|music\/discover\?facet=/);
  const html = column(page({ ...banner, albums }));
  assert.match(html, /id="event-section-tab-banner"[^>]+aria-current="true".*id="event-section-tab-music"[^>]*>Music</);
  const [before, music] = html.split('id="event-section-panel-music"');
  assert.match(before, /id="event-section-panel-banner"/);
  assert.doesNotMatch(before, /music\/discover\?facet=/);
  assert.match(music, /data-event-section="music".*>Music<\/h3>/);
  assert.match(music, /Choose a track from OST album.*>OST album<.*Event OST.*href="\/music\/discover\?facet=album%3A9369"/);
  assert.match(music, /Play EP album.*>EP album<.*Operator EP.*Clementia.*href="\/music\/discover\?facet=album%3A0227"/);
});

test('Music alone has a heading and no empty hint or redundant jump navigation', () => {
  const html = column(page({ albums: [{ id: '9369', cover: null, title: 'OST album' }] }));
  assert.match(html, /id="event-section-panel-music".*>Music<\/h3>/);
  assert.doesNotMatch(html, /No banner|event-jump-nav/);
});
