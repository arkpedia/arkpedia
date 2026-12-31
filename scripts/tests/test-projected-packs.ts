import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TableRewardGroup } from '../../lib/events/tableRewards';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';
import { compilePaidPacks } from '../../lib/pulls/paidPacksServer';
import { predictedUsdCents } from '../../lib/pulls/projectedPacks';
import { ALL_BANNERS } from '../../lib/pulls/sources';
import { packIncome, planPacks, reconcilePackChoices } from '../../lib/pulls/paidPacks';

const event: ScheduleEvent = {
  name: 'Festival', year: 2026, poster: null,
  cn: { dateRange: '2026/08/01–2026/08/15', note: null },
  global: { dateRange: '2027/01/11–2027/01/25', startAt: '2027-01-11T17:00:00Z', note: null },
  tw: { dateRange: null, note: null },
};
const pack = {
  name: '幽蓝门扉组合包', priceCny: 78,
  start: '2026-08-01T04:00:00Z', end: '2026-08-28T20:00:00Z',
  contents: [{ name: 'Orundum', kind: 'currency', count: 2500 }],
};
const group: TableRewardGroup = {
  kind: 'packs', title: 'Sale', source: 'notice', region: 'CN', items: [], packs: [pack],
};
const compile = (groups: TableRewardGroup[], calendar = event) =>
  compilePaidPacks({ events: { Festival: { groups } } }, [], [calendar]);

test('historical USD store tiers include the 78 yuan crossover and leave unknown tiers unpriced', () => {
  assert.deepEqual([6, 12, 30, 45, 58, 68, 78, 98, 128, 168, 198, 328, 999].map(predictedUsdCents),
    [99, 199, 499, 699, 899, 999, 1199, 1499, 1999, 2599, 2999, 4999, undefined]);
});

test('projected offers use the Global event, carry delayed waves and exclude Prime purchases', () => {
  const delayed = { ...pack, name: 'Late', start: '2026-08-08T08:00:00Z', priceCny: 999 };
  const inGame = { ...pack, name: 'Currency', priceOriginitePrime: 24 };
  const offers = compile([{ ...group, packs: [pack, delayed, inGame] }, { ...group, inherited: 'Prior festival' }]);
  assert.equal(offers.length, 2);
  const [first, second] = offers;
  assert.equal(first.start, Date.parse('2027-01-11T17:00:00Z'));
  assert.equal(first.end, Date.parse('2027-02-08T11:00:00Z'));
  assert.equal(second.start, Date.parse('2027-01-18T11:00:00Z'));
  assert.equal(second.priceUsdCents, undefined);
  assert.equal(first.name, 'Blue Door Pack');
  assert.equal(first.nameCn, pack.name);
  assert.equal(first.priceUsdCents, 1199);
  assert.equal(first.priceCny, 78);
  const plan = planPacks(offers, { [first.id]: { quantity: 1 } }, first.start - 1, undefined);
  assert.equal(packIncome(plan, first.start - 1).orundum, 0);
  assert.equal(packIncome(plan, first.start).orundum, 2500);
  assert.equal(packIncome(plan, first.start).predictedPricing, true);
  assert.equal(compile([group], { ...event, global: { dateRange: null, note: null } })[0].id, first.id);
});

test('a confirmed list replaces the entire projected list and never inherits an ambiguous choice', () => {
  const [preview] = compile([group]);
  const usd = { ...pack, name: 'Official', priceUsdCents: 1499, start: '2027-01-11T17:00:00Z', end: '2027-02-08T11:00:00Z' };
  const confirmed = { ...group, region: 'Global', packs: [usd] };
  const migrated = { ...usd, cnSale: { name: pack.name, start: pack.start } };
  const [globalOnly] = compile([{ ...confirmed, packs: [migrated] }]);
  assert.deepEqual(globalOnly.previousIds, [preview.id]);
  assert.equal(globalOnly.priceUsdCents, 1499);
  const matches = compile([group, confirmed]);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].priceUsdCents, 1499);
  assert.equal(matches[0].predictedPricing, undefined);
  assert.equal(matches[0].priceCny, undefined);
  assert.deepEqual(reconcilePackChoices(matches, { [preview.id]: { quantity: 1 } }), { [matches[0].id]: { quantity: 1 } });
  assert.equal(compile([{ ...group, packs: [pack, { ...pack, name: 'Duplicate' }] }, confirmed])[0].previousIds, undefined);
});

test('CN exclusive single and ten-roll tickets stay bound to the exact overlapping banner', () => {
  const banner = { ...ALL_BANNERS[0], name: 'Drifter', aliases: ['[Headhunting] 海渊巡游'],
    startAt: '2027-01-11T17:00:00Z', endAt: '2027-01-25T11:00:00Z', start: '2027-01-11', end: '2027-01-25' };
  const packs = ['海渊巡游寻访凭证', '海渊巡游十连寻访凭证 (ten-roll)', 'Ten-roll Kernel Headhunting Permit'].map((name, i) =>
    ({ ...pack, name, contents: [{ name, kind: 'permit', count: i === 0 ? 2 : 1 }] }));
  const file = { events: { Festival: { groups: [{ ...group, packs }] } } };
  const offers = compilePaidPacks(file, [banner], [event]);
  assert.deepEqual(offers.map(p => [p.banner, p.permits]), [['Drifter', 2], ['Drifter', 10], [undefined, 0]]);
  assert.ok(compilePaidPacks(file, [], [event]).every(p => p.permits === 0));
});
