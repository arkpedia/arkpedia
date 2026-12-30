import { computeSkinCountdowns, type SkinWindow } from '../../lib/skins/skinAvailability';
import { certificateMonths, greenCertificateIncome, certificatePulls } from '../../lib/pulls/incomeSettings';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { regionalBanners, regionalEvents, regionalPullBanners, regionalFreeRewards, currentRegionalFreeRewards, supplyOpen, regionalSkinWindows, withLightRegionalTable, type RegionalSchedule, type RegionalSchedules } from '../../lib/time/regional';
import { bannerFreePulls, type UpcomingBanner } from '../../lib/pulls/pulls';
import { availableBannerFreePulls, planBudgets } from '../../lib/pulls/plan';
import { parseBannerWindow } from '../../lib/gacha/realGachaBanners';
import { getCurrentlyAvailableChipClasses, getCurrentlyAvailableResources, getActiveReminders } from '../../lib/schedule/opsSchedules';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';

const time = { startAt: '2026-10-14T07:00:00.000Z', endAt: '2026-10-27T19:00:00.000Z', timingSource: 'https://www.arknights.jp/news/4805', status: 'announced' };
const banner: HeadhuntingBanner = { name: 'Limited', category: 'Limited', pull_type: 'limited', cn_date: null, global_date: '2026/10/14–2026/10/28', six_stars: ['A'], five_stars: [], year: 2026, linked_event: null,
  global_window: { ...time, startAt: '2026-10-14T15:00:00.000Z', endAt: '2026-10-28T11:00:00.000Z' } } satisfies HeadhuntingBanner;
const event: ScheduleEvent = { name: 'Event', poster: null, year: 2026, cn: { dateRange: null, note: null }, global: { dateRange: '2026/10/14–2026/10/28', note: null }, tw: { dateRange: null, note: null } } satisfies ScheduleEvent;
const schedule: RegionalSchedule = { sources: {}, banners: { Limited: { ...time, poolId: 'LIMITED_JP_42_0_1', ruleType: 'LIMITED', freeDaily: 14, freeTicket: 10 } }, events: { Event: { ...time, shopEndAt: '2026-11-03T19:00:00.000Z' } }, weekly: { weekly_1: [1, 4, 5, 7], weekly_2: [1, 2, 5, 6], weekly_3: [3, 4, 6, 7], weekly_4: [2, 3, 6, 7] } };

test("JP and KR use their own exclusive banner close and keep event forecasts separate", () => {
  for (const server of ['jp', 'kr'] as const) {
    const [selected] = regionalBanners([banner], schedule, server);
    assert.equal(parseBannerWindow(selected)?.end.toISOString(), time.endAt);
    assert.equal(selected.timingServer, server);
    const [fallback] = regionalBanners([banner], undefined, server);
    assert.equal(parseBannerWindow(fallback), null);
    assert.deepEqual(fallback.six_stars, []);
    assert.equal(fallback.lineupSource, 'pending');
    assert.equal(selected.lineupSource, 'pending', 'a date alone cannot confirm operators');
    assert.deepEqual(regionalEvents([event], undefined, server)[0].global, {
      dateRange: event.global.dateRange, note: `Estimated from Global's dates; ${server.toUpperCase()} schedule not announced`, releaseTiming: 'global-fallback',
    });
    const local = regionalEvents([event], schedule, server)[0].global;
    assert.equal(local.releaseTiming, 'confirmed');
    assert.equal(local.shopEndAt, '2026-11-03T19:00:00.000Z');
  }
  assert.deepEqual(regionalBanners([banner], undefined, 'en'), [banner]);
});

test("Global's own outfit sales join its windows, and a server without a sale keeps Global's", () => {
  // The sales are read out of each client's notices in arkpedia-data's importer
  // (scripts/tests/test-regional-schedules.ts); the site only files them by server.
  const sale = { event: 'Store', kind: 'shop', label: 'New outfits', startAt: time.startAt, endAt: time.endAt,
    skinIds: ['A / Sale'], newRelease: true } as unknown as Parameters<typeof regionalSkinWindows>[0][number];
  assert.deepEqual(regionalSkinWindows([], { ...schedule, skinWindows: [sale] }, 'en'), [sale]);
  assert.deepEqual(regionalSkinWindows([sale], undefined, 'kr'), [{ ...sale }]);
  assert.deepEqual(regionalSkinWindows([], undefined, 'kr'), []);
});

