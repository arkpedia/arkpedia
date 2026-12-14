import assert from 'node:assert/strict';
import test from 'node:test';
import { farmingEvent, farmingSchedule } from '../../lib/farming/eventStageDrops';
import { getEventMaterials } from '../../lib/schedule/eventMaterials';
import { eventCalendarWindow } from '../../lib/schedule/eventCalendarWindow';
import { PREDICTED_GAP_DAYS } from '../../lib/schedule/predictedGap';
import { regionalFarmingEvent, regionalFarmingWindows, resolveMaterialCountdowns, upcomingFarmingEvents, type FarmingWindows } from '../../lib/schedule/countdownWindows';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';
import type { RegionalSchedule } from '../../lib/time/regional';

const run: ScheduleEvent = {
  name: '[Rerun] Sample Rerun', year: 2027, poster: null,
  cn: { dateRange: '2026/11/01–2026/11/11', note: null },
  global: { dateRange: null, note: 'Global release unannounced' },
  tw: { dateRange: null, note: null },
  stageDrops: [
    { code: 'SM-10', materials: ['Grindstone'] },
    { code: 'SM-2', materials: ['Orirock', 'Ester'] },
    { code: 'SM-1', materials: ['Orirock'] },
  ],
};
const legacy = { Sample: { Aketon: 'SM-6', Grindstone: 'SM-7', 'Loxic Kohl': 'SM-8' } };
const result = farmingEvent(run, legacy)!;

test('an exact run supplies every repeatable stage and material, independently of store or guide recommendations', () => {
  assert.deepEqual(result.stages, [
    { stageCode: 'SM-1', material: 'Orirock' },
    { stageCode: 'SM-2', material: 'Orirock' },
    { stageCode: 'SM-2', material: 'Ester' },
    { stageCode: 'SM-10', material: 'Grindstone' },
  ]);
  assert.equal(result.event, run.name);
  const projected = eventCalendarWindow(run.global, run.cn, PREDICTED_GAP_DAYS)!;
  assert.deepEqual([result.start, result.end, result.releaseTiming], [+projected.start, +projected.end, 'cn-estimate']);
  assert.equal(result.estimated, true);
  assert.equal(farmingEvent({ ...run, stageDrops: [] }, legacy), null);
  assert.equal(farmingEvent({ ...run, bannerName: 'Joint Operation' }, legacy), null);
  assert.equal(farmingEvent({ ...run, modeId: 'permanent' }, legacy), null);
  assert.equal(farmingEvent({ ...run, cn: run.tw }, legacy), null);
});

test('older releases keep the three known drops and never conflate different non-Latin event names', async () => {
  const old = farmingEvent({ ...run, stageDrops: undefined }, legacy)!;
  assert.deepEqual(old.stages.map(s => s.stageCode), ['SM-6', 'SM-7', 'SM-8']);
  assert.equal(old.end, result.end);
  const table = { '恒远津梁': legacy.Sample };
  assert.equal(getEventMaterials('[Event] 恒远津梁', table), legacy.Sample);
  assert.equal(getEventMaterials('[Event] 视相博物馆：演化', table), null);
  assert.equal(getEventMaterials('[Event] ...', { '!!!': legacy.Sample }), null);
  assert.equal(await farmingSchedule('unavailable-release', undefined), null, 'never backfill with local records');
});

test('all farming opportunities stay visible until their own exclusive closes, without a horizon or a store-only row', () => {
  const next = { ...result, event: 'Next', start: result.end + 1, end: result.end + 2000 };
  const windows: FarmingWindows = {
    materials: {}, stageEvents: [next, result],
    eventStore: [{ event: 'Shop only', start: 1, end: next.end + 1 }],
  };
  const now = result.start - 60 * 86400000;
  assert.deepEqual(upcomingFarmingEvents(windows, now), [result, next]);
  assert.deepEqual(upcomingFarmingEvents(windows, result.start), [result, next]);
  assert.deepEqual(upcomingFarmingEvents(windows, result.end), [next]);
  assert.deepEqual(upcomingFarmingEvents(windows, next.end), []);
  assert.deepEqual(resolveMaterialCountdowns(windows, now), {}, 'early-stage drops never become recommended stages');
  assert.deepEqual(windows.stageEvents, [next, result]);
});

test('a regional opening replaces the estimate, shop hours stay independent and absent server dates remain qualified', () => {
  const own = { startAt: '2027-04-22T07:00:00Z', endAt: '2027-05-02T19:00:00Z',
    shopEndAt: '2027-05-09T19:00:00Z', timingSource: 'notice', status: 'announced' };
  const schedule: RegionalSchedule = { sources: {}, events: { [run.name]: own } };
  const stage = regionalFarmingEvent(result, schedule, 'jp');
  const windows = regionalFarmingWindows({ stageEvents: [result], eventStore: [result], materials: {} }, schedule, 'jp');
  assert.deepEqual(windows.stageEvents, [stage]);
  assert.deepEqual([stage.start, stage.end, stage.releaseTiming, stage.estimated],
    [Date.parse(own.startAt), Date.parse(own.endAt), 'confirmed', false]);
  assert.equal(windows.eventStore[0].end, Date.parse(own.shopEndAt));
  assert.deepEqual(upcomingFarmingEvents(windows, stage.end), []);
  assert.equal(regionalFarmingEvent(result, undefined, 'kr').releaseTiming, 'cn-estimate');
  assert.equal(regionalFarmingEvent(stage, undefined, 'kr').releaseTiming, 'global-fallback');
  assert.equal(regionalFarmingEvent(result, { sources: {}, events: { [run.name]: { ...own, status: 'datamined' } } }, 'jp').releaseTiming, 'datamined');
});
