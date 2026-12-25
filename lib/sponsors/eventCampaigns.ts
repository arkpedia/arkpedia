import banners from '../../data/headhunting_banners.json';
import { loadAllEventYears } from '../events/loadEventsData';
import type { SponsorCampaignTable } from './campaigns';
import { campaignBannerOptions, campaignEventOptions, scheduledCampaigns, type SponsorEvent } from './campaignSchedule';

export function resolveSponsorEvents(table: SponsorCampaignTable, events = loadAllEventYears() as SponsorEvent[]): SponsorCampaignTable {
  return { ...table, campaigns: scheduledCampaigns(table.campaigns, { events: campaignEventOptions(events), banners: campaignBannerOptions(banners) }) };
}
