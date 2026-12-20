import assert from 'node:assert/strict';
import test from 'node:test';
import { packPageProps, restorePageProps } from '@/lib/content/pageRows';
import { packBacklogPage, restoreBacklogPage } from '@/lib/pulls/backlogPageRows';
import { restoreRewardPage } from '@/lib/pulls/rewardTrackerPage';
import { packSchedulePage, restoreSchedulePage } from '@/lib/schedule/schedulePageRows';
import { packSkinArtwork, restoreSkinArtwork } from '@/lib/skins/skinArtworkRows';
import { packSkinPage, restoreSkinPage } from '@/lib/skins/skinPageRows';
import { packRegionalPage, restoreRegionalPage } from '@/lib/time/regionalPage';

const list = <T>(make: (i: number) => T) => Array.from({ length: 24 }, (_, i) => make(i));

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

// The router can replay the same JSON. Neither rendering pass owns that cache.
function replay<P extends object>(plain: P, sent: object, restore: (props: P) => object) {
  const wire = freeze(JSON.parse(JSON.stringify(sent)));
  const expected = JSON.stringify(plain);
  assert.equal(JSON.stringify(restore(plain)), expected);
  for (let i = 0; i < 2; i++) {
    assert.equal(JSON.stringify(restorePageProps({ restorePageProps: restore }, wire)), expected);
  }
  return wire;
}

test('each server keeps its own calendar, banner order, source and inventory after regional corrections', () => {
  const events = Object.fromEntries(list(i => [i ? 'Event ' + i : '__proto__', { startAt: String(i) }]));
  const banners = list(i => ({ name: 'Banner ' + i, global_window: null }));
  const page = freeze({
    __contentRelease: { id: 'prior' }, banners,
    __contentTables: {
      headhunting_banners: [...banners].reverse(),
      'regional-schedules': { version: 1, servers: {
        en: { events, sources: {} },
        jp: { events: { JP: { startAt: 'different' } }, banners: events, sources: { local: 'notice' } },
        kr: { rewardWindows: events, skinWindows: [], skinReleases: events },
      } },
    },
  });
  const wire = replay(page, packPageProps(packRegionalPage(page), ['banners']), restoreRegionalPage);
  assert.deepEqual(wire.__rowFields, ['banners']);
  assert.deepEqual(wire.__contentTables.__rowFields, ['headhunting_banners']);
  const { en, jp, kr } = wire.__contentTables['regional-schedules'].servers;
  assert.deepEqual(en.__rowFields, ['events']);
  assert.deepEqual(jp.__rowFields, ['banners']);
  assert.deepEqual(kr.__rowFields, ['skinReleases', 'rewardWindows']);
  const legacy = { banners };
  assert.equal(restoreRegionalPage(packRegionalPage(legacy)), legacy);
});

const catalogue = list(i => {
  const operator = 'Operator ' + i;
  const name = '同名 ✨ / #1';
  return { operator, name, id: operator + ' / ' + name, op: 18,
    image: '/six-star-skins/' + encodeURIComponent(operator + ' - ' + name) + '.webp' };
});

test('planner preserves alternate paths, malformed Unicode overrides, custom IDs and duplicate regional shop entries', () => {
  const custom = [
    ...catalogue, catalogue[0],
    { ...catalogue[1], name: 'legacy\ud800', image: '/six-star-skins/override.webp' },
    { ...catalogue[2], image: null, id: 'manual' },
    { ...catalogue[3], image: '/six-star-skins/translated.webp', dynamic: '/animation', alternate: '/other' },
  ];
  const ids = [catalogue[0].id, 'unknown', 'manual', catalogue[0].id];
  const sales = list(i => ({ name: 'Shop ' + i, skinIds: ids, featuredIds: ['manual', 'unknown'] }));
  const page = freeze({ catalogue: custom, collections: sales, __contentTables: {
    'regional-schedules': { servers: { kr: { skinWindows: sales }, jp: { skinWindows: [{ skinIds: ['old'] }] } } },
  } });
  const wire = replay(page, packSkinPage(page, 'catalogue', ['catalogue']), restoreSkinPage);
  assert.equal(wire.__skinRefs, 'catalogue');
  assert.deepEqual(wire.collections[0].skinIds, [24, 'unknown', 26, 24]);
  assert.deepEqual(wire.collections[0].featuredIds, [26, 'unknown']);
  for (const older of [
    { ...page, catalogue: [{ ...custom[0], id: 0 }, ...custom] },
    { ...page, catalogue: [{ ...custom[0], image: 6 }, ...custom] },
    { ...page, collections: [{ skinIds: [0] }] },
    { ...page, catalogue: list(i => ({ ...catalogue[i], [i]: true })) },
  ]) {
    const fallback = replay(older, packSkinPage(older, 'catalogue', ['catalogue']), restoreSkinPage);
    assert.ok(!('__skinRefs' in fallback));
  }
});

