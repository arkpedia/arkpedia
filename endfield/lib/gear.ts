import { foldForSearch } from '@/lib/search/searchNormalize';
import type { Gear, GearSet, GearStat } from './build';

export const defaults = { q: '', type: '', set: '', main: '', sub: '', bonus: '' };
export type Filters = typeof defaults;
export const lineTypes = ['main', 'sub', 'bonus'] as const;
export const types = ['Armor', 'Gloves', 'Kit'];
export const number = (value: number) => value.toLocaleString('de-CH', { maximumFractionDigits: 2 }).replaceAll('’', "'");
export const amount = (stat: GearStat, rank: number) => number(stat.values[rank] ?? stat.values[0]) + (stat.percent ? '%' : '');

// The catalogue uses both ULT and Ultimate, and players commonly type "crit rate".
const term = (value: string) => foldForSearch(value)
  .replaceAll('ultimate', 'ult').replaceAll('ultgain', 'ult').replaceAll('critical', 'crit')
  .replaceAll('damage', 'dmg');

export function gearIndex(gear: Gear[], sets: GearSet[]) {
  const bySet = new Map(sets.map(set => [set.id, set]));
  return gear.map(item => {
    const set = bySet.get(item.set);
    const search = term([item.name, item.type, set?.name, set?.description, ...item.stats.map(s => s.name)].join(' '));
    return { item, set, search };
  }).sort((a, b) => b.item.level - a.item.level || b.item.rarity - a.item.rarity ||
    Number(!a.set) - Number(!b.set) || (a.set?.name ?? '').localeCompare(b.set?.name ?? '') || types.indexOf(a.item.type) - types.indexOf(b.item.type) ||
    a.item.name.localeCompare(b.item.name));
}

export function findGear(rows: ReturnType<typeof gearIndex>, filters: Filters) {
  const q = term(filters.q);
  return rows.filter(({ item, search }) =>
    (!filters.type || item.type === filters.type) &&
    (!filters.set || (item.set || 'none') === filters.set) &&
    lineTypes.every((key, index) => !filters[key] || item.stats.some(s => s.index === index + 1 && s.name === filters[key])) &&
    (!q || search.includes(q)));
}
