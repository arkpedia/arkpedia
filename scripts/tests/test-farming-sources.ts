import assert from 'node:assert/strict';
import test from 'node:test';
import tiers from '../../data/farming-tiers.json';
import materials from '../../data/event_materials.json';
import { getFarmingSources } from '../../lib/farming/farmingSources';
import { getFarmingWindows } from '../../lib/schedule/materialCountdown';
import { regionalFarmingWindows } from '../../lib/schedule/countdownWindows';
import type { RegionalSchedules } from '../../lib/time/regional';

test('farming source previews resolve chapter and event artwork for every guide stage', () => {
  const sources = getFarmingSources({ windows: getFarmingWindows(materials), __contentTables: { 'farming-tiers': tiers } });
  for (const tier of tiers) for (const material of tier.materials) for (const stage of material.stages) {
    if (stage.label === 'Event Store') continue;
    assert.ok(sources[stage.label]?.name, stage.label);
    assert.ok(sources[stage.label]?.art, stage.label);
  }
  assert.equal(sources['MB-6'].name, 'Mansfield Break');
  assert.equal(sources['JT8-3'].name, 'Roaring Flare');
  assert.match(sources['JT8-3'].art!, /content-art\/main_8\.webp/);
});

test('source previews use the release table and exact event identity, including old releases', () => {
  const event = '[Rerun] The Masses\' Travels Rerun';
  const sources = getFarmingSources({ windows: { materials: {}, eventStore: [{ event, start: 1, end: 2 }] }, __contentTables: { 'farming-tiers': [] } });
  assert.deepEqual(Object.keys(sources), [event]);
  assert.equal(sources[event].name, event);
  assert.ok(sources[event].art);
  assert.deepEqual(getFarmingSources({}), {});
});

test('chapter-release shops stay active after battles close and repair older farming windows', async () => {
  const { getEventStoreWindows, withCurrentEventStores } = await import('../../lib/schedule/materialCountdown');
  const { resolveEventStoreCountdown } = await import('../../lib/schedule/countdownWindows');
  const shop = getEventStoreWindows().find(window => window.event === '[Celebration] Critical Phase Transition');
  assert.ok(shop);
  assert.equal(shop.end, Date.parse('2026-11-04T11:00:00Z'));
  const legacy = { materials: {}, eventStore: [] };
  const repaired = withCurrentEventStores(legacy);
  const now = Date.parse('2026-10-29T11:00:00Z');
  assert.equal(resolveEventStoreCountdown(repaired, now)?.event, shop.event);
  assert.deepEqual(resolveEventStoreCountdown(repaired, now)?.span, { unit: 'day', count: 6 });
  assert.equal(resolveEventStoreCountdown({ materials: {}, eventStore: [shop] }, shop.end), null);
  assert.deepEqual(legacy.eventStore, [], 'published props are never mutated');
  const published = { ...shop, end: shop.end + 1000 };
  assert.deepEqual(withCurrentEventStores({ materials: {}, eventStore: [published] }).eventStore.find(window => window.event === shop.event), published);
  assert.ok(getFarmingSources({ windows: repaired })[shop.event!]?.art);
});

test('published chapter names and art cover guide stages newer than the app snapshot', () => {
  const props = { __contentTables: { 'farming-tiers': [{ tier: 3, materials: [{ name: 'Gas', stages: [{ label: '17-5', kind: 'efficient' }] }] }] } };
  const chapter = { id: 'act4mainss_zone1', kind: 'story', label: 'EP 17', name: 'Critical Phase Transition', art: '/event-poster/chapter17.webp' };
  assert.deepEqual(getFarmingSources(props, [chapter])['17-5'], { name: chapter.name, art: chapter.art });
});

test('legacy published props remain serializable when they predate raw countdown windows', async () => {
  const { finalizeFarmingSources } = await import('../../lib/farming/farmingSources');
  const result = await finalizeFarmingSources({});
  assert.equal(Object.hasOwn(result, 'windows'), false);
  assert.deepEqual(result, { sources: {} });
});

test('the guide retains regional stages, material dates, independent store closes and localized art', async () => {
  const { finalizeFarmingSources } = await import('../../lib/farming/farmingSources');
  const store = { event: 'Store only', start: 1, end: 2 };
  const windows = { eventStore: [store], materials: { Salt: [{ ...store, event: 'Drop only', stageCode: 'EX' }] } };
  const window = {
    startAt: '2026-03-01T07:00:00Z', endAt: '2026-03-15T07:00:00Z', shopEndAt: '2026-03-22T07:00:00Z',
    timingSource: 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/test/jp/gamedata/excel/activity_table.json',
    localName: '店舗', art: { url: '/event.webp', sha1: 'art' },
  };
  const table: RegionalSchedules = { version: 1, servers: {
    jp: { sources: {}, events: { 'Store only': window, 'Drop only': window, Unrelated: window } },
    kr: { sources: {}, events: { 'Store only': window } },
  } };
  const page = await finalizeFarmingSources({ windows, __contentTables: { 'regional-schedules': table } });
  const sent = page.__contentTables['regional-schedules'];
  assert.deepEqual(Object.keys(sent.servers.jp!.events!).sort(), ['Drop only', 'Store only']);
  assert.equal(sent.servers.jp!.events!['Drop only'].status, 'datamined');
  assert.equal(sent.servers.jp!.events!['Drop only'].timingSource, undefined);
  assert.deepEqual(sent.servers.jp!.events!['Store only'].art, window.art);
  for (const server of ['jp', 'kr'] as const) {
    assert.deepEqual(regionalFarmingWindows(page.windows, sent.servers[server], server), regionalFarmingWindows(page.windows, table.servers[server], server));
  }
  assert.ok(table.servers.jp!.events!.Unrelated);
});

test('newly published event shop names and artwork do not require an app deployment', () => {
  const event = { name: '[Side Story] A Future Event Not In The Bundle', poster: '/event-poster/future-event.webp' };
  const props = { windows: { materials: {}, eventStore: [{ event: event.name, start: 1, end: 2 }] } };
  assert.equal(getFarmingSources(props)[event.name], undefined);
  assert.deepEqual(getFarmingSources(props, [], [event])[event.name], { name: event.name, art: event.poster });
});
