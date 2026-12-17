import { foldForSearch, normalizeForSearch } from '@/lib/search/searchNormalize';
import { operatorHref, type OperatorSection } from '@/lib/operators/operatorHref';
import type { OperatorProfile } from './reference';
import { filterValues } from '@/lib/operators/rosterFilters';
import type { EndfieldDetails } from '@/lib/tier-list/endfieldPreview';

export interface Operator {
  id: string;
  name: string;
  rarity: number;
  image: string;
  details: EndfieldDetails;
}

export const statNames = {
  hp: 'HP', atk: 'ATK', strength: 'Strength', agility: 'Agility', intellect: 'Intellect', will: 'Will',
};
export const stats = Object.keys(statNames) as (keyof typeof statNames)[];
export const operatorSorts = [
  { value: 'rarity', label: 'Rarity' }, { value: 'name', label: 'Name' },
  ...stats.map(value => ({ value, label: statNames[value] })),
];
export const formatStat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format;

export function operatorSlug(name: string) {
  return normalizeForSearch(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
export function operatorPath(name: string, section: OperatorSection | null = null) {
  return operatorHref(operatorSlug(name), section);
}

// Keep the directory lightweight. Full skill descriptions and profiles stay on their detail pages.
export function summary({ id, name, image, rarity, details }: Operator, profile?: OperatorProfile) {
  const { profession, element, stats, skills } = details;
  return { id, name, image, rarity, profession, element, stats, type: profile?.weaponType ?? '', tags: profile?.tags ?? [], skills: skills.map(({ name, kind }) => ({ name, kind })) };
}
export type OperatorSummary = ReturnType<typeof summary>;

export const defaults = { q: '', rarity: 'all', class: 'all', element: 'all', type: 'all', role: 'all', sort: 'rarity' };

export function roster(operators: OperatorSummary[], filters: typeof defaults) {
  const query = foldForSearch(filters.q);
  const rarities = filterValues(filters.rarity);
  const classes = filterValues(filters.class);
  const elements = filterValues(filters.element);
  const weapons = filterValues(filters.type);
  const roles = filterValues(filters.role);
  const sortStat = stats.find(key => key === filters.sort);
  return operators.filter(op =>
    (!query || foldForSearch(op.name).includes(query) || op.skills.some(skill => foldForSearch(skill.name).includes(query))) &&
    (!rarities.length || rarities.includes(String(op.rarity))) &&
    (!classes.length || classes.includes(op.profession)) &&
    (!weapons.length || weapons.includes(op.type)) &&
    (!roles.length || roles.some(role => op.tags.includes(role))) &&
    (!elements.length || elements.includes(op.element))
  ).sort((a, b) => {
    const score = sortStat ? b.stats[sortStat] - a.stats[sortStat] : filters.sort === 'name' ? 0 : b.rarity - a.rarity;
    return score || a.name.localeCompare(b.name, 'en');
  });
}

export function matchedSkill(op: OperatorSummary, query: string) {
  const folded = foldForSearch(query);
  if (!folded || foldForSearch(op.name).includes(folded)) return;
  return op.skills.find(skill => foldForSearch(skill.name).includes(folded));
}
