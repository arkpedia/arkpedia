import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localReset, serverTime, serverZone } from '../../endfield/lib/server';

for (const [server, zone, utcHour] of [['americas', 'UTC−5', 9], ['asia', 'UTC+8', 20]] as const) {
  test(`Endfield ${server} resets at 04:00 ${zone} even across year-end and DST changes`, () => {
    assert.equal(serverZone(server), zone);
    for (const day of ['2026-03-08', '2026-07-01', '2026-11-01', '2026-12-31']) {
      const reset = Date.parse(`${day}T${String(utcHour).padStart(2, '0')}:00:00Z`);
      const tomorrow = reset + 86_400_000;
      assert.deepEqual(serverTime(reset - 1, server), { clock: '03:59', reset, remaining: '0h 01m' });
      assert.deepEqual(serverTime(reset, server), { clock: '04:00', reset: tomorrow, remaining: '24h 00m' });
      assert.deepEqual(serverTime(reset + 60_000, server), { clock: '04:01', reset: tomorrow, remaining: '23h 59m' });
    }
  });
}

test('Switching game servers changes both the wall clock and the next daily reset', () => {
  const now = Date.parse('2026-12-31T16:00:30Z');
  assert.deepEqual(serverTime(now, 'americas'), { clock: '11:00', reset: Date.parse('2027-01-01T09:00Z'), remaining: '17h 00m' });
  assert.deepEqual(serverTime(now, 'asia'), { clock: '00:00', reset: Date.parse('2026-12-31T20:00Z'), remaining: '4h 00m' });
});

test('The local reset uses the reader’s weekday and offset at the reset instant', () => {
  const spring = serverTime(Date.parse('2026-03-29T00:30Z'), 'americas');
  const autumn = serverTime(Date.parse('2026-10-25T00:30Z'), 'americas');
  assert.match(localReset(spring.reset, 'Europe/Zurich'), /Sun.*11:00/);
  assert.match(localReset(autumn.reset, 'Europe/Zurich'), /Sun.*10:00/);
  const asia = serverTime(Date.parse('2026-12-31T18:00Z'), 'asia');
  assert.match(localReset(asia.reset, 'Asia/Tokyo'), /Fri.*05:00/);
});
