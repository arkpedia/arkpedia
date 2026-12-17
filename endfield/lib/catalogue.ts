import type data from '@/data/endfield-tier-list.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { isEndfieldDetails } from '@/lib/tier-list/endfieldPreview';
import type { Face } from './calendar';
import { operatorPath, operatorSlug, type Operator } from './operators';

/** data/endfield-tier-list.json: the operators, and the art Arkpedia's makers and the archive share. */
export type Catalogue = typeof data;

/** Every operator, checked: each has a page address of its own and the combat facts both makers draw. */
export function operatorsOf(catalogue: Pick<Catalogue, 'operators'>): Operator[] {
  const used = new Set<string>();
  return catalogue.operators.map(({ id, name, rarity, image, details }) => {
    const slug = operatorSlug(name);
    if (!slug || used.has(slug) || used.has(id) || !isEndfieldDetails(details)) {
      throw new Error(`Invalid or duplicate Endfield operator: ${id} (${name})`);
    }
    used.add(id);
    used.add(slug);
    return { id, name, rarity, image: encodeAssetPath(image), details };
  });
}

/** The operators by id, as a banner or the calendar draws one. */
export function facesOf(operators: Operator[]): Record<string, Face> {
  return Object.fromEntries(operators.map(({ id, name, rarity, image, details }) =>
    [id, { name, href: operatorPath(name), image, rarity, profession: details.profession, element: details.element }]));
}

export function storyPath(id: string) {
  return `/archive?section=characterStories&item=${encodeURIComponent(id)}`;
}
