import { loadRelease, readPageProps, readReleaseSource } from '../content/release';
import type { HeadhuntingBanner } from '../gacha/headhuntingBanners';
import { resolveBannerEvidence, resolveEventEvidence } from '../schedule/canonical';
import type { ScheduleEvent } from '../schedule/scheduleTypes';
import { getGlobalEvidence } from '../schedule/globalEvidenceServer';
import { readDataTable } from '../content/dataTable';
import { isLootBar } from '../sponsors/lootBar';
import type { SponsorCampaign } from '../sponsors/campaigns';
import { campaignBannerOptions, type CampaignSchedule, campaignEventOptions, type CampaignEvent } from '../sponsors/campaignSchedule';
import type { RegionalSchedules } from '../time/regional';

type SchedulePage = {
  events: ScheduleEvent[];
  sharedBannerWindows?: boolean;
  __contentTables?: { 'regional-schedules'?: RegionalSchedules; headhunting_banners?: HeadhuntingBanner[] };
};
let lastPublished: { revision: string; events: CampaignEvent[] } | undefined;

/** Campaigns need exact windows only. The raw /schedule release page still
 * has every pool, before the reader's drawer prunes its table. Older releases
 * may omit standalone pools, so verify their complete source on that revision. */
async function campaignWindows(needsEvents: boolean, needsBanners: boolean): Promise<CampaignSchedule> {
  const empty = { events: [], banners: [] };
  if (!needsEvents && !needsBanners) return empty;
  const release = await loadRelease().catch(() => undefined);
  if (!release) {
    if ((process.env.ARKPEDIA_WORKER === '1' && typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers')
        || (process.env.NODE_ENV === 'production' && process.env.ARKPEDIA_CONTENT_DISABLED !== '1')) {
      return { events: needsEvents ? lastPublished?.events ?? [] : [], banners: [] };
    }
    // The Worker's prerender runs under Node with hydrated files. Keep the
    // heavy build catalogue out of the Worker and use the same EN resolver.
    if (process.env.ARKPEDIA_WORKER === '1') {
      const events = needsEvents ? (await import('../schedule/globalEvidenceServer')).getCalendarEvents() : [];
      const pools = needsBanners ? readDataTable<HeadhuntingBanner[]>('headhunting_banners.json') : [];
      const en = getGlobalEvidence();
      return { events: campaignEventOptions(events), banners: campaignBannerOptions(pools.map(pool => resolveBannerEvidence(pool, en))) };
    } else {
      // The explicit else keeps this import unreachable during Worker compilation.
      const { getCanonicalSchedule } = await import('../schedule/canonicalServer');
      const local = getCanonicalSchedule();
      return { events: needsEvents ? campaignEventOptions(local.events) : [], banners: needsBanners ? campaignBannerOptions(local.banners) : [] };
    }
  }
  const page = await readPageProps(release, '/schedule').catch(() => null) as SchedulePage | null;
  const en = page?.__contentTables?.['regional-schedules']?.servers.en;
  if (needsEvents && page?.events) {
    const events = page.sharedBannerWindows ? page.events : resolveEventEvidence(page.events, en);
    lastPublished = { revision: release.revision, events: campaignEventOptions(events) };
  }
  const events = needsEvents && lastPublished?.revision === release.revision ? lastPublished.events : [];
  if (!needsBanners) return { events, banners: [] };
  const catalogue = page?.__contentTables?.headhunting_banners;
  if (page?.sharedBannerWindows && catalogue) return { events, banners: campaignBannerOptions(catalogue) };
  const records = await readReleaseSource('headhunting_banners.json', 2_000_000, true, release).catch(() => null);
  const pools: HeadhuntingBanner[] = Array.isArray(records) ? records : catalogue ?? [];
  return { events, banners: campaignBannerOptions(pools.map(pool => resolveBannerEvidence(pool, en))) };
}

export async function publishedCampaignSchedule(campaigns: SponsorCampaign[], forEditor = false): Promise<CampaignSchedule> {
  return campaignWindows(
    forEditor || campaigns.some(c => c.eventActivityId && c.status === 'active' && !isLootBar(c)),
    forEditor || campaigns.some(c => isLootBar(c) && c.status === 'active'),
  );
}
