import type { Skin } from '../skins/skinTypes';
import { skinKey, type ConfirmedSkinWindows, type SkinShopRotations } from '../skins/skinAvailability';
import { getSkinsForEvent } from '../schedule/scheduleSkinMatch';

const identity = (name: string) => name.replace(/\[[^\]]*\]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const isNonShopReward = (skin: Skin) => Boolean(skin.howToObtain?.trim()) && !/Outfit Store/i.test(skin.howToObtain ?? '');
/** Run-specific inventories override debut text for their own channel: Outfit Store
 *  rotations and complete shop confirmations govern shop skins without dropping an
 *  event's own non-shop reward skins. Fashion Review stays in its own gallery. */
export function eventSkins(name: string, skins: Skin[], names: string[], sources: { confirmed: ConfirmedSkinWindows; rotations: SkinShopRotations }): Skin[] {
  const confirmed = sources.confirmed.entries.filter(entry => identity(entry.event) === identity(name));
  const rotations = sources.rotations.entries.filter(entry => identity(entry.event) === identity(name));
  const completeShop = confirmed.some(entry => entry.inventoryComplete && entry.kind === 'shop');
  const completeReward = confirmed.some(entry => entry.inventoryComplete && entry.kind === 'reward');
  const shopRotations = completeShop ? [] : rotations.flatMap(entry => entry.rotations.filter(rotation => !/fashion review/i.test(rotation.label)));
  const ids = new Set([
    ...confirmed.filter(entry => !/fashion review/i.test(entry.label)).flatMap(entry => entry.skinIds),
    ...shopRotations.flatMap(rotation => [...rotation.new, ...rotation.returning]),
  ]);
  const hasShopInventory = completeShop || shopRotations.length > 0;
  const debut = getSkinsForEvent(name, skins, names).filter(skin => (
    isNonShopReward(skin) ? !completeReward : !hasShopInventory
  ));
  return skins.filter(skin => ids.has(skinKey(skin)) || debut.includes(skin));
}
