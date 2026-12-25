import { readPublishedContentPageProps, readReleaseSource } from '../content/release';
import { isLootBar } from '../sponsors/lootBar';
import type { SponsorCampaign } from '../sponsors/campaigns';
import { campaignBannerOptions, type CampaignSchedule, campaignEventOptions, type CampaignEvent, type SponsorEvent } from '../sponsors/campaignSchedule';
import { regionalEvents, type RegionalSchedules } from '../time/regional';
import type { ScheduleEvent } from '../schedule/scheduleTypes';

let lastPublished: CampaignEvent[] = [];

/** Read the live content release, so a corrected Global announcement needs no Worker deploy. */
export async function publishedCampaignEvents() {
  const page = await readPublishedContentPageProps<{
    events: (ScheduleEvent & SponsorEvent)[];
    __contentTables?: { 'regional-schedules'?: RegionalSchedules };
  }>('/schedule').catch(() => null);
  if (page) {
    lastPublished = campaignEventOptions(regionalEvents(page.events, page.__contentTables?.['regional-schedules']?.servers.en, 'en'));
    return lastPublished;
  }
  if (process.env.NODE_ENV === 'production' && process.env.ARKPEDIA_CONTENT_DISABLED !== '1') return lastPublished;
  const { loadAllEventYears } = await import('../events/loadEventsData');
  return campaignEventOptions(loadAllEventYears() as SponsorEvent[]);
}

// Read the complete catalogue. Schedule's UI table can omit standalone pools.
async function publishedCampaignBanners() {
  const records = await readReleaseSource('headhunting_banners.json', 2_000_000).catch(() => null);
  if (Array.isArray(records)) return campaignBannerOptions(records);
  if (process.env.NODE_ENV === 'production' && process.env.ARKPEDIA_CONTENT_DISABLED !== '1') return [];
  return campaignBannerOptions((await import('../../data/headhunting_banners.json')).default);
}

export async function publishedCampaignSchedule(campaigns: SponsorCampaign[], forEditor = false): Promise<CampaignSchedule> {
  const [events, banners] = await Promise.all([
    forEditor || campaigns.some(c => c.eventActivityId && c.status === 'active' && !isLootBar(c)) ? publishedCampaignEvents() : [],
    forEditor || campaigns.some(c => isLootBar(c) && c.status === 'active') ? publishedCampaignBanners() : [],
  ]);
  return { events, banners };
}
