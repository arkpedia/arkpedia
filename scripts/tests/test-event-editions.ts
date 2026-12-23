import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSkinMatching, getSkinsForEvent } from '../../lib/schedule/scheduleSkinMatch';
import { eventSkins, isNonShopReward } from '../../lib/events/eventSkins';
import { getAllEvents } from '../../lib/schedule/schedule';
import { getAllSkins } from '../../lib/skins/skins';
import { loadAllEventYears } from '../../lib/events/loadEventsData';
import { skinKey } from '../../lib/skins/skinAvailability';
import confirmed from '../../data/skin-availability-windows.json';
import rotations from '../../data/skin-shop-rotations.json';
import eventStores from '../../data/event-stores.json';
import eventRewards from '../../data/event-rewards.json';
import { findEventSkinReleaseIssues } from '../content/event-skin-invariants.mjs';
import { currentEventRows, type EventRow } from '../../lib/schedule/eventRows';
import { permanentEventListing, modeDetails } from '../../lib/events/modeDetails';
import type { Skin } from '../../lib/skins/skinTypes';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';
const original = '[Side Story] A Story', rerun = '[Rerun] A Story Rerun';
const skin = (name: string, release: string) => ({ name, model: 'Operator', release } as Skin);
const skins = [skin('Original login', original), skin('Original shop', original), skin('Rerun debut', rerun)];
const names = [original, rerun];
test('reruns never inherit original debut or login outfits, including a tag-only rerun', () => {
  assert.deepEqual(getSkinsForEvent(rerun, skins, names).map(s => s.name), ['Rerun debut']);
  assert.deepEqual(getSkinsForEvent('[Rerun] A Story', skins, names).map(s => s.name), ['Rerun debut']);
  assert.deepEqual(getSkinsForEvent(original, skins, names).map(s => s.name), ['Original login', 'Original shop']);
});
test('the run inventory includes explicit reissues, without importing its original login or Fashion Review', () => {
  const result = eventSkins(rerun, skins, names, { confirmed: { entries: [] }, rotations: { entries: [{ event: rerun, eventStart: '2026-05-22', rotations: [
    { label: 'Outfit shop', start: '2026-05-22', end: '2026-06-05', new: ['Operator / Rerun debut'], returning: ['Operator / Original shop'] },
    { label: 'Fashion Review', start: '2026-05-22', end: '2026-06-05', new: [], returning: ['Operator / Original login'] },
  ] }] } });
  assert.deepEqual(result.map(s => s.name), ['Original shop', 'Rerun debut']);
});
test('an elapsed unconfirmed banner forecast becomes undated and cannot be live or reserve planner pulls', () => {
  const row: EventRow = { name: 'Orienteering #7', bannerName: 'Orienteering #7', poster: null, dateRange: '2026/10/18–2026/11/01', isPredicted: true, start: 100, end: 200, featuredOperators: [], pullBanner: { name: 'Pool', end: 200 } };
  assert.equal(currentEventRows([row], 99)[0].isPredicted, true);
  for (const now of [100, 201]) assert.deepEqual(currentEventRows([row], now).map(r => [r.dateRange, r.isOngoing, r.pullBannerName]), [['Global date unannounced', false, null]]);
  assert.equal(currentEventRows([{ ...row, isPredicted: false }], 101)[0].isOngoing, true);
});
test('a permanent launch has an accessible detail listing without a fictitious close', () => {
  const event = { name: '[Reclamation Algorithm] Relaunch Anchor', modeId: 'sandbox_2', poster: null, year: 2026, global: { releaseDate: '2026/10/28', note: 'ESTIMATED' }, cn: { releaseDate: '2026/05/15' } } as ScheduleEvent;
  const result = permanentEventListing(event)!;
  assert.equal(+result.start, +result.end);
  assert.equal(result.dateRange, '2026/10/28');
  assert.equal(modeDetails(event.name)?.source, 'https://www.arknights.global/news/4980');
});

test('a published mode guide supersedes the bundled snapshot, which still fills missing guides', () => {
  const name = '[Reclamation Algorithm] Relaunch Anchor';
  const bundled = modeDetails(name)!;
  const released = { ...bundled, source: 'https://www.arknights.global/news/9999', description: ['Updated guide'] };
  assert.equal(modeDetails(name, released), released);
  assert.equal(modeDetails(name, null), bundled);
});

test('a complete Global inventory supersedes CN rotations for the same run', () => {
  const result = eventSkins(rerun, skins, names, { confirmed: { entries: [{ event: rerun, kind: 'shop', label: 'Outfits', startAt: '2026-01-01T00:00:00Z', endAt: '2026-01-15T00:00:00Z', skinIds: ['Operator / Rerun debut'], inventoryComplete: true }] }, rotations: { entries: [{ event: rerun, eventStart: '2026-01-01', rotations: [{ label: 'Shop', start: '2026-01-01', end: '2026-01-15', new: [], returning: ['Operator / Original shop'] }] }] } });
  assert.deepEqual(result.map(s => s.name), ['Rerun debut']);
});

