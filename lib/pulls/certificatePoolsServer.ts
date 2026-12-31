import { withPublishedAnnouncements } from '@/lib/gacha/announcementServer';
import { getBannerOdds } from './bannerOdds';
import { pollBanners } from '@/lib/polls/pull-poll';
import { globalRecruitmentMembers } from '@/lib/gacha/recruitmentPool';
import type { RecruitmentProps } from '@/lib/gacha/recruitmentPageData';
import { smartRecruitPool } from './recruitmentCertificates';
import { pullArtworkUrl } from './artwork';
import { bannerNotice, regionalBanners, type RegionalSchedules } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import type { BannerOdds } from './probability';
import { bundledSimulatorCatalogue, compatibleSimulatorBanners, projectedObtainFlags } from '@/lib/gacha/catalogueServer';
import { loadRelease, readPageProps, readPublishedContentPageProps } from '@/lib/content/release';
import { serverPoolInputs, simulatorBannerConfig, getMechanicType } from '@/lib/gacha/realGachaBanners';
import { featuredFourShare, sixStarWeightedPool, fiveStarWeightedPool, BASE_RATES } from '@/lib/gacha/gachaEngine';
import type { CertificatePool } from './rosterCertificates';
import type { UpcomingBanner } from './pulls';

type Catalogue = ReturnType<typeof bundledSimulatorCatalogue>;
type PoolChanges = { certPools: Record<string, CertificatePool>; bannerOdds: Record<string, BannerOdds> };

/** Use actual regional windows for certificates and returning Limited odds.
 * Older content exports may carry an outdated Standard denominator. */
export function plannerPools(catalogue: Catalogue, schedule: UpcomingBanner[], odds: Record<string, BannerOdds>,
  server: GameServer = 'en', table?: RegionalSchedules): PoolChanges {
  const local = regionalBanners(catalogue.banners, table?.servers[server], server);
  const inputs = serverPoolInputs(local, server, table?.servers[server], catalogue.releaseLookup,
    projectedObtainFlags(catalogue.banners, catalogue.releaseLookup, catalogue.howToObtainLookup), catalogue.operatorSeriesMap);
  const flags = inputs.howToObtainLookup;
  const bannerOdds: Record<string, BannerOdds> = {};
  const pools: Record<string, CertificatePool> = {};
  const kernelOnly = new Set(catalogue.kernelExclusiveNames);
  for (const planned of schedule) {
    const raw = local.find(b => b.name === planned.name || b.aliases?.includes(planned.name));
    if (!raw || (server === 'en' && planned.globalLineupPending) || raw.globalLineupPending || raw.lineupSource === 'pending' || !raw.six_stars.length) continue;
    // Selectable lineups and first-unowned guarantees need the reader's actual choices.
    if (['unsupported', 'kernel', 'kernelLocating', 'orienteering', 'celebration'].includes(getMechanicType(raw))) continue;
    const config = simulatorBannerConfig(raw, catalogue.pools, [], catalogue.kernelLookup, inputs.releaseLookup, kernelOnly, flags, inputs.operatorSeriesMap);
    // A verified EN/CN exchange, gift or collaboration guarantee does not
    // verify the JP/KR one. SINGLE is identified by the local client itself.
    const window = table?.servers[server]?.banners?.[raw.name];
    if (server !== 'en' && window?.ruleType === 'SINGLE' && window.poolId && config.type === 'featured'
      && config.sixStarFeatured.length === 1 && config.fiveStarFeatured.length) {
      const notice = bannerNotice(window);
      bannerOdds[planned.name] = {
        type: 'single', id: window.poolId, sources: notice ? [notice] : [],
        operators: ([6, 5] as const).flatMap(rarity => {
          const featured = rarity === 6 ? config.sixStarFeatured : config.fiveStarFeatured;
          const weighted = rarity === 6 ? sixStarWeightedPool(config) : fiveStarWeightedPool(config);
          return featured.map(({ name, icon }) => ({
            name, icon: pullArtworkUrl(icon), rarity, kind: 'featured' as const,
            share: weighted.find(entry => entry.item.name === name)?.weight ?? 0,
          }));
        }),
      };
    }
    const rules = server === 'en' ? odds[planned.name] : undefined;
    if (rules?.type === 'limited') {
      const weights = new Map(sixStarWeightedPool(config).map(row => [row.item.name, row.weight]));
      const ordinarySix = config.otherSixStarPool.filter(op => flags[op.name]?.Limited !== 'Yes').map(op => op.name);
      const operators = rules.operators.map(op => op.kind === 'returning' ? { ...op, share: weights.get(op.name) ?? 0 } : op);
      bannerOdds[planned.name] = { ...rules, ordinarySix, operators };
    }
    const groups: CertificatePool = [];
    const group = (rarity: 3 | 4 | 5 | 6, probability: number, operators: { name: string }[]) => {
      if (operators.length && probability > 0) groups.push({ rarity, probability, names: operators.map(op => op.name) });
    };
    group(3, BASE_RATES.three, config.threeStarPool);
    const fourShare = featuredFourShare(config);
    group(4, BASE_RATES.four * fourShare, config.fourStarFeatured ?? []);
    group(4, BASE_RATES.four * (1 - fourShare), config.fourStarPool);
    for (const rarity of [5, 6] as const) {
      const byWeight = new Map<number, { name: string }[]>();
      const weighted = rarity === 5 ? fiveStarWeightedPool(config) : sixStarWeightedPool(config);
      for (const { item, weight } of weighted) {
        const names = byWeight.get(weight) ?? [];
        names.push(item);
        byWeight.set(weight, names);
      }
      for (const [weight, items] of byWeight) group(rarity, weight * items.length * (rarity === 5 ? BASE_RATES.five : BASE_RATES.six), items);
    }
    if (Math.abs(groups.reduce((sum, g) => sum + g.probability, 0) - 1) < .000001) pools[planned.name] = groups;
  }
  return { certPools: pools, bannerOdds };
}

