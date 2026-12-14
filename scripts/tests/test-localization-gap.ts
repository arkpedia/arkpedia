import assert from 'node:assert/strict';
import test from 'node:test';
import { FALLBACK_GAP_DAYS, GAP_SAMPLE_SIZE, localizationGapDays, type GapEvent } from '../../lib/schedule/localizationGap';
import { eventCalendarWindow } from '../../lib/schedule/eventCalendarWindow';
import { parseGameWindow } from '../../lib/schedule/gameWindow';
import { PREDICTED_GAP_DAYS } from '../../lib/schedule/predictedGap';

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10).replaceAll('-', '/');
/** An event whose Global run starts `gap` days after its CN run; CN runs 14 days from `cnStart`. */
const pair = (cnStart: string, gap: number, global: Partial<GapEvent['global']> = {}): GapEvent => {
  const cn = Date.parse(`${cnStart.replaceAll('/', '-')}T00:00:00Z`);
  return {
    cn: { dateRange: `${ymd(cn)}–${ymd(cn + 14 * DAY)}`, note: null },
    global: { dateRange: `${ymd(cn + gap * DAY)}–${ymd(cn + (gap + 14) * DAY)}`, note: null, ...global },
  };
};
const series = (gaps: number[], from = Date.UTC(2024, 0, 1)) => gaps.map((gap, i) => pair(ymd(from + i * 20 * DAY), gap));

test('the gap is the median of the latest confirmed pairs, by Global start', () => {
  // Older pairs ran 200 days behind; only the latest GAP_SAMPLE_SIZE count.
  const events = [...series(Array(8).fill(200)), ...series([160, 162, 164, 166, 168, 170, 172, 174, 176, 300], Date.UTC(2025, 6, 1))];
  assert.equal(GAP_SAMPLE_SIZE, 10);
  assert.equal(localizationGapDays(events), 169); // (168 + 170) / 2; one 300-day outlier does not move it
  assert.equal(localizationGapDays(series([160, 161, 170, 171, 180])), 170); // odd count: the middle value
  assert.equal(localizationGapDays(series([166, 167])), FALLBACK_GAP_DAYS); // too few pairs to measure
});

test('estimates, Global-first events, permanent modes and unreadable ranges never count', () => {
  const base = series([165, 165, 165, 165, 165]);
  const late = Date.UTC(2026, 0, 1);
  const ignored: GapEvent[] = [
    pair(ymd(late), 300, { note: 'ESTIMATED Global date, not officially confirmed' }),
    pair(ymd(late + 20 * DAY), 300, { releaseTiming: 'cn-estimate' }),
    pair(ymd(late + 40 * DAY), -10),
    { ...pair(ymd(late + 60 * DAY), 300), modeId: 'permanent' },
    { cn: { dateRange: 'TBA' }, global: { dateRange: '2026/09/01–2026/09/10' } },
    { cn: { dateRange: '2026/03/01–2026/03/10' }, global: null },
  ];
  assert.equal(localizationGapDays([...base, ...ignored]), 165);
  // A datamined client window is evidence, not a guess.
  const datamined = pair(ymd(late), 150, { startAt: '2026-06-01T08:00:00-07:00', status: 'datamined' });
  assert.equal(localizationGapDays([...series([150, 150, 150, 150]), datamined]), 150);
});

test('the site projects CN-only events with the gap its own records measure', () => {
  assert.ok(Number.isInteger(PREDICTED_GAP_DAYS) && PREDICTED_GAP_DAYS > 90 && PREDICTED_GAP_DAYS < 270, `${PREDICTED_GAP_DAYS}`);
  const cn = { dateRange: '2026/11/01–2026/11/15' };
  const window = eventCalendarWindow(null, cn, PREDICTED_GAP_DAYS)!;
  assert.equal(window.releaseTiming, 'cn-estimate');
  assert.equal(+window.start - +parseGameWindow(cn.dateRange)!.start, PREDICTED_GAP_DAYS * DAY);
});
