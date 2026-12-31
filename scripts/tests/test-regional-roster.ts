import assert from 'node:assert/strict';
import test from 'node:test';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { regionalLimitedNote, rosterForServer } from '../../lib/operators/regionalRoster';
import { regionalRosters } from '../../lib/operators/regionalRosterServer';
import { isDebutAvailable, operatorRelease } from '../../lib/operators/operatorAvailability';
import { rosterReleaseDate, type RosterOperator } from '../../lib/operators/rosterSort';
import { timingQualifier } from '../../lib/time/releaseTiming';
import type { RegionalBannerWindow, RegionalSchedules } from '../../lib/time/regional';

const banner: HeadhuntingBanner = {
  name: '[Festival] First', pull_type: 'limited', category: '', linked_event: null,
  year: 2026, global_date: '2026/07/17–2026/07/31', cn_date: null,
  six_stars: ['Global'], five_stars: [], rate_up_six_stars: ['Global Return'],
};
const windowFor = (name: string, startAt: string): RegionalBannerWindow => ({
  startAt, endAt: '2026-07-26T19:00:00Z', timingSource: 'notice', status: 'announced',
  lineup: { six_stars: [name], five_stars: ['Five'], four_stars: ['Four'], rate_up_six_stars: ['Return'], lineupSource: 'announcement' },
});
const jp = windowFor('Japan', '2026-07-12T19:00:00Z');
const kr = windowFor('Korea', '2026-07-15T07:00:00Z');
const schedules: RegionalSchedules = { version: 1, servers: {
  jp: { sources: {}, banners: { [banner.name]: jp } },
  kr: { sources: {}, banners: { [banner.name]: kr } },
} };
const operators: RosterOperator[] = ['Global', 'Japan', 'Korea', 'Return'].map(name => ({
  name, rarity: 6, class: null, branch: null, faction: null, howToObtain: null,
  obtain: { methods: ['limited'] }, releaseAt: '2026-07-17T15:00:00Z', releaseForecast: '2027-01-17T15:00:00Z',
  characterInfo: { 'Release Date': '2026/07/17' },
}));
const props = { operators, regionalRosters: regionalRosters([banner], schedules) };

test('only each local lineup supplies appearances and exact debut boundaries, leaving Global intact', () => {
  assert.equal(rosterForServer(props, 'en').operators, operators);
  for (const [server, name, date, run] of [['jp', 'Japan', '2026/07/13', jp], ['kr', 'Korea', '2026/07/15', kr]] as const) {
    const local = rosterForServer(props, server);
    assert.deepEqual(Object.keys(local.limitedBannerInfo).sort(), ['Five', 'Four', name, 'Return'].sort());
    assert.deepEqual(local.limitedBannerInfo[name], { type: 'Festival', appearances: [date] });
    const op = local.operators.find(row => row.name === name)!;
    assert.equal(isDebutAvailable(op, Date.parse(run.startAt) - 1), false);
    assert.equal(isDebutAvailable(op, Date.parse(run.startAt)), true);
    assert.equal(isDebutAvailable(op, Date.parse(run.endAt)), false);
    assert.equal(operatorRelease(local.operators[0]), null);
    assert.equal(local.operators[0].releaseForecast, undefined);
    assert.equal(props.regionalRosters[server].debuts.Return, undefined);
  }
});

test('missing, old, datamined and approximate regional rows never borrow a Global appearance or estimate', () => {
  for (const row of [undefined, { ...jp, lineup: null }, { ...jp, status: 'datamined' }, { ...jp, approximate: true }]) {
    const data = regionalRosters([banner], { version: 1, servers: { jp: { sources: {}, banners: row ? { [banner.name]: row } : {} } } });
    assert.deepEqual(data.jp, { debuts: {}, limitedBannerInfo: {} });
    assert.deepEqual(data.kr, data.jp);
  }
  assert.deepEqual(rosterForServer({ operators, limitedBannerInfo: props.regionalRosters.jp.limitedBannerInfo }, 'kr').limitedBannerInfo, {});
  const now = Date.parse('2026-07-12T19:00:00Z');
  for (const type of ['Festival', 'Carnival', 'Celebration'] as const) {
    const info = { type, appearances: ['2026/07/13'] };
    assert.deepEqual(regionalLimitedNote(info, now, 'jp'), { type });
    assert.deepEqual(regionalLimitedNote(info, now - 1, 'jp')?.until, { kind: 'release', days: 1 });
    assert.equal(regionalLimitedNote({ type, appearances: ['2026/01/01', '2026/07/15'] }, now, 'kr')?.until?.kind, 'scheduledRerun');
  }
});

test('roster release labels use the selected server calendar, recorded day and qualified forecasts', () => {
  const local = rosterForServer(props, 'jp').operators;
  assert.equal(rosterReleaseDate(local[1], 'jp', 'en-GB', false, timingQualifier), '13 Jul 2026');
  assert.equal(rosterReleaseDate(local[0], 'jp', 'en-GB', true, timingQualifier), null);
  const label = (op: Partial<RosterOperator>, forecast = false) =>
    rosterReleaseDate({ ...operators[0], releaseAt: undefined, characterInfo: null, ...op }, 'en', 'en-GB', forecast, timingQualifier);
  assert.equal(label({ characterInfo: { 'Release Date': '2020/01/16' } }), '16 Jan 2020');
  assert.equal(label({ releaseAt: '2026-07-12T05:00:00Z', releaseTiming: 'datamined' }), 'Datamined · 11 Jul 2026');
  assert.equal(label({ releaseEstimate: '2027-01-03', releaseTiming: 'cn-estimate' }), 'CN-based estimate · 3 Jan 2027');
  assert.equal(label({}), null);
  assert.equal(label({}, true), 'Estimated · 17 Jan 2027');
  assert.equal(label({ releaseForecast: 'invalid' }, true), null);
});
