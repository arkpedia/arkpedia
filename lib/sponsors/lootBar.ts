import type { SponsorCampaign, SponsorSlot } from './campaigns';

/** Only the selected Arknights home campaign may supply a LootBar shop slug.
 * Never embed a campaign URL directly. Other destinations stay ordinary links. */
export function lootBarAffiliate(slot: SponsorSlot, campaign: SponsorCampaign): string | undefined {
  if (slot !== 'home' || campaign.edition || campaign.status !== 'active'
    || campaign.sponsor.trim().toLowerCase() !== 'lootbar' || !campaign.url) return;
  return /^https:\/\/(?:www\.)?lootbar\.(?:com|gg)\/shop\/([\w-]+)\/?$/.exec(campaign.url)?.[1];
}
