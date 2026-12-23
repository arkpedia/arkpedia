import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { withRegionalSlice } from '../../lib/events/eventPageTables';
import { eventMusic, type PageMusicTable } from '../../lib/music/pageMusic';
import { regionalSkinCollections, regionalScheduleSlice, type RegionalSchedules } from '../../lib/time/regional';

const window = (startAt: string) => ({ startAt, endAt: '2026-11-01T00:00:00Z', timingSource: 'test' });

test('an event page keeps only its own event and banner windows, on every server', () => {
  const table = { version: 1, servers: {
    en: { events: { A: window('2026-10-01T00:00:00Z'), B: window('2026-10-02T00:00:00Z') }, banners: { X: window('2026-10-01T00:00:00Z'), Y: window('2026-10-03T00:00:00Z') }, sources: {} },
    jp: { events: { A: window('2026-10-05T00:00:00Z') }, banners: {}, sources: {} },
  } } as unknown as RegionalSchedules;
  const slice = regionalScheduleSlice(table, { events: ['A'], banners: ['X'] });
  assert.deepEqual(Object.keys(slice.servers.en!.events!), ['A']);
  assert.deepEqual(Object.keys(slice.servers.en!.banners!), ['X']);
  assert.deepEqual(Object.keys(slice.servers.jp!.events!), ['A']);
  assert.deepEqual(slice.servers.jp!.banners, {});
  assert.ok('sources' in slice.servers.en!, 'what the page does not slice stays');
  assert.deepEqual(Object.keys(table.servers.en!.events!), ['A', 'B'], 'the shared table is not changed');
});

// Every event page carried every server's every window (~600 kB): the dev build ran out of memory.
test('the event page slices its regional table in finalize', () => {
  const page = fs.readFileSync('pages/events/[slug].tsx', 'utf8');
  const source = ts.createSourceFile('event.tsx', page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let slicedReturn = false;
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source) === 'finalize' && ts.isArrowFunction(node.initializer)) {
      const isSlice = (value: ts.Node | undefined) => !!value && ts.isCallExpression(value) && value.expression.getText(source) === 'withRegionalSlice';
      const body = node.initializer.body;
      slicedReturn ||= isSlice(body) || ts.isBlock(body) && body.statements.some(statement => ts.isReturnStatement(statement) && isSlice(statement.expression));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(slicedReturn, 'event finalization must return its regional slice');
});

test('event shop uses the matching announced sale, independently of the sign-in closing date', () => {
  const sale = { event: 'Friendship Sign-In', kind: 'shop' as const, label: 'New outfits', skinIds: ['Lin / Knowledge and Magic'],
    startAt: '2026-12-17T07:00:00.000Z', endAt: '2027-01-06T19:00:00.000Z', newRelease: true, source: 'https://www.arknights.jp/news/5331' };
  const shop = { id: 'shop', name: 'Outfit shop', skinIds: sale.skinIds, featuredIds: [], estimated: true, start: '2026-12-17', end: '2027-01-07' };
  const krSale = { ...sale, event: '우정은 마법', source: 'https://ark-kr-static-online-1300509597.yo-star.com/announce/Android/announcement/1435.html' };
  const table: RegionalSchedules = { version: 1, servers: {
    jp: { sources: {}, skinWindows: [sale, { ...sale, skinIds: ['other'] }] },
    kr: { sources: {}, skinWindows: [krSale] },
  } };
  const eventTable: RegionalSchedules = { version: 1, servers: { jp: { sources: {} }, kr: { sources: {} } } };
  const { servers } = regionalScheduleSlice(eventTable, { events: [], banners: [], shops: [shop], sales: table });
  assert.deepEqual(servers.jp?.skinWindows, [sale]);
  const [confirmed] = regionalSkinCollections([shop], servers.jp, 'jp');
  assert.equal(confirmed.estimated, false);
  assert.equal(confirmed.end, '2027-01-07');
  assert.equal(confirmed.source, sale.source);
  const [korean] = regionalSkinCollections([shop], servers.kr, 'kr');
  assert.equal(korean.estimated, false);
  assert.equal(korean.end, '2027-01-07');
  assert.equal(korean.source, krSale.source);
  assert.equal(regionalSkinCollections([shop], eventTable.servers.kr, 'kr')[0].estimated, true);
});

test('event delivery keeps lobby variants and each server’s evidence, leaving the shared tables intact', () => {
  const name = '[Rerun] Near Light Rerun';
  const lobby: PageMusicTable = [
    { names: ['Other event'], cid: '100000' },
    { names: ['ニアーライト', 'Near Light'], cid: '125091' },
    { names: ['Fallback'], videoId: 'recording' },
  ];
  const jp = { ...window('2026-10-04T00:00:00Z'), localName: 'ニアーライト', status: 'announced',
    timingSource: 'https://www.arknights.jp/news/1234', art: { url: 'event.webp', sha1: 'pinned' } };
  const table: RegionalSchedules = { version: 1, servers: {
    jp: { events: { [name]: jp, unrelated: jp }, banners: { B: jp }, sources: { activity: 'source' } },
    kr: { events: {}, sources: { activity: 'source' } },
  } };
  const shared = { 'regional-schedules': table, 'page-music': lobby, other: ['kept'] };
  const before = structuredClone(shared);
  const selected = withRegionalSlice({ name, bannerName: 'B', __contentTables: shared }).__contentTables;
  assert.deepEqual(selected['regional-schedules'].servers.jp, {
    events: { [name]: jp }, banners: { B: jp }, sources: {}, skinWindows: [],
  });
  assert.deepEqual(selected['regional-schedules'].servers.kr, { events: {}, sources: {}, skinWindows: [] });
  assert.deepEqual(selected.other, shared.other);
  for (const event of [name, 'ニアーライト', 'Fallback', 'Unknown']) {
    const props = withRegionalSlice({ name: event, bannerName: null, __contentTables: shared });
    const music = props.__contentTables['page-music'];
    assert.equal(music.length, event === 'Unknown' ? 0 : 1);
    assert.deepEqual(eventMusic(event, music), eventMusic(event, lobby));
  }
  assert.deepEqual(shared, before);
});

test('event article survives the final page slice without a regional window', () => {
  const newsSource = { IS7: 'https://cafe.naver.com/arknightskor/1251551', other: 'unused' };
  const table = { version: 1, servers: { kr: { sources: {}, newsSource } } } as RegionalSchedules;
  const page = withRegionalSlice({ name: 'IS7', bannerName: null, __contentTables: { 'regional-schedules': table } });
  assert.deepEqual(page.__contentTables['regional-schedules'].servers.kr?.newsSource, { IS7: newsSource.IS7 });
});