test('events send artwork alone and gallery inventories use model names, retaining missing models and original URL escaping', () => {
  const skins = list(i => {
    const model = catalogue[i].operator, name = catalogue[i].name;
    return { model, name, image: '/four-star-skins/' + model + ' - ' + name + '.webp' };
  });
  const event = freeze({ skins: [...skins, { ...skins[0], model: null }, { ...skins[1], image: '/legacy%20path' }] });
  const wire = replay(event, packSkinArtwork(event, 'skins', ['skins']), restoreSkinArtwork);
  assert.equal(wire.__skinRefs, 'skins');
  assert.ok(JSON.stringify(wire).length < JSON.stringify(packPageProps(event, ['skins'])).length);
  const small = { skins: skins.slice(0, 4) };
  assert.equal(packSkinArtwork(small, 'skins', ['skins']), small);
  const page = freeze({ ...event, availabilityWindows: list(i => ({ skinIds: [catalogue[i].id, 'legacy'] })) });
  replay(page, packSkinPage(page, 'skins', ['skins', 'availabilityWindows']), restoreSkinPage);
});

test('Schedule references only exact matches and retains older rows, unmatched events, posters and dates', () => {
  const dates = { dateRange: '2026/11/01–2026/11/14', note: null };
  const events = list(i => ({ name: 'E' + i, poster: '/poster/' + i, year: 2026, global: dates, tw: dates, cn: dates }));
  const eventRows = events.map(({ name, poster }, i) => ({
    name: i === 0 ? 'Unmatched' : name, poster: i === 1 ? '/corrected' : poster,
    dateRange: i === 2 ? 'forecast' : dates.dateRange, isPredicted: false, isOngoing: true, featuredOperators: [], pullBannerName: null,
  }));
  const page = freeze({ events: [...events.slice().reverse(), { ...events[3], poster: null }], eventRows, skins: [], operators: [] });
  const wire = replay(page, packSchedulePage(page), restoreSchedulePage);
  assert.equal(wire.__eventRefs, true);
  const small = { ...page, eventRows: eventRows.slice(0, 3) };
  assert.ok(!('__eventRefs' in replay(small, packSchedulePage(small), restoreSchedulePage)));
});

test('backlog transport keeps shared forecasts, omitted costs, legacy stages and independent planner rewards', () => {
  const freeRewards = list(i => ({ id: String(i), group: 'Login', name: 'Bonus', forecast: true, rewards: [] }));
  const backlog = {
    chapters: [], playable: list(i => ({ id: String(i), name: 'Chapter', op: 1, ...(i ? { stages: ['id', 'id', 'unknown'] } : {}) })),
    originiteByStageType: {}, annihilationOrundum: 0, resources: [], annihilation: [],
  };
  const tracker = freeze({ freeRewards, backlogSources: { ...backlog, sharedForecast: true } });
  const wire = replay(tracker, packPageProps(packBacklogPage(tracker), ['freeRewards']), restoreRewardPage);
  assert.deepEqual(wire.backlogSources.__rowFields, ['playable']);
  const planner = freeze({ skinCatalogue: catalogue, skinCollections: [{ skinIds: [catalogue[0].id] }],
    backlogSources: { ...backlog, freeRewards, stageSanity: { id: 7 } } });
  const packed = packSkinPage(packBacklogPage(planner), 'skinCatalogue', ['skinCatalogue']);
  assert.deepEqual(replay(planner, packed, page => restoreBacklogPage(restoreSkinPage(page))).backlogSources.__rowFields, ['freeRewards', 'playable']);
});
