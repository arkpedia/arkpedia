import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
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
