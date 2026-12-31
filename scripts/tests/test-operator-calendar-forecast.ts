import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOperatorDebut } from '../../lib/operators/operatorReleaseSchedule';
import { isDebutAvailable, isOperatorReleased, operatorReleaseLabel } from '../../lib/operators/operatorAvailability';

const schedule = {
  events: [{ name: '[Side Story – Crossover] Forecast Event', global: { dateRange: '2026/11/16–2026/11/30', note: 'ESTIMATED Global date, not officially confirmed' } }],
  banners: [{ linked_event: '[Side Story – Crossover] Forecast Event', six_stars: ['Forecast Sniper'], five_stars: ['Forecast Guard'] }],
};
const op = (name: string) => ({ name, characterInfo: { 'Release Date': '2026/11/04' }, howToObtain: null });
test('the complete debut batch follows the calendar forecast, including a trimmed welfare record', () => {
  for (const operator of [op('Forecast Sniper'), op('Forecast Guard'), { ...op('Forecast Welfare'), obtain: { welfare: { note: 'Forecast Event' } } }]) {
    const result = resolveOperatorDebut(operator, schedule);
    assert.equal('releaseEstimate' in result ? result.releaseEstimate : null, '2026-11-16');
    assert.equal(operatorReleaseLabel(result, Date.parse('2026-11-10T07:00:00Z')), 'Est. in 6 days');
    assert.equal(isDebutAvailable(result, Date.parse('2026-11-17T15:00:00Z')), false);
    assert.equal(isOperatorReleased(result, Date.parse('2026-12-01T15:00:00Z')), false, 'a forecast passing is not proof of release');
    assert.equal(result.characterInfo?.['Release Date'], '', 'do not present a forecast as a legacy confirmed date');
    assert.equal(isOperatorReleased({ characterInfo: result.characterInfo, isFuture: true }, Date.parse('2026-12-01T15:00:00Z')), false, 'older readers also stay unreleased');
  }
});
test('an exact release and a newly compiled calendar record win over compatibility fallback', () => {
  const exact = { ...op('Forecast Sniper'), releaseAt: '2026-11-18T15:00:00Z' };
  const result = resolveOperatorDebut(exact, schedule);
  assert.equal(operatorReleaseLabel(result, Date.parse('2026-11-18T14:59:59Z')), 'In 1m');
  assert.equal(isOperatorReleased(result, Date.parse(exact.releaseAt)), true);
  const compiled = { ...op('Forecast Sniper'), releaseEstimate: '2026-11-20' };
  assert.equal(resolveOperatorDebut(compiled, schedule).releaseEstimate, '2026-11-20');
});

test('operator countdowns distinguish imported client evidence from a CN forecast and an announcement', () => {
  const now = Date.parse('2026-11-18T14:00:00Z');
  const exact = { ...op('Forecast Sniper'), releaseAt: '2026-11-18T15:00:00Z' };
  assert.equal(operatorReleaseLabel(resolveOperatorDebut({ ...exact, releaseEvidence: { status: 'datamined' } }), now), 'Datamined · in 1h');
  assert.equal(operatorReleaseLabel(resolveOperatorDebut({ ...exact, releaseEvidence: { status: 'announced' } }), now), 'In 1h');
  assert.equal(operatorReleaseLabel({ releaseEstimate: '2026-11-19', releaseTiming: 'cn-estimate' }, now), 'CN estimate · in 17h');
});

