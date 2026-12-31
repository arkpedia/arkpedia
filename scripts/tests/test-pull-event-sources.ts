import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readShippedTable } from '../../lib/content/shippedTable';
import { announcedRewards } from '../../lib/events/announcements';
import { eventRewardBlocks } from '@/lib/events/eventRewardBlocks';
import { type EventStoresFile } from '../../lib/events/loadEventsData';
import { EVENTS_STORE, prayDays, type EventRewardsFile } from '../../lib/events/tableRewards';
import { getEventCalendar } from '../../lib/home/frontPageContent';
import { currentPullPlan } from '../../lib/pulls/currentPlan';
import { compileLoginOrundum } from '../../lib/pulls/eventOrundumServer';
import { loginOrundumByDate } from '../../lib/pulls/eventOrundum';
import { eventBudget, type EventRewardTables } from '../../lib/pulls/eventRewardsServer';
import { bannerHaul, eventRewardsEnd, type BacklogSources } from '../../lib/pulls/pulls';
import { getPullEventSchedule, resolvePullEventSchedule } from '../../lib/pulls/schedule';
import { readBundledBacklogSources } from '../../lib/pulls/sources';
import { wishingWallOrundum } from '../../lib/pulls/wishingWall';
import type { ScheduleEvent } from '../../lib/schedule/scheduleTypes';
import { regionalPullEvents } from '../../lib/time/regional';

test('all projected and datamined event-page clears, ordinary stock and walls reach the planner exactly once', async () => {
  const events = await getPullEventSchedule(await readBundledBacklogSources());
  const rewards = await readShippedTable<EventRewardsFile>('event-rewards.json');
  const stores = await readShippedTable<EventStoresFile>('event-stores.json');
  assert.equal(new Set(events.map(event => event.name)).size, events.length);
  for (const window of getEventCalendar().filter(row => row.isPredicted || row.releaseTiming === 'datamined')) {
    const name = window.name;
    const groups = announcedRewards(name, rewards.events[name]?.groups ?? []).groups;
    const op = groups.filter(g => g.kind === 'first-clear').flatMap(g => g.items)
      .reduce((n, item) => n + (item.id === '4002' ? item.count : 0), 0);
    const shops = eventRewardBlocks(name, stores.events[name], rewards.storeNames).filter(r => r.type === EVENTS_STORE);
    const permits = shops.flatMap(shop => shop.items).filter(i => i.name === 'Headhunting Permit' || i.id === '7004')
      .reduce((n, item) => n + (Number(item.stock ?? '1') || 0) * Number(item.reward_quantity) * (item.id === '7004' ? 10 : 1), 0);
    const days = groups.filter(g => g.kind === 'pray').reduce((n, g) => n + prayDays(g), 0);
    if (!op && !permits && !days) continue;
    const row = events.find(e => e.name === name);
    assert.ok(row, name);
    assert.deepEqual([row.startAt, row.endAt, row.releaseTiming],
      [window.start.toISOString(), window.end.toISOString(), window.releaseTiming], name);
    assert.equal(row.op, op, name);
    if (shops.length) assert.equal(row.shopPermits, permits, name);
    assert.equal(row.wishOrundum, wishingWallOrundum(days, 'minimum'), name);
    assert.equal(bannerHaul([row], window.end, { cleared: new Set(), wishingWallMode: 'average' }).wishOrundum,
      wishingWallOrundum(days, 'average'), name);
  }
});

const event: ScheduleEvent = { name: 'Projected rerun', year: 2030, poster: null,
  cn: { dateRange: '2030/01/01–2030/01/15', note: null }, global: { dateRange: null, note: null }, tw: { dateRange: null, note: null } };