test('shop rotations and complete shop confirmations preserve non-shop event reward skins while governing Outfit Store debuts', () => {
  const ccb = 'Contingency Contract Obliteration';
  const reward = { name: 'Unseen Terrain', model: 'Scene', release: `[CN] ${ccb}`, howToObtain: 'Crystallization Sanctuary ( 2000 Crystal Contract Bounty )' } as Skin;
  const returning = { name: 'I Am the Tides', model: 'Gladiia', release: 'Earlier Event', howToObtain: 'Outfit Store ( 18 Originite Prime )' } as Skin;
  const omittedShop = { name: 'Moved Elsewhere', model: 'Brigid', release: ccb, howToObtain: 'Outfit Store ( 18 Originite Prime )' } as Skin;
  const catalogue = [returning, omittedShop, reward];
  const rotations = { entries: [{ event: ccb, eventStart: '2026-06-26', rotations: [
    { label: 'Outfit shop', start: '2026-06-26', end: '2026-07-10', new: [], returning: ['Gladiia / I Am the Tides'] },
  ] }] };

  // CN shop rotation includes returning OP outfits and keeps the CCB reward skin, without re-adding an omitted Outfit Store debut.
  const fromRotations = eventSkins(ccb, catalogue, [ccb], { confirmed: { entries: [] }, rotations });
  assert.deepEqual(fromRotations.map(s => `${s.model} / ${s.name}`), ['Gladiia / I Am the Tides', 'Scene / Unseen Terrain']);

  // Exhaustive Global shop confirmation supersedes CN rotations and omits unconfirmed Outfit Store debuts, while still keeping the reward skin.
  const fromCompleteShop = eventSkins(ccb, catalogue, [ccb], {
    confirmed: { entries: [{ event: ccb, kind: 'shop', label: 'Returning outfits', startAt: '2026-12-10T15:00:00Z', endAt: '2026-12-24T11:00:00Z', skinIds: ['Gladiia / I Am the Tides'], inventoryComplete: true }] },
    rotations,
  });
  assert.deepEqual(fromCompleteShop.map(s => `${s.model} / ${s.name}`), ['Gladiia / I Am the Tides', 'Scene / Unseen Terrain']);

  // Exhaustive reward confirmation governs non-shop debuts without suppressing shop rotations.
  const fromCompleteReward = eventSkins(ccb, catalogue, [ccb], {
    confirmed: { entries: [{ event: ccb, kind: 'reward', label: 'Event reward', startAt: '2026-12-10T15:00:00Z', endAt: '2026-12-24T11:00:00Z', skinIds: [], inventoryComplete: true }] },
    rotations,
  });
  assert.deepEqual(fromCompleteReward.map(s => `${s.model} / ${s.name}`), ['Gladiia / I Am the Tides']);
});

test('eventShopInventory keeps non-shop reward skins alongside OP shop blocks without classifying them as shop items', async () => {
  const { eventShopInventory } = await import('../../lib/events/eventShopInventory');
  const ccb = 'Contingency Contract Obliteration';
  const reward = { name: 'Unseen Terrain', model: 'Scene', release: `[CN] ${ccb}`, howToObtain: 'Crystallization Sanctuary ( 2000 Crystal Contract Bounty )' } as Skin;
  const returning = { name: 'I Am the Tides', model: 'Gladiia', release: 'Earlier Event', howToObtain: 'Outfit Store ( 18 Originite Prime )' } as Skin;
  const result = eventShopInventory(ccb, [returning, reward], [returning, reward], {
    catalogue: [{ id: 'Gladiia / I Am the Tides', name: 'I Am the Tides', operator: 'Gladiia', op: 18, howToObtain: 'Outfit Store ( 18 Originite Prime )', image: null, series: 'Vitafield' }],
    collections: [{ id: `${ccb} / 2026-12-10 / Outfit shop`, name: `${ccb} · Returning outfits`, start: '2026-12-10', end: '2026-12-24', estimated: true, skinIds: ['Gladiia / I Am the Tides'], featuredIds: [] }],
  });
  assert.deepEqual(result.shops.flatMap(s => s.skinIds), ['Gladiia / I Am the Tides']);
  assert.deepEqual(result.skins.map(s => `${s.model} / ${s.name}`), ['Gladiia / I Am the Tides', 'Scene / Unseen Terrain']);
});

test('a withdrawn forecast cannot be regenerated from its CN date', async () => {
  const { estimateBannerFromCn } = await import('../../lib/gacha/bannerSchedule');
  const { bannerScheduleEvents } = await import('../../lib/schedule/bannerEvents');
  const banner = { name: 'Orienteering #7', pull_type: 'orienteering', global_date: null, cn_date: '2026/05/15–2026/05/29', globalForecastWithdrawn: true };
  assert.equal(estimateBannerFromCn(banner, 175).global_date, null);
  assert.equal(bannerScheduleEvents([banner as never])[0].global.dateRange, null);
});

