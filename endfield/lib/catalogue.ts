import data from '@/data/endfield-tier-list.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { isEndfieldDetails } from '@/lib/tier-list/endfieldPreview';
import type { Face } from './calendar';
import { operatorPath, operatorSlug, type Operator } from './operators';

// Build input only. Share the combat contract with both of Arkpedia's existing makers.
export function readOperators(): Operator[] {
  const used = new Set<string>();
  return data.operators.map(({ id, name, rarity, image, details }) => {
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
export function readFaces(): Record<string, Face> {
  return Object.fromEntries(readOperators().map(({ id, name, rarity, image, details }) =>
    [id, { name, href: operatorPath(name), image, rarity, profession: details.profession, element: details.element }]));
}

export function storyPath(id: string) {
  return `/archive?section=characterStories&item=${encodeURIComponent(id)}`;
}
