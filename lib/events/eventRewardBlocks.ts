import { getEventRewards, wikiStoreBlocks, type EventRewardBlock, type EventStoresFile } from './loadEventsData';

/** One store selection for the event page and planner. A rerun never inherits
 * the original shop. The event's own import only fills an absent wiki store. */
export function eventRewardBlocks(name: string, entry: EventStoresFile['events'][string] | undefined,
  storeNames: Record<string, string> = {}, fallback?: EventRewardBlock | EventRewardBlock[] | null): EventRewardBlock[] {
  if (entry?.stores.length) return wikiStoreBlocks(entry.stores, entry.region);
  const stores = fallback === undefined ? getEventRewards(name) : !fallback ? [] : Array.isArray(fallback) ? fallback : [fallback];
  return stores.map(store => ({ ...store, items: store.items.map(item => ({ ...item, name: storeNames[item.name] ?? item.name })) }));
}
