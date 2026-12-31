import type { RegionalSchedules } from '@/lib/time/regional';
import { regionalTable } from '@/lib/time/regionalServer';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { getAllEvents } from '@/lib/schedule/schedule';
import { pullSkinCatalogue, type PlannedSkin } from '@/lib/pulls/skins';
import { pullSkinCollections, type SkinCollection } from '@/lib/pulls/skinCollections';
import { skinKey } from '@/lib/skins/skinAvailability';
import type { Skin } from '@/lib/skins/skinTypes';
import { compileShopReview } from '@/lib/skin-shop-review/compile';
import { applyShopReview, type ShopReviewCandidate } from '@/lib/skin-shop-review/model';
import { alignReleasedSkinCollections } from '@/lib/skins/releasedCollections';
import { liveShopReview } from '@/lib/skin-shop-review/server';

interface PlannerInventory {
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
  catalogue: PlannedSkin[];
  collections: SkinCollection[];
  cnShopReview?: ShopReviewCandidate | null;
}

let bundledInventory: PlannerInventory | undefined;

export function eventShopInventory(event: string, skins: Skin[], extras: Skin[], inventory: PlannerInventory) {
  const shops = inventory.collections.filter(shop => shop.name.startsWith(`${event} · `));
  if (!shops.length) return { shops, skins: extras };
  const planned = new Map(inventory.catalogue.map(skin => [skin.id, skin]));
  const byKey = new Map(skins.map(skin => [skinKey(skin), skin]));
  const byGameId = new Map(skins.filter(skin => skin.skinId).map(skin => [skin.skinId, skin]));
  const sold = new Map(shops.flatMap(shop => shop.skinIds).flatMap(key => {
    const entry = planned.get(key);
    const skin = byKey.get(key) ?? byGameId.get(entry?.skinId);
    return skin ? [[key, { ...skin, howToObtain: entry?.howToObtain ?? skin.howToObtain }] as const] : [];
  }));
  for (const skin of extras) if (!sold.has(skinKey(skin))) sold.set(skinKey(skin), skin);
  return { shops: shops.map(shop => ({ ...shop, skinIds: shop.skinIds.filter(id => sold.has(id)) })).filter(shop => shop.skinIds.length),
    skins: [...sold.values()] };
}

// The same compiled inventory and approved snapshot as the planners. An older
// release can still supply the existing public /skin-planner payload.
export async function publishedEventShopInventory(event: string, skins: Skin[], extras: Skin[]) {
  const release = await loadRelease();
  let inventory = release && await readPageProps(release, '/skin-planner') as PlannerInventory | null;
  // Confirmed sales live on /skin-planner. Reuse its release data so we never
  // embed the full sale history in every event or mix releases with local data.
  const sales = inventory ? inventory.__contentTables?.['regional-schedules'] : await regionalTable('/skin-planner');
  if (!inventory) {
    if (!bundledInventory) {
      const events = getAllEvents();
      const catalogue = pullSkinCatalogue(skins);
      bundledInventory = { catalogue, collections: pullSkinCollections(events, skins, catalogue),
        cnShopReview: compileShopReview(events, skins, catalogue, new Set(), {}) };
    }
    inventory = bundledInventory;
  }
  const active = await liveShopReview(inventory.cnShopReview ?? null, inventory.catalogue);
  const shops = applyShopReview(inventory.catalogue, inventory.collections, active);
  const collections = release && inventory !== bundledInventory
    ? await alignReleasedSkinCollections(inventory, shops.collections, release) : shops.collections;
  return { ...eventShopInventory(event, skins, extras, { ...shops, collections }), sales };
}
