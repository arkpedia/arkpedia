import type { SkinWindow } from './skinAvailability';
import { restoreSkinPage } from './skinPageRows';
import type { Skin } from './skinTypes';

export interface SkinGalleryPage {
  skins: Skin[];
  availabilityWindows: SkinWindow[];
  dynamicArt?: Record<string, string>;
}

export const galleryText = ['release', 'howToObtain', 'illustrator'] as const;
export const galleryDates = ['cnReleaseAt', 'globalReleaseAt'] as const;
type Text = typeof galleryText[number] | 'code';
export type Outfit = Omit<Skin, Text> & Record<Text, string | number | null>;
type Sale = Omit<SkinWindow, 'inventorySource'> & { inventorySource?: string | 0 };
export interface GalleryRefs {
  codes: string[];
  artRoot?: string;
}
export interface GalleryRows {
  skins: Outfit[];
  availabilityWindows: Sale[];
  dynamicArt?: Record<string, string | [string]>;
  __gallery?: GalleryRefs;
}

export function galleryModelUrl(root: string, id: string, hash: string) {
  return `${root}${id.replace(/[@#^]/g, '_')}/${hash}/model.json`;
}

/** Called after unpackPageProps. restoreSkinPage restores artwork and gives us
 * fresh inventories, so neither a cached navigation nor a second render is edited. */
export function restoreSkinGalleryPage<P extends SkinGalleryPage>(props: P): P {
  const page = restoreSkinPage(props);
  const wire: GalleryRows = page;
  if (!wire.__gallery) return page;
  const { codes, artRoot } = wire.__gallery;
  for (const skin of wire.skins) {
    for (const key of galleryText) {
      const index = skin[key];
      if (typeof index === 'number') skin[key] = wire.skins[index]?.[key];
    }
    if (typeof skin.code === 'number') skin.code = codes[skin.code] + skin.name;
    for (const key of galleryDates) {
      const value = skin[key];
      if (typeof value === 'number') skin[key] = value < 0 ? -value : value * 3600;
    }
  }
  for (const sale of wire.availabilityWindows) {
    if (sale?.inventorySource === 0) sale.inventorySource = sale.source;
  }
  if (artRoot && wire.dynamicArt) {
    page.dynamicArt = Object.fromEntries(Object.entries(wire.dynamicArt).map(([id, value]) =>
      [id, Array.isArray(value) ? galleryModelUrl(artRoot, id, value[0]) : value]));
  }
  delete wire.__gallery;
  return page;
}
