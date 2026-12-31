import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { serverCalendarTime } from '@/lib/time/servers.mjs';
import type { SkinCollection } from '@/lib/pulls/skinCollections';

/** Old projections encode the event's opening day in the collection ID.
 * Keep the ID and each rotation's offset. Explicit sale instants always win. */
export function alignSkinCollections(collections: SkinCollection[], calendar: readonly { name: string; start: number }[]) {
  const starts = new Map(calendar.map(row => [row.name, row.start]));
  return collections.map(shop => {
    if (!shop.estimated || shop.startAt || shop.endAt || shop.sourceRegion === 'global') return shop;
    const [name, original] = shop.id.split(' / ');
    const start = starts.get(name);
    if (!start || !Number.isFinite(start) || !/^\d{4}-\d{2}-\d{2}$/.test(original)) return shop;
    const day = serverCalendarTime(new Date(start), 'en').toISOString().slice(0, 10);
    const delta = Date.parse(day) - Date.parse(original);
    if (!delta || !Number.isFinite(Date.parse(shop.start)) || !Number.isFinite(Date.parse(shop.end))) return shop;
    const shift = (value: string) => new Date(Date.parse(value) + delta).toISOString().slice(0, 10);
    return { ...shop, start: shift(shop.start), end: shift(shop.end) };
  }).sort((a, b) => a.start.localeCompare(b.start) || b.featuredIds.length - a.featuredIds.length || a.name.localeCompare(b.name));
}

export async function alignReleasedSkinCollections(page: object, collections: SkinCollection[], release?: Parameters<typeof readReleasedSchedule>[1]) {
  if (!collections.some(row => row.estimated && !row.startAt)) return collections;
  const schedule = await readReleasedSchedule(page, release);
  return schedule ? alignSkinCollections(collections, schedule.eventRows) : collections;
}
