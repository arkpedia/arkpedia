import { filterValues } from '@/lib/operators/rosterFilters';
import { foldForSearch } from '@/lib/search/searchNormalize';
import type { defaults } from './operators';
import type { Weapon } from './reference';

/** The operators who can use a weapon, beside it (pages/weapons/operators.tsx). */
export const weaponOperatorsPath = (id: string) => `/weapons/operators?weapon=${encodeURIComponent(id)}`;

export const weaponTypes = (weapons: Weapon[]) => [...new Set(weapons.map(weapon => weapon.type))].sort();

export function findWeapons(weapons: Weapon[], { q, rarity, type, sort }: Pick<typeof defaults, 'q' | 'rarity' | 'type' | 'sort'>) {
  const rarities = filterValues(rarity);
  const types = filterValues(type);
  const term = foldForSearch(q);
  return weapons.filter(weapon =>
    (!types.length || types.includes(weapon.type)) &&
    (!rarities.length || rarities.includes(String(weapon.rarity))) &&
    (!term || foldForSearch(weapon.name).includes(term) || weapon.skills.some(skill => foldForSearch(skill.name).includes(term)))
  ).sort((a, b) => {
    const score = sort === 'maxAtk' ? b.maxAtk - a.maxAtk : sort === 'name' ? 0 : b.rarity - a.rarity;
    return score || a.name.localeCompare(b.name, 'en');
  });
}