test('daily rotations and force-open campaigns use the selected reset day, including Saturday sniper chips', () => {
  const now = Date.parse('2026-10-16T19:00:00Z'); // Saturday reset in JP/KR, Friday on EN.
  assert.equal(supplyOpen('weekly_2', now - 1, schedule, 'jp'), true); // Friday
  assert.equal(supplyOpen('weekly_2', now, schedule, 'jp'), true); // Saturday
  assert.equal(supplyOpen('weekly_2', Date.parse('2026-10-17T19:00Z'), schedule, 'jp'), false); // Sunday
  assert.ok(getCurrentlyAvailableChipClasses(new Date(now), 'jp', schedule).includes('Sniper'));
  const forced = { ...schedule, forceOpen: [{ ...time, contentIds: ['weekly_1'] }] };
  assert.equal(supplyOpen('weekly_1', now, schedule, 'jp'), false);
  assert.equal(supplyOpen('weekly_1', now, forced, 'jp'), true);
  assert.equal(supplyOpen('weekly_1', Date.parse(time.endAt), forced, 'jp', 'Saturday'), false);
});

test('regional free banner pulls reset on JP/KR 04:00 and retain manual budget inputs', () => {
  const reward = { name: 'Limited', poolId: 'LIMITED_73_0_1', event: null, start: '2026-10-14', end: '2026-10-28', freeDaily: 14, freeTicket: 10, aliases: [], sixStars: ['A'] } as unknown as UpcomingBanner;
  const [regional] = regionalPullBanners([reward], schedule, 'jp');
  assert.equal(regional.poolId, 'LIMITED_JP_42_0_1');
  assert.equal(bannerFreePulls(regional, new Date('2026-10-14T18:59:59Z')), 11);
  assert.equal(bannerFreePulls(regional, new Date('2026-10-14T19:00:00Z')), 12);
  assert.equal(availableBannerFreePulls(regional, new Date(time.endAt), new Date(time.endAt)), 0);
  const goal = { banner: 'Limited', pulls: 80, spendOn: '2026-10-28', targets: [{ name: 'A', copies: 2 }] };
  const before = structuredClone(goal);
  const [row] = planBudgets([goal], [regional], new Date(time.endAt), () => 100);
  assert.equal(row.expired, true);assert.equal(row.paid, 0);assert.deepEqual(goal, before);
});

test("timed regional reward claims keep stable IDs and manual claims; a gift without a regional window keeps Global's", () => {
  const rewards = [{ id: 'free:act:1', startAt: 1, endAt: 2 }, { id: 'permanent' }, { id: 'free:announcement:unknown', startAt: 1, endAt: 2 }];
  const selected = regionalFreeRewards(rewards, { ...schedule, rewardWindows: { 'free:act:1': time } }, 'kr');
  assert.deepEqual(selected.map(r => r.id), ['free:act:1', 'permanent', 'free:announcement:unknown']);
  assert.equal(selected[0].endAt, Date.parse(time.endAt));assert.equal(rewards[0].endAt, 2);
  assert.deepEqual(selected[2], rewards[2], "Global's own window");
});

test('server filtering retains rewards that close after Global in either regional client', () => {
  const now = Date.parse('2026-10-28T12:00:00Z');
  const rewards = [{ id: 'free:jp', endAt: now - 1 }, { id: 'free:kr', endAt: now - 1 }, { id: 'expired', endAt: now - 1 }, { id: 'permanent' }];
  const before = structuredClone(rewards);
  const window = { ...time, endAt: new Date(now + 60_000).toISOString() };
  const tables = { version: 1 as const, servers: { jp: { sources: {}, rewardWindows: { 'free:jp': window } }, kr: { sources: {}, rewardWindows: { 'free:kr': window } } } };
  const current = currentRegionalFreeRewards(rewards, tables, now);
  assert.deepEqual(current.map(reward => reward.id), ['free:jp', 'free:kr', 'permanent']);
  // Global's list on each server, each reward on that server's window where it has one.
  const jp = regionalFreeRewards(current, tables.servers.jp, 'jp'), kr = regionalFreeRewards(current, tables.servers.kr, 'kr');
  assert.deepEqual(jp.map(reward => reward.id), ['free:jp', 'free:kr', 'permanent']);
  assert.deepEqual(kr.map(reward => reward.id), ['free:jp', 'free:kr', 'permanent']);
  assert.deepEqual(jp.map(reward => reward.endAt! > now), [true, false, false]);
  assert.deepEqual(kr.map(reward => reward.endAt! > now), [false, true, false]);
  assert.deepEqual(currentRegionalFreeRewards(rewards, tables, now + 60_000).map(reward => reward.id), ['permanent']);
  assert.deepEqual(currentRegionalFreeRewards(rewards, undefined, now).map(reward => reward.id), ['permanent']);
  assert.deepEqual(rewards, before);
});