const tables: EventRewardTables = {
  rewards: { events: { [event.name]: { region: 'CN', groups: [
    { kind: 'first-clear', title: 'Stages', source: 'CN stage_table act91sre', items: [{ id: '4002', name: 'Originite Prime', count: 28, kind: 'currency' }] },
    { kind: 'pray', title: 'Wall', source: 'CN activity_table act91pray', items: [], days: 14 },
    { kind: 'login', title: 'Login', source: 'CN activity_table act100sign', items: [], start: '2030-01-01T04:00:00Z', end: '2030-01-15T04:00:00Z',
      daily: [[], [{ id: '4002', count: 6, kind: 'currency', name: 'Originite Prime' },
        { id: '7003', count: 2, kind: 'permit', name: 'Headhunting Permit' },
        { id: '4003', count: 200, kind: 'currency', name: 'Orundum' },
        { id: 'classic_gacha', count: 7, kind: 'permit', name: 'Kernel Headhunting Permit' }]] },
  ] } } },
  stores: { events: { [event.name]: { region: 'CN', stores: [{ name: 'Store', currency: 'Tokens', items: [
    { name: 'Headhunting Permit', id: '7003', quantity: 1, stock: '3', price: 5, type: 'material' },
    { name: 'Headhunting Permit', id: '7003', quantity: 1, stock: '∞', price: 5, type: 'material' },
    { name: 'Full Moon Headhunting Permit', quantity: 10, stock: '1', price: 1, type: 'material' },
  ] }] } } },
};

test('event-page inventory supersedes old allowances without converting limited permits or counting login OP twice', () => {
  const legacy = { op: 42, shopPermits: 5, wishDays: 12, wishActId: null };
  const budget = eventBudget(event, tables, legacy);
  assert.deepEqual([budget.op, budget.shopPermits, budget.wishDays, budget.cnAct], [28, 3, 14, 'act91sre']);
  const removed = structuredClone(tables);
  removed.rewards.events[event.name].groups = [];
  const updated = eventBudget(event, removed, legacy);
  assert.deepEqual([updated.op, updated.wishDays], [0, 0]);
  const noStock = structuredClone(tables);
  noStock.stores.events[event.name].stores[0].items = [];
  assert.equal(eventBudget(event, noStock, legacy).shopPermits, 0);
  assert.equal(eventBudget(event, { ...tables, stores: { events: {} } }, legacy).shopPermits, 5);
  const login = compileLoginOrundum([event], tables.rewards);
  const before = new Date(Date.parse(login[0].startAt) - 1);
  const end = new Date(login[0].endAt);
  const unlocked = loginOrundumByDate(login, before, end, undefined, 'en');
  assert.deepEqual(unlocked.map(r => [r.resource, r.amount]), [[undefined, 200], ['originitePrime', 6], ['permits', 2]]);
  const id = 'free:act100sign:2';
  assert.deepEqual(loginOrundumByDate(login, before, end, { known: [id], claimed: [id] }, 'en'), []);
  assert.deepEqual(loginOrundumByDate(login, end, end, undefined, 'en'), []);
});

test('one projection follows regional overrides, extended shop deadlines, claimed stock and cleared reruns', () => {
  const backlog = { playable: [] } as unknown as BacklogSources;
  const [row] = resolvePullEventSchedule([event], backlog, tables);
  assert.equal(row.releaseTiming, 'cn-estimate');
  const window = { startAt: '2030-07-14T11:00:00Z', endAt: '2030-07-28T11:00:00Z',
    shopEndAt: '2030-08-03T11:00:00Z', status: 'datamined', timingSource: 'client' };
  const schedule = { sources: {}, events: { [event.name]: window } };
  const [local] = regionalPullEvents([row], schedule, 'jp');
  assert.equal(local.releaseTiming, 'datamined');
  assert.equal(local.endAt, window.endAt);
  assert.equal(regionalPullEvents([{ ...row, releaseTiming: 'confirmed' }], undefined, 'kr')[0].releaseTiming, 'global-fallback');
  const by = new Date('2030-08-01T11:00:00Z');
  const props = { scheduledBanners: [], bannerOdds: {}, skinCollections: [], scheduledEvents: [row],
    __contentTables: { 'regional-schedules': { servers: { jp: schedule } } } };
  // A later server render must not discard the history needed by a reader
  // reconciling purchases from the interval after the stages closed.
  const history = currentPullPlan(props, Date.parse(window.shopEndAt) + 1).scheduledEvents;
  const shops = regionalPullEvents(history, schedule, 'jp');
  assert.equal(shops.filter(e => eventRewardsEnd(e) > +by).length, 1);
  assert.equal(shops.filter(e => eventRewardsEnd(e) > Date.parse(window.shopEndAt)).length, 0);
  const haul = bannerHaul([local], by, { now: by, cleared: new Set([event.name]), collectedPermits: { act91sre: 1 } });
  assert.deepEqual([haul.op, haul.permits, haul.wishOrundum], [0, 2, 0]);
});
