import assert from 'node:assert/strict';
import test from 'node:test';
import { restorePageProps } from '@/lib/content/pageRows';
import { packEventPage, restoreEventPage } from '@/lib/events/eventPageRows';
import { packSkinArtwork } from '@/lib/skins/skinArtworkRows';
import type { Skin } from '@/lib/skins/skinTypes';

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

const page = { restorePageProps: restoreEventPage };
const catalogue: Skin[] = Array.from({ length: 120 }, (_, i) => {
  const model = 'Operator ' + i, name = '夜 / Artwork #' + i;
  return {
    model, name, series: 'Set', seriesImage: '/skin-series-logos/Set.webp',
    code: 'Set / Edition/' + name, image: `/six-star-skins/${model} - ${name}.webp`,
    release: 'Shared event', cnReleaseAt: i % 3, globalReleaseAt: i % 2 ? 100 : null,
    dynamic: `https://example.invalid/rev/models/${i}/art.json`, alternate: null,
    illustrator: null, description: 'Full description', howToObtain: 'Outfit Store',
  };
});

/** Hydration and repeated navigation can receive the very same router object. */
function replay<T extends Parameters<typeof packEventPage>[0]>(source: T) {
  const expected = JSON.stringify(source);
  const wire = freeze(JSON.parse(JSON.stringify(packEventPage(freeze(source)))));
  const legacy = packSkinArtwork(source, 'skins', ['skins']);
  assert.equal(restoreEventPage(source), source);
  for (const input of [legacy, wire, wire]) {
    assert.equal(JSON.stringify(restorePageProps(page, input)), expected);
  }
  return wire;
}

test('large event catalogues retain shop order, release dates, custom art, ticket choices and independent reward lists', () => {
  const skins = structuredClone(catalogue);
  delete skins[1].cnReleaseAt;
  Object.assign(skins[2], { alternate: 'https://other.invalid/models/alternate', image: '/override.webp',
    code: 'Translated code', seriesImage: null, searchAliases: ['EN', '日本語'], future: 'kept' });
  Object.assign(skins[3], { dynamic: '/other-animation', globalReleaseAt: 0, release: null, model: null });
  const featured = skins[0].model + ' / ' + skins[0].name;
  const shop = { skinIds: [featured, 'unknown', featured], featuredIds: ['unknown', featured] };
  const op = { name: 'Pozëmka', iconPath: '/six-star-icons/Poz%C3%ABmka%20-%20Base.webp', href: '/operators/Poz%C3%ABmka' };
  const path = 'https://example.invalid/pin/models/chibi/test';
  const model = { skeleton: path + '.skel', atlas: path + '.atlas', textures: { 'test.png': path + '.png' }, premultipliedAlpha: false };
  const items = Array.from({ length: 14 }, (_, i) => ({
    name: 'Item ' + i, count: i + 1, iconPath: i ? `/material-icons/Item ${i}.webp` : '/custom.webp',
  }));
  const packs = items.map((item, i) => ({ name: 'Pack ' + i, contents: i ? [item, items[1]] : [] }));
  const source = {
    __contentRelease: { release: 'current', media: { special: 'another revision' } },
    skins, outfitShops: [shop, { skinIds: [] }],
    tickets: { Permit: { operators: [op, { ...op, iconPath: '/custom' }, { ...op, howToUseVideoId: 'video' },
      { ...op, name: 'legacy\ud800' }, { name: op.name, href: op.href, iconPath: op.iconPath }] } },
    dormChibis: [{ model }], returningChibis: [{ model: { ...model, textures: { ...model.textures, extra: 'extra.webp' } } }],
    rewardStores: [{ items }, { items: [] }, { items: [items[2]] }],
    summary: { rows: items.map(item => ({ label: item.name, items: [item] })), sources: ['login'] },
    extras: { packs: [{ packs }, { packs: [] }], news: [{ title: 'Late change' }] },
    __contentTables: { 'regional-schedules': { servers: { jp: { skinWindows: [shop] }, kr: { skinWindows: [] } } } },
  };
  const wire = replay(source);
  assert.equal(wire.__eventDetails.version, 1);
  assert.deepEqual(wire.__rowFields, ['skins']);
  assert.deepEqual(wire.outfitShops[0].skinIds, [0, 'unknown', 0]);
  assert.equal(wire.tickets.Permit.operators[0], op.name);
  assert.deepEqual(wire.tickets.Permit.operators.slice(1), source.tickets.Permit.operators.slice(1));
  assert.ok(Array.isArray(wire.dormChibis[0].model));
  assert.deepEqual(wire.returningChibis, source.returningChibis);
  assert.deepEqual(wire.rewardStores[0].__rowFields, ['items']);
  assert.deepEqual(wire.summary.__rowFields, ['rows']);
  assert.deepEqual(wire.extras.packs[0].__rowFields, ['packs']);
  assert.ok(JSON.stringify(wire).length < JSON.stringify(packSkinArtwork(source, 'skins', ['skins'])).length);
});

test('small and irregular events preserve the legacy artwork transport and ambiguous literals', () => {
  assert.ok(!replay({ skins: [] }).__eventDetails);
  assert.ok(!replay({ skins: catalogue.slice(0, 16) }).__eventDetails);
  assert.equal(replay({ skins: catalogue, summary: null }).__eventDetails.version, 1);
  for (const legacy of [
    { skins: [{ ...catalogue[0], code: 1 }, ...catalogue] },
    { skins: catalogue, outfitShops: [{ skinIds: [0] }] },
    { skins: catalogue, tickets: { Legacy: { operators: ['old name'] } } },
    { skins: catalogue, rewardStores: [{ items: [{ name: 'Legacy', iconPath: 0 as const }] }] },
    { skins: catalogue.map((row, i) => ({ ...row, [i]: true })) },
  ]) {
    assert.ok(!replay(legacy).__eventDetails);
  }
});