test('Reward Tracker keeps scheduled and region-only rewards across server switches without editing the shared table', () => {
  const now = Date.parse('2026-11-01T00:00:00Z');
  const future = { ...time, startAt: '2026-12-01T00:00:00Z', endAt: '2026-12-16T00:00:00Z' };
  const rewards = [{ id: 'past', endAt: now }, { id: 'later', startAt: now + 1 }, { id: 'still-open', endAt: now - 1 }, { id: 'permanent' }];
  const table: RegionalSchedules = { version: 1, servers: {
    en: { sources: {}, rewardWindows: { past: time, 'still-open': time } },
    jp: { sources: {}, rewardWindows: { later: future, past: time } },
    kr: { sources: {} },
    cn: { sources: {}, rewardWindows: { 'still-open': { ...time, endAt: future.endAt } } },
  } };
  const original = structuredClone(table);
  const current = currentRegionalFreeRewards(rewards, table, now);
  assert.deepEqual(current.map(r => r.id), ['later', 'still-open', 'permanent']);
  const props = { __contentTables: { 'regional-schedules': table, other: 123 } };
  const light = withLightRegionalTable(props, { rewardIds: current.map(r => r.id) });
  const sent = light.__contentTables['regional-schedules'];
  assert.equal(light.__contentTables.other, 123);
  assert.deepEqual(Object.keys(sent.servers.en!.rewardWindows!), ['still-open']);
  assert.equal(sent.servers.kr!.rewardWindows, undefined);
  assert.ok(!JSON.stringify(sent).includes('timingSource'));
  for (const server of ['en', 'jp', 'kr', 'cn'] as const) {
    assert.deepEqual(regionalFreeRewards(current, sent.servers[server], server), regionalFreeRewards(current, table.servers[server], server));
  }
  assert.deepEqual(table, original);
});

test('SSS reminders use the selected client season and never a Global reward-cycle anchor for JP/KR', () => {
  const now = new Date('2026-10-15T18:00:00Z');
  const source = { ...schedule, sss: [{ id: 'season', number: 10, name: 'Season', start: Date.parse('2026-06-15T19:00Z') / 1000, end: Date.parse('2026-10-15T19:00Z') / 1000, contentIds: [], replicated: [] }] };
  const legacy = { version: 1 as const, cycleEnd: '2026-08-17T11:00:00Z', periodDays: 28 };
  assert.match(getActiveReminders(now, legacy, 'en', source).find(row => row.id === 'sss')!.text, /SSS season ends in 1 hour/);
  const fallback = { ...legacy, cycleEnd: '2026-10-15T19:00:00Z' };
  assert.equal(getActiveReminders(now, fallback, 'en', { ...source, sss: [] }).some(row => row.id === 'sss'), false);
  assert.equal(getActiveReminders(now, fallback, 'en').some(row => row.id === 'sss'), true);
  assert.match(getActiveReminders(now, legacy, 'jp', source).find(row => row.id === 'sss')!.text, /SSS season ends in 1 hour/);
  assert.equal(getActiveReminders(new Date('2026-10-15T19:00Z'), legacy, 'jp', source).some(row => row.id === 'sss'), false);
  assert.equal(getActiveReminders(now, legacy, 'kr').some(row => row.id === 'sss'), false);
});


test('monthly shops cross the account reset at 04:00, not regional midnight', () => {
  for (const server of ['jp', 'kr'] as const) {
    const beforeMidnight = new Date('2026-10-31T14:59:59Z');
    const midnight = new Date('2026-10-31T15:00:00Z');
    const beforeReset = new Date('2026-10-31T18:59:59Z');
    const reset = new Date('2026-10-31T19:00:00Z');
    assert.deepEqual(certificateMonths(beforeMidnight, midnight, server), ['2026-10']);
    assert.equal(greenCertificateIncome(beforeMidnight, beforeReset, true, server).months, 0);
    assert.equal(greenCertificateIncome(beforeReset, reset, true, server).months, 1);
    assert.equal(certificatePulls(beforeReset, reset, 516, true, undefined, server), 76);
    assert.deepEqual(certificateMonths(beforeReset, reset, 'en'), ['2026-10']);
  }
});


