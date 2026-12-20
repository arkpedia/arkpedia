import assert from 'node:assert/strict';
import test from 'node:test';
import { restorePageProps } from '@/lib/content/pageRows';
import type { SkinWindow } from '@/lib/skins/skinAvailability';
import { packSkinGalleryPage } from '@/lib/skins/skinGalleryRows.server';
import { restoreSkinGalleryPage, type SkinGalleryPage } from '@/lib/skins/skinGalleryRows';
import { packSkinPage } from '@/lib/skins/skinPageRows';
import type { Skin } from '@/lib/skins/skinTypes';

const root = `https://raw.githubusercontent.com/arkpedia/arkpedia-l2d-assets/${'a'.repeat(40)}/models/`;
const art = {
  'char_0@shop#1': root + 'char_0_shop_1/123456789abc/model.json',
  'char_0@shop#1^sp_dyn': root + 'char_0_shop_1_sp_dyn/000000000001/model.json',
  'char_1@shop#1': root + 'override/123456789abc/model.json',
  'char_2@shop#1': 'http://localhost:3000/fixture/model.json',
  'char_3@shop#1': '123456789abc',
};

function fixture() {
  const skins = Array.from({ length: 42 }, (_, i): Skin => {
    const model = 'Operator ' + (i % 8);
    const name = 'Outfit ' + i + ' 煌&<>';
    return {
      model, name, skinId: `char_${i}@shop#1`, series: 'Series', seriesImage: null,
      code: i === 2 ? 'manual' : i === 3 ? null : 'Collection — ' + name,
      ...(i % 2 && { searchAliases: ['Alias ' + i] }),
      release: 'Release ' + (i % 13), illustrator: i ? 'Artist ' + (i % 15) : null,
      howToObtain: 'Exchange at shop ' + (i % 11), description: 'Description ' + i,
      cnReleaseAt: i * 3600, globalReleaseAt: i ? 1_700_000_000.5 + i : null,
      image: i ? `/six-star-skins/${model} - ${name}.webp` : '/override.webp',
    };
  });
  const id = `${skins[0].model} / ${skins[0].name}`;
  const availabilityWindows = Array.from({ length: 17 }, (_, i): SkinWindow => ({
    event: 'Event ' + i, kind: 'shop', label: 'Shop', newRelease: true, skinIds: [id, 'unknown', id],
    startAt: '2026-12-01T00:00:00Z', endAt: '2026-12-31T08:59:59Z',
    source: 'notice ' + i, inventorySource: i ? 'notice ' + i : 'inventory override',
  }));
  return {
    skins, availabilityWindows, dynamicArt: art, now: 1_767_000_000_000,
    __contentRelease: { release: 'prior', assets: {} },
    __contentTables: { 'regional-schedules': { servers: {
      en: { sources: {} }, jp: { skinWindows: [...availabilityWindows].reverse() },
      kr: { skinWindows: [{ ...availabilityWindows[0], inventorySource: 'edited', skinIds: [id, 'KR'] }] },
    } } },
  };
}

function replay(page: SkinGalleryPage, sent: object) {
  const cached = JSON.parse(JSON.stringify(sent), (_key, value) => Object.freeze(value));
  for (let i = 0; i < 2; i++) {
    const restored = restorePageProps({ restorePageProps: restoreSkinGalleryPage }, cached);
    assert.equal(JSON.stringify(restored), JSON.stringify(page));
  }
}

const existing = (page: SkinGalleryPage) => packSkinPage(page, 'skins', ['skins', 'availabilityWindows']);

test('gallery restores text across optional shapes, exact seconds, regional inventory and both animated pointers', () => {
  const page = fixture();
  const before = JSON.stringify(page);
  const wire = packSkinGalleryPage(page);
  assert.ok('__gallery' in wire);
  assert.ok(Buffer.byteLength(JSON.stringify(wire)) < Buffer.byteLength(JSON.stringify(existing(page))));
  assert.equal(JSON.stringify(page), before);
  assert.deepEqual(wire.__gallery, { codes: ['Collection — '], artRoot: root });
  assert.deepEqual(wire.dynamicArt, { ...art, 'char_0@shop#1': ['123456789abc'], 'char_0@shop#1^sp_dyn': ['000000000001'] });
  replay(page, wire);
});

test('plain and previous row transports, a small window list and an older release without animation all work', () => {
  const { dynamicArt: _art, ...page } = fixture();
  page.availabilityWindows = page.availabilityWindows.slice(0, 2);
  replay(page, page);
  replay(page, existing(page));
  const wire = packSkinGalleryPage(page);
  assert.ok('__gallery' in wire);
  replay(page, wire);
});

test('unknown date encodings, smaller ordinary rows and unrecognized artwork keep the existing transport', () => {
  const page = fixture();
  const short = page.skins.slice(0, 10).map(({ name, model, image }) => ({
    name, model, image, series: '', seriesImage: null, code: null,
    illustrator: null, release: null, howToObtain: null, description: null,
  }));
  for (const source of [
    { ...page, skins: [{ ...page.skins[0], cnReleaseAt: -9 }, ...page.skins.slice(1)] },
    { skins: short, availabilityWindows: [] },
    { ...page, skins: page.skins.map(skin => ({ ...skin, image: null })) },
  ]) {
    const wire = packSkinGalleryPage(source);
    assert.ok(!('__gallery' in wire));
    assert.deepEqual(wire, existing(source));
    replay(source, wire);
  }
});
