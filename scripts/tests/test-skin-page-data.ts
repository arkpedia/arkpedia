import assert from 'node:assert/strict';
import test from 'node:test';
import { galleryPageData, plannerSkinPageData } from '@/lib/skins/skinPageData';
import type { SkinWindow } from '@/lib/skins/skinAvailability';
import { regionalSkinCollections, regionalSkinWindows, withAnnouncedSkinShops, type RegionalSchedules } from '@/lib/time/regional';

const sale: SkinWindow = {
  event: 'Event', label: 'Shop', kind: 'shop', newRelease: true, skinIds: ['A / Summer'],
  startAt: '2026-03-01T07:00:00Z', endAt: '2026-03-15T07:00:00Z',
  source: 'notice', inventorySource: 'inventory', details: 'Details',
};
const tables = (): { 'regional-schedules': RegionalSchedules } => ({
  'regional-schedules': { version: 1, servers: {
    en: { sources: {}, skinWindows: [sale] },
    jp: { sources: {}, skinWindows: [{ ...sale, startAt: '2026-03-02T07:00:00Z', source: 'jp' }] },
    kr: { sources: {}, skinWindows: [] },
  } },
});

test('the gallery merges Global corrections once and keeps the other outfits, sources and regional overrides', () => {
  const original = { ...sale, skinIds: ['A / Summer', 'B / Winter'], startAt: '2026-02-01T07:00:00Z' };
  const props = { skins: [], availabilityWindows: [original], __contentTables: tables() };
  const page = galleryPageData(props);
  const before = props.__contentTables['regional-schedules'].servers;
  const after = page.__contentTables['regional-schedules'].servers;
  const global = regionalSkinWindows(props.availabilityWindows, before.en, 'en');
  assert.deepEqual(page.availabilityWindows, [{ ...original, skinIds: ['B / Winter'] }, sale]);
  assert.deepEqual(page.availabilityWindows, global);
  assert.equal(after.en!.skinWindows, undefined);
  assert.equal(before.en!.skinWindows![0], sale);
  for (const server of ['jp', 'kr'] as const) {
    assert.deepEqual(regionalSkinWindows(page.availabilityWindows, after[server], server), regionalSkinWindows(global, before[server], server));
  }
});

test('both planners retain announcements, prices, search aliases, ownership IDs, artwork and sale timing', () => {
  const outfit = {
    id: 'A / Summer', name: 'Summer', operator: 'A', op: 18, image: '/skin.webp', skinId: 'char_1@summer',
    dynamic: '/animation', alternate: null, searchAliases: ['Old name'],
  };
  const catalogue = [{ ...outfit, releaseDate: '2026-03-01' }];
  const full = tables();
  const standalone = plannerSkinPageData({ catalogue, __contentTables: full });
  const pulls = plannerSkinPageData({ skinCatalogue: catalogue, __contentTables: full });
  assert.deepEqual(standalone.catalogue, [outfit]);
  assert.deepEqual(pulls.skinCatalogue, standalone.catalogue);
  assert.deepEqual(pulls.__contentTables, standalone.__contentTables);
  const before = full['regional-schedules'].servers;
  const after = standalone.__contentTables['regional-schedules'].servers;
  assert.equal(after.en!.skinWindows![0].inventorySource, undefined);
  assert.equal(before.en!.skinWindows![0].inventorySource, 'inventory');
  const shops = withAnnouncedSkinShops([], catalogue, before.en);
  const projected = withAnnouncedSkinShops([], standalone.catalogue, after.en);
  assert.equal(shops.length, 1);
  assert.deepEqual(projected, shops);
  for (const server of ['jp', 'kr'] as const) {
    assert.deepEqual(regionalSkinCollections(projected, after[server], server), regionalSkinCollections(shops, before[server], server));
  }
});