/** Older planner exports only masked Joint Operation and Orienteering. Use the same
 * release's simulator catalogue for every pending Global lineup, preserving its dates. */
export function plannerLineups(catalogue: Catalogue, schedule: UpcomingBanner[], odds: Record<string, BannerOdds>, table?: RegionalSchedules) {
  const pending = new Set(catalogue.banners.filter(b => b.globalLineupPending).flatMap(b => [b.name, ...(b.aliases ?? [])]));
  const bannerOdds = { ...odds };
  const announced = new Map(catalogue.banners.filter(b => b.lineupSource === 'announcement' && b.announcedRates).map(b => [b.name, b]));
  const scheduledBanners = schedule.map((banner): UpcomingBanner => {
    if (!banner.globalLineupPending && !pending.has(banner.name)) {
      // Only a previously compiled, still-empty forecast needs the simulator's lineup.
      const notice = announced.get(banner.name);
      if (!notice || banner.poolId || !banner.datesEstimated || banner.sixStars.length
          || banner.event !== notice.linked_event || bannerOdds[banner.name]) return banner;
      Object.assign(bannerOdds, getBannerOdds([banner], catalogue));
      return { ...banner, sixStars: notice.six_stars,
        ...(notice.announcedBannerName && { announcedBannerName: notice.announcedBannerName }),
        ...(notice.announcedEventName && { announcedEventName: notice.announcedEventName }) };
    }
    delete bannerOdds[banner.name];
    return { ...banner, globalLineupPending: true, poolId: null, image: null, sixStars: [], alsoRatedUp: [],
      ruleType: null, freeDaily: 0, freeTicket: 0, freePulls: 0 };
  });
  const global = plannerPools(catalogue, scheduledBanners, bannerOdds);
  // These are complete maps. An absent key means no local model, even
  // when Global has an identically named banner with verified rules.
  const regionalPools: Partial<Record<GameServer, PoolChanges>> = {};
  for (const server of ['jp', 'kr'] as const) {
    if (table?.servers[server]) regionalPools[server] = plannerPools(catalogue, scheduledBanners, {}, server, table);
  }
  // The poll checks first appearances against the entire historical catalogue.
  // Send only the matching keys to the planner, never that catalogue itself.
  const pollBannerNames = pollBanners(schedule, catalogue.banners).map(banner => banner.name);
  return { ...global, pollBannerNames, scheduledBanners, bannerOdds: { ...bannerOdds, ...global.bannerOdds }, regionalPools };
}

export async function certificatePools(schedule: UpcomingBanner[], odds: Record<string, BannerOdds>, table?: RegionalSchedules, page: object = {}) {
  const release = await loadRelease();
  const id = (page as { __contentRelease?: { release: string } }).__contentRelease?.release;
  if (id && release?.context.release !== id) throw new Error('Content release changed during planner load');
  if (!release) return plannerLineups(bundledSimulatorCatalogue(), schedule, odds, table);
  const catalogue = await readPageProps(release, '/gacha') as (Catalogue & { sharedBannerWindows?: boolean }) | null;
  if (!catalogue) throw new Error('Simulator catalogue unavailable for this release');
  const banners = catalogue.sharedBannerWindows ? catalogue.banners : await compatibleSimulatorBanners(catalogue.banners, page, release);
  return plannerLineups({ ...catalogue, banners: await withPublishedAnnouncements(banners) }, schedule, odds, table);
}

export async function recruitmentCertificatePool() {
  const catalogue = await readPublishedContentPageProps<RecruitmentProps>('/recruitment');
  return smartRecruitPool(catalogue?.operators ?? globalRecruitmentMembers());
}
