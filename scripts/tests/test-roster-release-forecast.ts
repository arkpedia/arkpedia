import assert from 'node:assert/strict';
import test from 'node:test';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import type { GameEventListing } from '../../lib/home/frontPageContent';
import { rosterReleaseForecasts } from '../../lib/operators/rosterReleaseForecast';

const banner = (name: string, cn: string, global: string | null, six: string[], five: string[] = []): HeadhuntingBanner => ({
  name, category: 'Standard', cn_date: cn, global_date: global, six_stars: six, five_stars: five, four_stars: [],
} as unknown as HeadhuntingBanner);
const day = (instant: string) => instant.slice(0, 10);

test('Show CN orders unreleased operators by the forecast Global start', () => {
  const banners = [
    banner('Later Pool', '2026/12/01–2026/12/15', null, ['Later Six'], ['Later Five']),
    banner('Earlier Pool', '2026/10/01–2026/10/15', null, ['Earlier Six']),
    // A known Global window wins over the CN-gap estimate.
    banner('Announced Pool', '2026/11/01–2026/11/15', '2027/01/02–2027/01/16', ['Announced Six']),
  ];
  const calendar = [{ name: '[Side Story] Gift Event', start: new Date('2027-02-01T00:00:00Z') }] as unknown as GameEventListing[];
  const operators = [
    { name: 'Later Six', isFuture: true }, { name: 'Later Five', isFuture: true },
    { name: 'Earlier Six', isFuture: true }, { name: 'Announced Six', isFuture: true },
    { name: 'Gift Operator', isFuture: true, obtain: { methods: ['welfare' as const], welfare: { type: 'Event', note: 'Gift Event' } } },
    { name: 'Dated', isFuture: true, releaseEstimate: '2027-01-17' },
    { name: 'Released Six', isFuture: false },
    { name: 'Unknown', isFuture: true },
  ];
  const result = rosterReleaseForecasts(operators, [...banners, banner('Old', '2020/01/01–2020/01/15', '2020/06/01–2020/06/15', ['Released Six', 'Dated'])], calendar);
  assert.ok(day(result['Earlier Six']) < day(result['Later Six']), 'an earlier CN pool forecasts an earlier Global start');
  assert.equal(result['Later Six'], result['Later Five'], 'one pool, one forecast');
  assert.equal(day(result['Announced Six']), '2027-01-02');
  assert.equal(day(result['Gift Operator']), '2027-02-01', 'a welfare operator follows its event');
  assert.equal(result.Dated, undefined, 'an operator with its own date keeps it');
  assert.equal(result['Released Six'], undefined, 'released operators need no forecast');
  assert.equal(result.Unknown, undefined);
});
