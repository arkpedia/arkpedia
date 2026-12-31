import { announcedRewards } from '@/lib/events/announcements';
import { eventRewardBlocks } from '@/lib/events/eventRewardBlocks';
import { type EventRewardBlock, type EventStoresFile } from '@/lib/events/loadEventsData';
import { parseRewardQuantity, totalRewards } from '@/lib/events/rewardTotals';
import { EVENTS_STORE, prayDays, tableRewardStores, type EventRewardsFile } from '@/lib/events/tableRewards';
import { wishingWallOrundum } from './wishingWall';
import { getPredictedGapDays } from '@/lib/schedule/globalEvidenceServer';
import { eventCalendarWindow } from '@/lib/schedule/eventCalendarWindow';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import type { ReleaseTiming } from '@/lib/time/releaseTiming';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import eventRewards from '@/data/pull-event-rewards.json';
import { pullBannerKey } from './scheduledBanners';
import { rerunBacklogEvent, type BacklogSources, type PullEventReward } from './pulls';

export interface EventRewardTables {
  rewards: EventRewardsFile;
  stores: EventStoresFile;
}
export interface EventRecord {
  name: string;
  activityId?: string;
  rewards?: EventRewardBlock | EventRewardBlock[] | null;
}

type LegacyReward = Pick<PullEventReward, 'op' | 'shopPermits' | 'wishActId' | 'wishDays' | 'cnAct'>;

/** The event page's finite-stock totals, restricted to first clears, ordinary
 * event-shop permits and Wishing Walls. Login grants and restricted tickets
 * have independent claim windows. An explicit event inventory takes precedence
 * over the old snapshot even when a reward has since been removed. */
export function eventBudget(record: EventRecord, tables: EventRewardTables, legacy?: LegacyReward) {
  const entry = tables.rewards.events[record.name];
  const groups = announcedRewards(record.name, entry?.groups ?? []).groups;
  const clears = groups.filter(group => group.kind === 'first-clear');
  const op = entry || clears.length ? totalRewards(tableRewardStores(clears, () => null))
    .find(item => item.name === 'Originite Prime')?.total ?? 0 : legacy?.op ?? 0;
  const opSource: PullEventReward['opSource'] = !op ? 'none'
    : !clears.length || entry?.region === 'CN' || clears.some(group => group.region === 'CN') ? 'cn' : 'global';
  const shop = tables.stores.events[record.name];
  const stores = eventRewardBlocks(record.name, shop, tables.rewards.storeNames, record.rewards ?? null)
    .filter(store => store.type === EVENTS_STORE);
  // A published shop with no permits means zero, even when the previous
  // allowance was three. Missing shops may still have a sourced exchange.
  const shopPermits = stores.length ? totalRewards(stores.map(store => ({
    type: store.type, name: store.name,
    items: store.items.map(item => ({ name: item.id === '7003' || item.id === '7004' ? 'Headhunting Permit' : item.name,
      quantity: parseRewardQuantity(item.reward_quantity ?? 1) * (item.id === '7004' ? 10 : 1),
      stock: item.stock ?? '1', price: null, currency: store.currency, iconPath: null })),
  }))).find(item => item.name === 'Headhunting Permit')?.total ?? 0 : legacy?.shopPermits ?? 0;
  const walls = groups.filter(group => group.kind === 'pray');
  const wishDays = entry || walls.length ? walls.reduce((sum, group) => sum + prayDays(group), 0) : legacy?.wishDays ?? 0;
  const wishActId = wishDays ? walls[0]?.source.match(/activity_table ([\w-]+)$/)?.[1] ?? legacy?.wishActId ?? null : null;
  const cnAct = record.activityId ?? legacy?.cnAct ?? clears.find(group => !group.inherited)?.source.match(/stage_table ([\w-]+)$/)?.[1] ?? null;
  return { op, opSource, shopPermits, cnAct, wishActId, wishDays, wishOrundum: wishingWallOrundum(wishDays, 'minimum') };
}

export type RewardWindow = { name: string; start: Date | number; end: Date | number; releaseTiming?: ReleaseTiming };

/** Use calendar windows, including projections, independently of any
 * headhunting banner. Never borrow a date from an old reward snapshot. */
export function scheduledEventRewards(current: readonly (ScheduleEvent & EventRecord)[], backlog: BacklogSources,
  tables?: EventRewardTables, calendar?: readonly RewardWindow[]): PullEventReward[] {
  const windows = calendar && new Map(calendar.map(row => [row.name, row]));
  const legacy = new Map(eventRewards.map(row => [pullBannerKey(row.event), row]));
  const day = (date: Date) => serverCalendarTime(date, 'en').toISOString().slice(0, 10);
  return current.flatMap((record): PullEventReward[] => {
    if (record.bannerName || record.modeId) return [];
    const window = windows ? windows.get(record.name) : eventCalendarWindow(record.global, record.cn, getPredictedGapDays());
    if (!window || !(+window.end > +window.start)) return [];
    const previous = legacy.get(pullBannerKey(record.name));
    const reward = tables ? eventBudget(record, tables, previous) : previous && { ...previous, opSource: 'cn' as const };
    if (!reward || (!reward.op && !reward.shopPermits && !reward.wishOrundum)) return [];
    const { name, global } = record;
    const start = new Date(window.start), end = new Date(window.end);
    const { cnAct, op, opSource, shopPermits, wishActId, wishDays, wishOrundum } = reward;
    return [{
      name, event: name, start: day(start), end: day(end), startAt: start.toISOString(), endAt: end.toISOString(),
      ...(window.releaseTiming ? { releaseTiming: window.releaseTiming } : {}),
      rerun: /rerun/i.test(name), op, opSource, hasShop: shopPermits > 0, shopPermits,
      ...(shopPermits ? { shopSource: tables?.stores.events[name]?.region === 'Global' ? 'global' : 'cn' } : {}),
      inBacklog: rerunBacklogEvent({ name, event: name }, backlog.playable) !== undefined,
      ...(global.shopEndAt ? { shopEndAt: global.shopEndAt } : {}),
      wishActId, wishDays, wishOrundum,
      ...(cnAct ? { cnAct } : {}),
    }];
  }).sort((a,b) => a.start.localeCompare(b.start));
}
