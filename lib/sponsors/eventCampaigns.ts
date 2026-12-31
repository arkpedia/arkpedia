import { getCanonicalSchedule } from '../schedule/canonicalServer';
import type { SponsorCampaignTable } from './campaigns';
import { campaignBannerOptions, campaignEventOptions, scheduledCampaigns, type SponsorEvent } from './campaignSchedule';

export function resolveSponsorEvents(table: SponsorCampaignTable, events: SponsorEvent[] = getCanonicalSchedule().events): SponsorCampaignTable {
  return { ...table, campaigns: scheduledCampaigns(table.campaigns, { events: campaignEventOptions(events), banners: campaignBannerOptions(getCanonicalSchedule().banners) }) };
}
