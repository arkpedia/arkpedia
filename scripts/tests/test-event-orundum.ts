import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginOrundumByDate, eventOrundumExtras, selectEventRewardNotice, type AnnouncedOrundum, type LoginOrundum } from '../../lib/pulls/eventOrundum';
import { linkedBannerEvent } from '../../lib/gacha/banner-event-links.mjs';
import { compileEventRewardNotices } from '../../lib/pulls/eventOrundumServer';
import type { EventRewardsFile } from '../../lib/events/tableRewards';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';
import type { PullEventReward } from '../../lib/pulls/pulls';

const date = (day: string) => new Date(`2026-11-${day}T14:00:00Z`);
const reward: LoginOrundum = { event: 'Thunder', label: 'Sign-in', activity: 'act58sign',
  startAt: '2026-11-16T15:00:00Z', endAt: '2026-11-30T11:00:00Z',
  estimated: false, daily: [0, 200, 0, 200, 0, 0, 200] };

test('login income unlocks by sign-in day and excludes previously claimed and expired Orundum', () => {
  assert.equal(loginOrundumByDate([reward], date('16'), date('17'), undefined, 'en')[0].amount, 200);
  assert.equal(loginOrundumByDate([reward], date('16'), date('23'), undefined, 'en')[0].amount, 600);
  assert.equal(loginOrundumByDate([reward], date('24'), date('30'), undefined, 'en').length, 0);
  const claims = { known: ['free:act58sign:1', 'free:act58sign:2'], claimed: ['free:act58sign:1', 'free:act58sign:2'] };
  assert.equal(loginOrundumByDate([reward], date('20'), date('25'), claims, 'en')[0].amount, 400);
  assert.equal(loginOrundumByDate([reward], date('30'), date('30'), claims, 'en').length, 0);
  assert.equal(loginOrundumByDate([reward], date('16'), date('23'), undefined, 'jp').length, 0);
});

test('optional rerun stock and announced mail keep separate windows and regional eligibility', () => {
  const rerun = { rerun: true, name: 'Test rerun', cnAct: 'act9sre', startAt: '2026-11-10T15:00:00Z',
    endAt: '2026-11-20T11:00:00Z', shopEndAt: '2026-11-24T11:00:00Z' } as PullEventReward;
  const mail: AnnouncedOrundum = { id: 'test', server: 'en', kind: 'maintenance', title: 'Maintenance', source: 'https://www.arknights.global/news/1',
    amount: 200, eligibility: 'Registered before maintenance', startAt: '2026-11-20T15:00:00Z', endAt: null };
  assert.deepEqual(eventOrundumExtras([rerun], [mail], date('19'), 'en').map(row => [row.id, row.amount]), [['purple:act9sre', 2000], ['mail:test', 200]]);
  assert.deepEqual(eventOrundumExtras([rerun], [mail], date('22'), 'en').map(row => row.id), ['purple:act9sre']);
  assert.deepEqual(eventOrundumExtras([], [mail], date('19'), 'kr'), []);
});

test('event reward notices follow the same event from CN to Global', () => {
  const cn = 'https://ak.hypergryph.com/news/2819';
  const global = 'https://www.arknights.global/news/5229';
  const event: ScheduleEvent = { name: reward.event, poster: null, year: 2026,
    cn: { dateRange: null, note: null }, global: { dateRange: null, note: null }, tw: { dateRange: null, note: null } };
  const file = { events: { [event.name]: { groups: [
    { kind: 'packs', title: 'Event announcement', source: cn, items: [] },
    { kind: 'notice', title: 'Original run', source: global, inherited: 'Original event', items: [] },
    { kind: 'notice', title: 'Unofficial summary', source: 'https://arknights.global.example/news/1', items: [] },
  ] } } } as EventRewardsFile;
  const estimated = compileEventRewardNotices([event], file, [reward]);
  assert.deepEqual(selectEventRewardNotice(estimated[event.name], 'en'), { url: cn, region: 'CN' });

  const announced = compileEventRewardNotices([{ ...event, global: { ...event.global, timingSource: global } }], file, [reward]);
  assert.deepEqual(selectEventRewardNotice(announced[event.name], 'en'), { url: global, region: 'Global' });
  assert.deepEqual(selectEventRewardNotice(announced[event.name], 'cn'), { url: cn, region: 'CN' });

  const rerun = { ...event, name: '[Rerun] A Flurry to the Flame Rerun' };
  const archived = compileEventRewardNotices([rerun], file, []);
  assert.deepEqual(selectEventRewardNotice(archived[rerun.name], 'en'),
    { url: 'https://ak.hypergryph.com/news/9699', region: 'CN' });
  const live = compileEventRewardNotices([{ ...rerun, global: { ...rerun.global, timingSource: global } }], file, []);
  assert.deepEqual(selectEventRewardNotice(live[rerun.name], 'en'), { url: global, region: 'Global' });
});

test('Talulah’s source-linked pool survives catalogue refresh and respects explicit links', () => {
  assert.equal(linkedBannerEvent({ cnPoolId: 'LIMITED_79_0_1' }), "[Side Story – Celebration] Vremya, v Put'!");
  assert.equal(linkedBannerEvent({ cnPoolId: 'LIMITED_79_0_1', linked_event: 'Official title' }), 'Official title');
  assert.equal(linkedBannerEvent({ cnPoolId: 'LIMITED_79_0_2' }), null);
});
