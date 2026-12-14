import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAllHeadhuntingBanners } from '../../lib/gacha/headhuntingBannerData';
import { resolveGachaSimulatorBanners } from '../../lib/gacha/gachaBannerWindows';
import { bannerScheduleEvents } from '../../lib/schedule/bannerEvents';
import { currentEventRows } from '../../lib/schedule/eventRows';
import { PREDICTED_GAP_DAYS } from '../../lib/schedule/predictedGap';

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10).replaceAll('-', '/');

test('special headhunting dates reach the calendar without claiming a stage event or live forecast', () => {
  const previews = resolveGachaSimulatorBanners(getAllHeadhuntingBanners());
  const calendar = bannerScheduleEvents(previews);
  const joint = calendar.find(e => e.bannerName === '[jo] Joint Operation 23')!;
  assert.ok(joint);
  // CN dates moved by the localization gap the records measure (lib/schedule/localizationGap).
  const [cnStart, cnEnd] = getAllHeadhuntingBanners().find(b => b.name === joint.bannerName)!.cn_date!.split('–')
    .map(day => Date.parse(`${day.replaceAll('/', '-')}T00:00:00Z`) + PREDICTED_GAP_DAYS * DAY);
  assert.equal(joint.global.dateRange, `${ymd(cnStart)}–${ymd(cnEnd)}`);
  assert.match(joint.global.note!, /Estimated/);
  assert.equal(joint.poster, null);
  assert.ok(calendar.every(e => e.bannerName && (e.global.dateRange || /unannounced/.test(e.global.note ?? ''))));
  assert.ok(!calendar.some(e => e.name.includes('Persona 3 Reload')));
  const start = cnStart;
  const row = { name: joint.name, bannerName: joint.bannerName, poster: null, dateRange: joint.global.dateRange!, isPredicted: true,
    start, end: start + 14 * 86400000, pullBanner: null, featuredOperators: [] };
  assert.equal(currentEventRows([row], start + 86400000)[0].isOngoing, false);
  assert.equal(currentEventRows([{ ...row, isPredicted: false }], start + 86400000)[0].isOngoing, true);
  assert.equal(currentEventRows([row], row.end)[0].dateRange, 'Global date unannounced');
  assert.deepEqual(currentEventRows([{ ...row, isPredicted: false }], row.end), []);
});

test('an earlier release keeps JO22 operators and pulls only on the standalone banner', () => {
  const name = '[jo] Joint Operation 22';
  const lineup = [{ name: 'Lemuen', rarity: 6 as const }];
  const row = { name: 'Contingency Contract Obliteration', poster: null, dateRange: '', isPredicted: false, start: 1, end: 10,
    pullBanner: { name, end: 10 }, featuredOperators: lineup };
  const [event, banner] = currentEventRows([row, { ...row, name, bannerName: name }], 2);
  assert.deepEqual(event.featuredOperators, []);
  assert.equal(event.pullBannerName, null);
  assert.deepEqual(banner.featuredOperators, lineup);
  assert.equal(banner.pullBannerName, name);
  assert.deepEqual(row.featuredOperators, lineup);
});
