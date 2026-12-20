import { unpackPageProps } from '@/lib/content/pageRows';
import {
  galleryDates, galleryModelUrl, galleryText, restoreSkinGalleryPage,
  type GalleryRefs, type GalleryRows, type Outfit, type SkinGalleryPage,
} from './skinGalleryRows';
import { packSkinPage } from './skinPageRows';
import type { Skin } from './skinTypes';

/** Work in catalogue order, before row packing groups outfits by optional fields.
 * The first occurrence stays literal. No reference depends on another reference. */
function compactSkins(skins: Skin[], refs: GalleryRefs) {
  const first = {
    release: new Map<string, number>(),
    howToObtain: new Map<string, number>(),
    illustrator: new Map<string, number>(),
  };
  const prefixes = new Map<string, number>();
  return skins.map((skin, i): Outfit => {
    const row: Outfit = { ...skin };
    for (const key of galleryText) {
      const value = skin[key];
      if (typeof value !== 'string') continue;
      const index = first[key].get(value);
      if (index === undefined) first[key].set(value, i);
      else row[key] = index;
    }
    if (skin.name && typeof skin.code === 'string' && skin.code.endsWith(skin.name)) {
      const prefix = skin.code.slice(0, -skin.name.length);
      if (!prefixes.has(prefix)) prefixes.set(prefix, refs.codes.push(prefix) - 1);
      row.code = prefixes.get(prefix)!;
    }
    // Store whole hours directly. A negative value carries exact, unrounded seconds.
    for (const key of galleryDates) {
      const value = skin[key];
      if (typeof value === 'number') row[key] = value % 3600 === 0 ? value / 3600 : -value;
    }
    return row;
  });
}

function compactArt(art: Record<string, string>, refs: GalleryRefs) {
  const model = /^(https:\/\/raw\.githubusercontent\.com\/arkpedia\/arkpedia-l2d-assets\/[a-f0-9]{40}\/models\/)[^/]+\/([a-f0-9]{12})\/model\.json$/;
  return Object.fromEntries(Object.entries(art).map(([id, url]): [string, string | [string]] => {
    const match = typeof url === 'string' && url.match(model);
    if (!match || galleryModelUrl(refs.artRoot ?? match[1], id, match[2]) !== url) return [id, url];
    refs.artRoot ??= match[1];
    // An array cannot be mistaken for a literal URL, including local test overrides.
    return [id, [match[2]]];
  }));
}

const fields = ['skins', 'availabilityWindows'] as const;

/** Only ship references if the normal route reader restores the complete response,
 * including older release fields, in exactly the original order. */
export function packSkinGalleryPage(props: SkinGalleryPage) {
  const original = packSkinPage(props, 'skins', fields);
  if (!('__skinRefs' in original) || original.__skinRefs !== 'skins' || !Array.isArray(props.availabilityWindows)) return original;
  try {
    const refs: GalleryRefs = { codes: [] };
    const rows: GalleryRows = {
      ...props,
      skins: compactSkins(props.skins, refs),
      availabilityWindows: props.availabilityWindows.map(sale =>
        sale?.source && sale.source === sale.inventorySource ? { ...sale, inventorySource: 0 } : sale),
      ...(props.dynamicArt && { dynamicArt: compactArt(props.dynamicArt, refs) }),
      __gallery: refs,
    };
    const packed = packSkinPage(rows, 'skins', fields);
    if (!('__skinRefs' in packed) || packed.__skinRefs !== 'skins') return original;
    const wire = JSON.stringify(packed);
    if (Buffer.byteLength(wire) < Buffer.byteLength(JSON.stringify(original))) {
      const restored = restoreSkinGalleryPage(unpackPageProps<SkinGalleryPage>(JSON.parse(wire)));
      if (JSON.stringify(restored) === JSON.stringify(props)) return packed;
    }
  } catch {
    // A new field shape must still work with the existing row reader.
  }
  return original;
}
