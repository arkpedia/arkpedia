import type { PlannedSkin } from '@/lib/pulls/skins';
import type { SkinCollection, SkinShopSource } from '@/lib/pulls/skinCollections';

export interface ShopReviewSource {
  id: string;
  preparedAt: string;
  prices: { skinId: string; op: number; source: string }[];
  entries: SkinShopSource[];
}

export interface ShopReviewCandidate {
  id: string;
  preparedAt: string;
  prices: { name: string; operator: string; op: number; source: string }[];
  entries: SkinShopSource[];
  catalogue: PlannedSkin[];
  collections: SkinCollection[];
}

/** A price as the review lists it, with the outfit's art where the release has it. */
export type ShopReviewPrice = ShopReviewCandidate['prices'][number] & { image?: string | null };

export interface ShopReviewStatus {
  candidate: (Omit<ShopReviewCandidate, 'catalogue' | 'collections' | 'prices'> & { prices: ShopReviewPrice[] }) | null;
  liveId: string | null;
  publishAt: number | null;
  held: boolean;
}

export type ShopReviewAction = 'hold' | 'resume' | 'publish';
export const validReviewId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const zurich = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Zurich', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', hourCycle: 'h23', timeZoneName: 'longOffset',
});

/** The next future noon in Zurich, including the DST offset of the target day. */
export function nextZurichNoon(at: number): number {
  const parts = Object.fromEntries(zurich.formatToParts(at).map(({ type, value }) => [type, value]));
  const localNoon = Date.UTC(+parts.year, +parts.month - 1, +parts.day + (+parts.hour >= 12 ? 1 : 0), 12);
  const zone = zurich.formatToParts(localNoon).find(part => part.type === 'timeZoneName')?.value;
  const offset = zone?.match(/^GMT([+-])(\d\d):(\d\d)$/);
  if (!offset) throw Error('Could not resolve the Zurich offset.');
  return localNoon - (offset[1] === '+' ? 1 : -1) * (+offset[2] * 60 + +offset[3]) * 60_000;
}

/**
 * What Admin's review is sent: the candidate without its catalogue, which is every priced
 * outfit's full record. Each price keeps the one thing the review draws from that record,
 * the outfit's art, matched by operator and outfit name as the prices were made.
 */
export function reviewStatus(candidate: ShopReviewCandidate | null, liveId: string | null, publishAt: number | null, held: boolean): ShopReviewStatus {
  const art = new Map(candidate?.catalogue.map(skin => [`${skin.operator}\n${skin.name}`, skin.image]));
  return {
    candidate: candidate && { id: candidate.id, preparedAt: candidate.preparedAt, entries: candidate.entries,
      prices: candidate.prices.map(price => ({ ...price, image: art.get(`${price.operator}\n${price.name}`) ?? null })) },
    liveId, publishAt, held,
  };
}

export function applyShopReview(catalogue: PlannedSkin[], collections: SkinCollection[], active: ShopReviewCandidate | null) {
  if (!active) return { catalogue, collections };
  const byGameId = new Map(catalogue.filter(skin => skin.skinId).map(skin => [skin.skinId, skin]));
  const additions = active.catalogue.filter(skin => !byGameId.has(skin.skinId));
  const keys = new Map(active.catalogue.map(skin => [skin.id, byGameId.get(skin.skinId)?.id ?? skin.id]));
  const knownIds = new Set([...catalogue, ...additions].map(skin => skin.id));
  const baseShops = new Set(collections.map(shop => shop.id));
  const verified = new Map<string, Set<string>>();
  const eventName = (name: string) => name.split(' · ')[0];
  for (const shop of collections.filter(shop => !shop.estimated)) {
    const event = eventName(shop.name);
    const ids = verified.get(event) ?? new Set<string>();
    shop.skinIds.forEach(id => ids.add(id));
    verified.set(event, ids);
  }
  const imports = active.collections.flatMap(shop => {
    if (baseShops.has(shop.id)) return [];
    const verifiedIds = verified.get(eventName(shop.name));
    const skinIds = [...new Set(shop.skinIds.map(id => keys.get(id) ?? id))].filter(id => knownIds.has(id) && !verifiedIds?.has(id));
    const featuredIds = shop.featuredIds.map(id => keys.get(id) ?? id).filter(id => skinIds.includes(id));
    return skinIds.length ? [{ ...shop, skinIds, featuredIds }] : [];
  });
  return {
    catalogue: [...catalogue, ...additions].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') || a.operator.localeCompare(b.operator) || a.name.localeCompare(b.name)),
    collections: [...collections, ...imports],
  };
}
