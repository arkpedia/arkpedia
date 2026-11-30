import rotations from '@/data/skin-shop-rotations.json';
import { pullSkinCatalogue, type PlannedSkin } from '@/lib/pulls/skins';
import { pullSkinCollections, skinReleaseDates } from '@/lib/pulls/skinCollections';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import type { Skin } from '@/lib/skins/skinTypes';
import { validReviewId, type ShopReviewCandidate, type ShopReviewSource } from './model';

export function projectedCnShops(events: ScheduleEvent[], skins: Skin[], catalogue: PlannedSkin[], predicted: ReadonlySet<string>, entries: ShopReviewSource['entries']) {
  return pullSkinCollections(events, skins, catalogue, predicted, entries).filter(shop => shop.sourceRegion === 'cn');
}

export function compileShopReview(events: ScheduleEvent[], skins: Skin[], base: PlannedSkin[], predicted: ReadonlySet<string>, pointers: Record<string, string>): ShopReviewCandidate | null {
  const source = (rotations as { cnReview?: ShopReviewSource }).cnReview;
  if (!source) return null;
  if (!validReviewId(source.id) || !Number.isFinite(Date.parse(source.preparedAt))) throw Error('Invalid Skin Planner review identity.');
  const priced = new Map(source.prices.map(price => [price.skinId, price]));
  const paid = new Set(base.map(skin => skin.skinId));
  const pending = skins.flatMap(skin => {
    const price = skin.skinId && priced.get(skin.skinId);
    if (!price || paid.has(skin.skinId)) return [];
    if (!Number.isSafeInteger(price.op) || price.op < 1) throw Error('Invalid CN outfit price.');
    return [{ ...skin, howToObtain: `Outfit Store ( ${price.op} Originite Prime )` }];
  });
  const catalogue = pullSkinCatalogue(pending, skinReleaseDates(events, pending), pointers);
  const collections = projectedCnShops(events, skins, [...base, ...catalogue], predicted, source.entries);
  return {
    id: source.id, preparedAt: source.preparedAt, entries: source.entries, catalogue, collections,
    prices: catalogue.map(({ skinId, name, operator, op }) => ({ name, operator, op, source: priced.get(skinId!)!.source })),
  };
}
