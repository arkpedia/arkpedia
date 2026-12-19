import assert from 'node:assert/strict';
import test from 'node:test';
import { getBannerForEvent, type HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { currentPullBannerLinks, type EventRow, type EventRowView } from '@/lib/schedule/eventRows';
import { scheduleBannerSelection, scheduleSkin } from '@/lib/schedule/schedulePageData';
import { scheduleViewAt } from '@/lib/schedule/scheduleView';
import { type RegionalSchedules, regionalBanners, withLightRegionalTable } from '@/lib/time/regional';

const dateRange = '2026/11/01–2026/11/14';
const dates = { dateRange, note: null };
const event = { name: 'Event', year: 2026, global: dates, cn: dates, tw: dates, poster: null };
const start = Date.parse('2026-11-01T10:00:00Z');
const end = Date.parse('2026-11-14T10:00:00Z');
const row: EventRow = {
  name: event.name, dateRange, poster: null, start, end, isPredicted: false,
  featuredOperators: [], pullBanner: { name: 'Planner', end },
};
const legacy: EventRowView = {
  name: 'Old', dateRange, poster: null, isPredicted: false, isOngoing: true,
  featuredOperators: [], pullBannerName: 'Legacy',
};
const banner = (name: string, pull_type: HeadhuntingBanner['pull_type'], linked_event: string | null = null): HeadhuntingBanner => ({
  name, pull_type, linked_event, year: 2026, global_date: dateRange, cn_date: null, category: '', six_stars: ['A'], five_stars: [],
});

test('Schedule keeps exact links, standalone banners and every candidate for a same-day match in source order', () => {
  const catalogue = [
    banner('One', 'featured'), banner('Unused', 'standard'), banner('Linked', 'special', '[Side Story] Event'),
    banner('Standalone', 'joint'), banner('Two', 'limited'), banner('Row only', 'orienteering'),
  ];
  const props = {
    events: [event, { ...event, name: 'Calendar', bannerName: 'Standalone' }],
    eventRows: [row, { ...row, name: 'Separate', bannerName: 'Row only' }, legacy],
    pullBanners: Object.fromEntries(catalogue.map(({ name }) => [name.toLowerCase(), { name, end }])),
    __contentTables: { headhunting_banners: catalogue },
  };
  const { props: page } = scheduleBannerSelection(props);
  const selected = page.__contentTables.headhunting_banners;
  assert.deepEqual(selected, catalogue.filter(b => b.name !== 'Unused'));
  assert.equal(catalogue.length, 6);
  assert.equal(getBannerForEvent('Event', dateRange, selected)?.name, 'Linked');
  assert.equal(getBannerForEvent('Other', dateRange, selected), null, 'the same day has two potential matches');
  assert.equal(currentPullBannerLinks(page.pullBanners, undefined, end - 1).standalone, 'Standalone');
  assert.deepEqual(currentPullBannerLinks(page.pullBanners, undefined, end), {});
  assert.ok(!('unused' in page.pullBanners));
  assert.equal(page.eventRows, props.eventRows);
  assert.equal(page.events, props.events);
});

test('the same names preserve each server’s art, dates, independent planner close and legacy references', () => {
  const servers = ['en', 'jp', 'kr', 'cn'] as const;
  const catalogue = [banner('Candidate', 'featured'), banner('Other', 'kernel')];
  const regional: RegionalSchedules = { version: 1, servers: {} };
  for (const server of servers) {
    const window = {
      startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), timingSource: 'fixture',
      localName: server, poolId: server, art: { url: `/${server}.jpg`, sha1: 'art' },
    };
    regional.servers[server] = {
      sources: {}, events: { Event: window },
      banners: { Candidate: window, Other: window, Planner: { ...window, endAt: new Date(end - 5000).toISOString() }, Legacy: window },
    };
  }
  const props = {
    events: [event], eventRows: [row, legacy], pullBannerLinks: { legacy: 'Legacy' },
    __contentTables: { headhunting_banners: catalogue, 'regional-schedules': regional },
  };
  const { props: page, banners } = scheduleBannerSelection(props);
  const full = withLightRegionalTable(props).__contentTables['regional-schedules'];
  const sent = withLightRegionalTable(page, { banners }).__contentTables['regional-schedules'];
  for (const server of servers) {
    const before = full.servers[server]!, after = sent.servers[server]!;
    assert.deepEqual(after.events, before.events);
    assert.deepEqual(after.banners, { Candidate: before.banners!.Candidate, Planner: before.banners!.Planner, Legacy: before.banners!.Legacy });
    assert.deepEqual(regionalBanners(page.__contentTables.headhunting_banners, after, server), regionalBanners(catalogue, before, server).slice(0, 1));
    for (const now of [start - 1, start, end - 1, end]) {
      const source = { globalEvents: props.events, calendarRows: props.eventRows, externalEvents: [], server, now };
      assert.deepEqual(scheduleViewAt({ ...source, schedule: after }), scheduleViewAt({ ...source, schedule: before }));
    }
  }
  assert.deepEqual(page.pullBannerLinks, { legacy: 'Legacy' });
  assert.ok(regional.servers.jp!.banners!.Other);
  const old = { events: [event], eventRows: [legacy] };
  assert.deepEqual(scheduleBannerSelection(old), { props: old });
});

test('Schedule keeps the dialog, translation and Fashion Review fields after resolving artwork', () => {
  const detail = {
    name: 'Outfit', skinId: 'char_001@skin', model: 'Operator', series: 'Series', code: 'No. 01',
    image: '/still.webp', illustrator: 'Artist', description: 'Description', release: 'Event',
    howToObtain: '18 OP', fashionReviewDate: '2026/10/01', dynamic: '/animation', alternate: '/second',
  };
  const skin = { ...detail, seriesImage: '/logo.png', sourceRegion: 'cn', cnReleaseAt: 1, globalReleaseAt: 2, searchAliases: ['Former name'] };
  assert.deepEqual(scheduleSkin(skin), { ...detail, seriesImage: null });
  const still = scheduleSkin({ ...skin, dynamic: null, alternate: null });
  assert.equal(still.dynamic ?? null, null);
  assert.equal(still.alternate ?? null, null);
});