test('wiki enrichment cannot revive a withdrawn Global forecast', async () => {
  const { estimateBannerFromCn, globalBannerPreview } = await import('../../lib/gacha/bannerSchedule');
  const banner = { pull_type: 'orienteering', globalLineupPending: true, global_date: '2026/10/18–2026/11/01', cn_date: '2026/05/15–2026/05/29', globalForecastWithdrawn: true };
  assert.equal(estimateBannerFromCn(banner, 175).global_date, null);
  assert.equal(globalBannerPreview(banner).global_date, null);
});

test('withdrawn forecasts never label CN dates as an estimated Global window', async () => {
  const { bannerTimingLabel } = await import('../../lib/gacha/bannerTimingLabel');
  assert.equal(bannerTimingLabel({ globalForecastWithdrawn: true, global_date_estimated: true, global_date: null, cn_date: '2026/05/15–2026/05/29' } as never), 'Global date unannounced');
});

test('assertSkinMatching rejects shop/sanctuary release names and unmatched Crystallization Sanctuary skins', () => {
  const ccb = 'Contingency Contract Obliteration';
  assert.throws(
    () => assertSkinMatching([ccb], [
      { name: 'Unseen Terrain', model: 'Scene', release: 'Crystallization Sanctuary', howToObtain: 'Crystallization Sanctuary' } as Skin,
    ]),
    /Scene \/ Unseen Terrain: release "Crystallization Sanctuary" names a store or sanctuary/,
  );
  assert.throws(
    () => assertSkinMatching([ccb], [
      { name: 'Shop Outfit', model: 'Gladiia', release: 'Outfit Store', howToObtain: 'Outfit Store ( 18 Originite Prime )' } as Skin,
    ]),
    /Gladiia \/ Shop Outfit: release "Outfit Store" names a store or sanctuary/,
  );
  assert.throws(
    () => assertSkinMatching(['[Side Story] Other Event'], [
      { name: 'Unseen Terrain', model: 'Scene', release: '[Side Story] Other Event', howToObtain: 'Crystallization Sanctuary ( 2000 Crystal Contract Bounty )' } as Skin,
    ]),
    /does not match any Contingency Contract event/,
  );
  assert.doesNotThrow(() => assertSkinMatching([ccb], [
    { name: 'Unseen Terrain', model: 'Scene', release: `[CN] ${ccb}`, howToObtain: 'Crystallization Sanctuary ( 2000 Crystal Contract Bounty )' } as Skin,
  ]));
});

test('isNonShopReward distinguishes non-shop event rewards from Outfit Store skins and blanks', () => {
  assert.equal(isNonShopReward({ howToObtain: 'Crystallization Sanctuary ( 2000 Crystal Contract Bounty )' }), true);
  assert.equal(isNonShopReward({ howToObtain: 'Outfit Store ( 18 Originite Prime )' }), false);
  assert.equal(isNonShopReward({ howToObtain: '' }), false);
  assert.equal(isNonShopReward({ howToObtain: null }), false);
});

test('hydrated dataset preserves every non-shop debut skin and event reward skin across schedule and eventSkins', () => {
  const allSkins = getAllSkins();
  const rawEvents = loadAllEventYears() as ScheduleEvent[];
  const scheduleEvents = getAllEvents();
  const allEventNames = rawEvents.map(event => event.name);

  assert.doesNotThrow(() => assertSkinMatching(allEventNames, allSkins));

  const eventPages = new Map(
    rawEvents.map(event => [
      event.name,
      {
        path: `events/${event.name}`,
        skins: eventSkins(event.name, allSkins, allEventNames, { confirmed, rotations }),
      },
    ]),
  );
  assert.deepEqual(
    findEventSkinReleaseIssues({
      skins: allSkins,
      events: rawEvents,
      eventStores,
      eventRewards,
      confirmedWindows: confirmed,
      scheduleEvents,
      eventPages,
    }),
    [],
  );

  // Explicit spot-check on the regression that motivated these guardrails.
  const ccb = 'Contingency Contract Obliteration';
  const ccbSkins = eventPages.get(ccb)?.skins.map(skinKey) ?? [];
  assert.ok(ccbSkins.includes('Scene / Unseen Terrain'), `Expected Scene / Unseen Terrain in ${ccb} eventSkins`);
  const ccbSchedule = scheduleEvents.find(event => event.name === ccb);
  assert.ok(ccbSchedule?.linkedSkinNames?.includes('Unseen Terrain'), `Expected Unseen Terrain in ${ccb} schedule linkedSkinNames`);
});
