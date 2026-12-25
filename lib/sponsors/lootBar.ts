import type { SponsorCampaign, SponsorSlot } from './campaigns';

// The home widget has its own destination, even when no artwork is scheduled.
export const HOME_AFFILIATE = 'kukkikaze';
export const HOME_SHOP = 'https://www.lootbar.com/shop/' + HOME_AFFILIATE;

export function isLootBar(c: Pick<SponsorCampaign, 'edition' | 'sponsor'>): boolean {
  return !c.edition && typeof c.sponsor === 'string' && c.sponsor.trim().toLowerCase() === 'lootbar';
}

// Legacy release rows have already lost their activity IDs. Older editor
// revisions also include manually entered dates. Resolve both by campaign ID.
const legacyPools = new Map([
  ['lootbar-violet-orchid', 'LINKAGE_EN_42_0_5'],
  ['lootbar-kirin-yato', 'LINKAGE_EN_42_0_7'],
  ['lootbar-joint-operation-lemuen-nymph', 'NORM_EN_42_0_8'],
  ['lootbar-aphrissa', 'SINGLE_EN_43_0_1'],
  ['lootbar-tragodia-rerun', 'SINGLE_EN_43_0_3'],
]);

export function lootBarPool(c: SponsorCampaign) {
  return isLootBar(c) ? c.bannerPoolId ?? legacyPools.get(c.id) : undefined;
}

/** Only borrow artwork for the same shop. Never embed a campaign URL. */
export function lootBarAffiliate(slot: SponsorSlot, campaign: SponsorCampaign): string | undefined {
  if (slot !== 'home' || !isLootBar(campaign) || campaign.status !== 'active' || !campaign.url) return;
  return /^https:\/\/(?:www\.)?lootbar\.(?:com|gg)\/shop\/([\w-]+)\/?$/.exec(campaign.url)?.[1];
}