test('a datamined opening replaces stale forecasts, keeping different banner and welfare deadlines', async () => {
  const { limitedScheduleLookup, scheduledLimitedNote } = await import('../../lib/gacha/limitedSchedule');
  const name = '[Side Story] Test Launch';
  const global = { startAt: '2027-01-11T15:00:00Z', endAt: '2027-02-01T11:00:00Z', status: 'datamined' };
  const banner = { name: '[Carnival] January', linked_event: name, global_date: '2027/01/11–2027/01/25',
    global_date_estimated: true, cn_date: '2026/08/01–2026/08/15', six_stars: ['Debut'], five_stars: [], year: 2027, category: 'limited', pull_type: 'limited' as const };
  const events = [{ name, global }, { name: '[Rerun] Test Launch Rerun', global: { ...global, startAt: '2027-01-17T15:00:00Z' } }];
  const schedule = { events, banners: [banner] };
  const old = { ...op('Debut'), releaseEstimate: '2027-01-17', isFuture: true };
  const debut = resolveOperatorDebut(old, schedule);
  const welfare = resolveOperatorDebut({ ...old, name: 'Welfare', obtain: { welfare: { note: 'Test Launch' } } }, schedule);
  assert.equal('releaseAt' in debut && debut.releaseAt, global.startAt);
  assert.equal(debut.releaseEstimate, undefined);
  assert.equal('availableUntil' in debut && debut.availableUntil, '2027-01-25T11:00:00.000Z');
  assert.equal('availableUntil' in welfare && welfare.availableUntil, global.endAt);
  const lookup = limitedScheduleLookup([banner, { ...banner, name: '[Carnival] Prior', global_date: '2026/01/17–2026/01/31', six_stars: ['Prior'] }]);
  const now = Date.parse('2026-12-30T16:00:00Z');
  assert.equal(scheduledLimitedNote(debut, lookup.Debut, [], now)?.releaseTiming, 'datamined');
  const released = { releaseAt: '2026-01-17T15:00:00Z' };
  assert.equal(scheduledLimitedNote(released, lookup.Prior, [], now)?.until?.days, 12);
  assert.equal(scheduledLimitedNote(released, lookup.Debut, [], now)?.releaseTiming, 'cn-estimate');
  const after = Date.parse('2027-01-12T16:00:00Z');
  assert.deepEqual(scheduledLimitedNote({ releaseEstimate: '2027-01-11' }, lookup.Debut, [], after), { type: 'Carnival' });
  assert.equal(scheduledLimitedNote(released, lookup.Prior, [], after)?.until?.days, 364);
  assert.deepEqual(limitedScheduleLookup([{ ...banner, globalForecastWithdrawn: true }]), {});
  const firstAnnounced = limitedScheduleLookup([{ ...banner, globalScheduleStatus: 'announced' }, banner]);
  assert.equal(scheduledLimitedNote(released, firstAnnounced.Debut, [], now)?.releaseTiming, undefined);
});

test('trimmed roster, obtain method and full detail agree on shop operators without exposing the full unlock record', async () => {
  const { resolveRosterDebuts } = await import('../../lib/operators/releasedRoster');
  const { getCanonicalSchedule } = await import('../../lib/schedule/canonicalServer');
  const { getAllOperators } = await import('../../lib/operators/operators');
  const { welfareSourceOf } = await import('../../lib/operators/obtainMethods');
  const { readdirSync, readFileSync } = await import('node:fs');
  const catalogue = getAllOperators();
  const raw = [1, 2, 3, 4, 5, 6].flatMap(stars => {
    const dir = 'data/operators-' + stars + 'star';
    return readdirSync(dir).filter(path => path.endsWith('.json')).map(path =>
      JSON.parse(readFileSync(dir + '/' + path, 'utf8')) as typeof catalogue[number]);
  }).filter(op => op.name && op.howToObtain && welfareSourceOf(op.howToObtain));
  const compact = raw.map(op => ({ ...op, howToObtain: null, obtain: { methods: [], welfare: welfareSourceOf(op.howToObtain)! } }));
  const schedule = getCanonicalSchedule();
  const roster = resolveRosterDebuts(compact, schedule, raw);
  const obtain = resolveRosterDebuts(raw, schedule);
  assert.ok(roster.length);
  for (const [index, row] of roster.entries()) {
    const detail = catalogue.find(op => op.name === row.name)!;
    assert.equal(row.howToObtain, null, row.name);
    for (const field of ['releaseAt', 'releaseTiming', 'releaseEstimate', 'availableUntil'] as const) {
      assert.equal(row[field], detail[field], row.name + ' ' + field);
      assert.equal(obtain[index][field], detail[field], row.name + ' ' + field);
    }
  }
});