test('official shop corrections replace older windows without reviving a closed sale', () => {
  const old: SkinWindow = { event: 'Event', kind: 'shop', label: 'Outfits', newRelease: true, source: 'https://www.arknights.global/news/5045',
    startAt: '2026-11-05T15:00:00Z', endAt: '2026-11-20T11:00:00Z', skinIds: ['A / Outfit', 'B / Other'] };
  const corrected: SkinWindow = { ...old, startAt: '2026-11-05T17:00:00Z', endAt: '2026-11-19T11:00:00Z', skinIds: ['A / Outfit'] };
  const next: SkinWindow = { ...old, source: 'https://www.arknights.global/news/9999', startAt: '2026-11-30T15:00:00Z', endAt: '2026-12-14T11:00:00Z', skinIds: ['A / Outfit'] };
  const selected = regionalSkinWindows([old, next], { sources: {}, skinWindows: [corrected] }, 'en');
  assert.equal(selected.filter(w => w.skinIds.includes('A / Outfit')).length, 2, 'the corrected sale and the distinct later reissue');
  assert.equal(computeSkinCountdowns(new Date('2026-11-05T16:00:00Z'), selected).get('A / Outfit')?.live, false);
  assert.equal(computeSkinCountdowns(new Date('2026-11-05T17:00:00Z'), selected).get('A / Outfit')?.live, true);
  assert.equal(computeSkinCountdowns(new Date('2026-11-19T11:00:00Z'), selected).get('A / Outfit')?.live, false, 'a stale confirmation cannot extend the shop');
  assert.equal(computeSkinCountdowns(new Date('2026-11-05T16:00:00Z'), selected).get('B / Other')?.live, true, 'unrelated stock is preserved');
});

test('ticker reminders report Chips Available, Resources Available (with regional forceOpen), and All Resource stages are open', () => {
  const sssCycle = { version: 1 as const, cycleEnd: '2026-08-17T11:00:00Z', periodDays: 28 };
  const monday = new Date('2026-10-19T12:00:00Z'); // Monday EN reset window
  const mondayReminders = getActiveReminders(monday, sssCycle, 'en');
  assert.equal(mondayReminders.find((r) => r.id === 'chips')?.text, 'Chips Available: Medic, Defender, Caster, Sniper');
  assert.equal(mondayReminders.find((r) => r.id === 'resources')?.text, 'Resources Available: EXP, Building Materials, Purchase Certificates');
  assert.equal(mondayReminders.some((r) => r.id === 'allResources'), false);

  const tuesday = new Date('2026-10-20T12:00:00Z'); // Tuesday EN reset window
  const tuesdayReminders = getActiveReminders(tuesday, sssCycle, 'en');
  assert.equal(tuesdayReminders.find((r) => r.id === 'resources')?.text, 'Resources Available: LMD, EXP, Skill Summaries');

  const wednesday = new Date('2026-10-21T12:00:00Z'); // Wednesday EN reset window: Vanguard, Supporter, Guard, Specialist
  const wednesdayChips = getActiveReminders(wednesday, sssCycle, 'en').find((r) => r.id === 'chips');
  assert.equal(wednesdayChips?.text, 'Chips Available: Vanguard, Supporter, Guard, Specialist');
  assert.deepEqual(wednesdayChips?.say, { kind: 'chips', classes: ['Vanguard', 'Supporter', 'Guard', 'Specialist'] });

  const fullSchedule: RegionalSchedule = {
    sources: {},
    weekly: {
      weekly_1: [1, 4, 5, 7], weekly_2: [1, 2, 5, 6], weekly_3: [3, 4, 6, 7], weekly_4: [2, 3, 6, 7],
      weekly_5: [1, 4, 6, 7], weekly_6: [2, 3, 5, 7], weekly_7: [1, 2, 3, 4, 5, 6, 7], weekly_8: [1, 3, 5, 6], weekly_9: [2, 4, 6, 7],
    },
    forceOpen: [{
      startAt: '2026-10-18T19:00:00.000Z',
      endAt: '2026-10-21T19:00:00.000Z',
      timingSource: 'https://www.arknights.jp/news/test',
      contentIds: ['weekly_1', 'weekly_2', 'weekly_3', 'weekly_4', 'weekly_5', 'weekly_6', 'weekly_7', 'weekly_8', 'weekly_9'],
    }],
  };
  assert.deepEqual(
    getCurrentlyAvailableResources(new Date('2026-10-19T00:00:00Z'), 'jp', { ...fullSchedule, forceOpen: undefined }).map((r) => r.key),
    ['exp', 'buildingMaterials', 'purchaseCertificates'],
  );
  const allOpen = getActiveReminders(new Date('2026-10-19T00:00:00Z'), sssCycle, 'jp', fullSchedule);
  assert.deepEqual(allOpen.find((r) => r.id === 'allResources'), {
    id: 'allResources',
    text: 'All Resource stages are open',
    say: { kind: 'allResources' },
  });
  assert.equal(allOpen.some((r) => r.id === 'chips'), false);
  assert.equal(allOpen.some((r) => r.id === 'resources'), false);
});
