import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { getCanonicalSchedule } from '../../lib/schedule/canonicalServer';
import { bannerDates, resolveBannerEvidence, resolveEventEvidence } from '../../lib/schedule/canonical';
import { getGlobalEvidence } from '../../lib/schedule/globalEvidenceServer';
import { resolveReleasedSchedule } from '../../lib/schedule/releasedServer';
import { getPullSchedule } from '../../lib/pulls/schedule';
import { bannerTimingParts } from '../../lib/gacha/bannerTimingLabel';
import { parseBannerWindow } from '../../lib/gacha/realGachaBanners';
import { pollBanners } from '../../lib/polls/pull-poll';
import { alignPollWindows } from '../../lib/polls/pull-poll-catalogue';
import { sourcedTiming } from '../../lib/time/releaseTiming';
import { currentEventRows } from '../../lib/schedule/eventRows';

test('reader pages do not bypass the shared schedule by importing raw tables or computing banner projections', () => {
  const allowed = new Set([
    'lib/events/loadEventsData.ts', 'lib/gacha/headhuntingBannerData.ts',
    'lib/schedule/canonical.ts', 'lib/schedule/canonicalServer.ts',
    'lib/content/shippedTable.ts', 'lib/content/dataDialogTables.ts', // file list and pool names only
    'lib/dashboard/publishedCampaignEvents.ts', // includes undated records for the admin editor
  ]);
  const direct = /['"][^'"]*(?:headhunting_banners|events_\d{4})\.json['"]|\b(?:getAllHeadhuntingBanners|getBannersSortedByDate|resolveBannerEventWindow|estimateBannerFromCn|resolveGachaSimulatorBanners|resolvePullBannerWindows)\s*\(/;
  const invalid: string[] = [];
  for (const dir of ['lib', 'components', 'pages']) {
    for (const relative of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      const file = join(dir, relative).replaceAll('\\', '/');
      if (allowed.has(file) || !/\.[cm]?[jt]sx?$/.test(file)) continue;
      const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      // The old simulator export lacks announced operators. Its read-only
      // fallback reads notice metadata from the same verified release.
      const inspected = file === 'lib/gacha/announcementServer.ts'
        ? source.replace("readReleaseSource('headhunting_banners.json', 2_000_000)", '') : source;
      if (direct.test(inspected)) invalid.push(file);
    }
  }
  assert.deepEqual(invalid, []);
});

test('EN notices and client windows reach the same simulator, planner, poll and event calendar', () => {
  const { events, calendar, banners } = getCanonicalSchedule();
  const en = getGlobalEvidence()!;
  const planned = getPullSchedule();
  assert.ok(en?.banners && en?.events);
  const plans = new Map(planned.map(b => [b.name, b]));
  for (const [name, evidence] of Object.entries(en.banners)) {
    const banner = banners.find(row => row.name === name);
    if (!banner || !banner.globalPoolId || banner.globalPoolId !== evidence.poolId || evidence.approximate) continue;
    const window = parseBannerWindow(banner)!;
    const row = plans.get(name)!;
    assert.equal(bannerTimingParts(banner).kind, row.releaseTiming, name);
    assert.equal(window.start.toISOString(), row.startAt, name);
    assert.equal(window.end.toISOString(), row.endAt, name);
    if (row.releaseTiming === 'confirmed' && sourcedTiming(evidence) === 'datamined') continue;
    assert.equal(row.releaseTiming, sourcedTiming(evidence), name);
    assert.equal(+window.start, Date.parse(evidence.startAt), name);
    assert.equal(+window.end, Date.parse(evidence.endAt), name);
  }
  for (const poll of pollBanners(planned, banners)) {
    const row = plans.get(poll.name)!;
    assert.equal(poll.endAt, row.endAt, row.name);
    assert.equal(poll.releaseTiming, row.releaseTiming, row.name);
  }
  for (const [name, evidence] of Object.entries(en.events)) {
    const event = events.find(row => row.name === name);
    if (!event || event.modeId || (event.activityId && evidence.activityId && event.activityId !== evidence.activityId)) continue;
    const listing = calendar.find(row => row.name === name)!;
    if (listing.releaseTiming === 'confirmed' && sourcedTiming(evidence) === 'datamined') continue;
    assert.equal(listing.releaseTiming, sourcedTiming(evidence), name);
    assert.equal(+listing.start, Date.parse(evidence.startAt), name);
    assert.equal(+listing.end, Date.parse(evidence.endAt), name);
  }
});

test('same-release evidence replaces estimates without changing votes, local pools, other runs or corrected announcements', () => {
  const { events, banners } = getCanonicalSchedule();
  const banner = { ...banners.find(b => b.global_date_estimated && b.linked_event && b.six_stars.length)!,
    globalPoolId: 'pool', global_date: '2027/03/01–2027/03/15', global_date_estimated: true };
  const event = { ...events.find(e => e.name === banner.linked_event)!, activityId: 'event',
    global: { dateRange: '2027/03/01–2027/03/15', note: 'estimated' } };
  const window = { startAt: '2027-03-02T15:00:00Z', endAt: '2027-03-16T11:00:00Z', timingSource: 'client', status: 'datamined' };
  const en = { sources: {}, banners: { [banner.name]: { ...window, poolId: 'pool' } }, events: { [event.name]: { ...window, activityId: 'event' } } };
  const [planned] = getPullSchedule([banner], [event]);
  const cards = pollBanners([planned], [banner]);
  assert.equal(cards.length, 1);
  const resolved = resolveReleasedSchedule({ events: [event], eventRows: [{ name: event.name, poster: null,
    isPredicted: true, dateRange: event.global.dateRange, start: 0, end: 1, pullBanner: null, featuredOperators: [] }],
    __contentTables: { headhunting_banners: [banner], 'regional-schedules': { version: 1, servers: { en } } },
  }, [planned]);
  const [poll] = alignPollWindows(cards, resolved.scheduledBanners);
  assert.equal(poll.id, cards[0].id);
  assert.equal(poll.operators, cards[0].operators);
  assert.equal(poll.releaseTiming, 'datamined');
  assert.equal(poll.endAt, new Date(window.endAt).toISOString());
  assert.equal(bannerDates(resolved.banners[0])?.endAt, poll.endAt);
  assert.equal(resolved.eventRows[0].end, Date.parse(window.endAt));
  assert.equal(resolved.eventRows[0].releaseTiming, 'datamined');
  assert.equal(resolved.eventRows[0].isPredicted, false);
  const now = Date.parse(window.startAt);
  assert.equal(currentEventRows(resolved.eventRows, now)[0].isOngoing, true);
  assert.equal(currentEventRows([{ ...resolved.eventRows[0], isPredicted: true, releaseTiming: 'estimated' }], now)[0].isOngoing, false);
  assert.equal(banner.global_date, '2027/03/01–2027/03/15');
  const corrected = { ...banner, globalScheduleStatus: 'announced' as const, global_date_estimated: false,
    global_window: { ...window, endAt: '2027-03-17T11:00:00Z', timingSource: 'notice' } };
  for (const protectedBanner of [corrected, { ...banner, globalPoolId: 'different' }, { ...banner, timingServer: 'jp' as const }]) {
    assert.equal(resolveBannerEvidence(protectedBanner, en), protectedBanner);
  }
  for (const protectedEvent of [{ ...event, modeId: 'permanent' }, { ...event, activityId: 'different' },
    { ...event, global: { ...event.global, ...corrected.global_window, status: 'announced' } }]) {
    assert.equal(resolveEventEvidence([protectedEvent], en)[0], protectedEvent);
  }
});
