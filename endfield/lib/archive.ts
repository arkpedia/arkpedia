import { foldForSearch } from '@/lib/search/searchNormalize';

export const archiveSections = {
  patches: 'Versions', stories: 'Story art', characterStories: 'Operator story art',
  bosses: 'Bosses', gamemodes: 'Game modes', maps: 'Maps',
};

export type Section = keyof typeof archiveSections;
export const sectionKeys = Object.keys(archiveSections) as Section[];

// Older location searches and image links must keep opening the gallery directly.
export function interactiveMap(query: Partial<Record<'section' | 'view' | 'item' | 'q', string | string[]>>) {
  return query.section === 'maps' && query.view !== 'art' && !query.item && !query.q;
}

export interface Artwork {
  id: string;
  name: string;
  image: string;
  inGameName?: string;
  operator?: string;
  version?: string;
}

export function filterArt(items: Artwork[], q: string) {
  const term = foldForSearch(q);
  return term ? items.filter(item => [item.name, item.inGameName, item.operator].some(
    name => name && foldForSearch(name).includes(term),
  )) : items;
}
