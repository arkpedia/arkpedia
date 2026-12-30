import { globalRecruitmentMembers } from '@/lib/gacha/recruitmentPool';
import type { RecruitmentProps } from '@/lib/gacha/recruitmentPageData';
import { smartRecruitPool } from './recruitmentCertificates';
import { regionalBanners, type RegionalSchedules } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import type { BannerOdds } from './probability';
import { bundledSimulatorCatalogue, projectedObtainFlags } from '@/lib/gacha/catalogueServer';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { simulatorBannerConfig, getMechanicType } from '@/lib/gacha/realGachaBanners';
import { sixStarWeightedPool, fiveStarWeightedPool, BASE_RATES } from '@/lib/gacha/gachaEngine';
import type { CertificatePool } from './rosterCertificates';
import type { UpcomingBanner } from './pulls';

type Catalogue = ReturnType<typeof bundledSimulatorCatalogue>;
type PoolChanges = { certPools: Record<string, CertificatePool>; bannerOdds: Record<string, BannerOdds> };

/** Use actual regional windows for certificates and returning Limited odds.
 * Older content exports may carry an outdated Standard denominator. */
export function plannerPools(catalogue: Catalogue, schedule: UpcomingBanner[], odds: Record<string, BannerOdds>,
  server: GameServer = 'en', table?: RegionalSchedules): PoolChanges {
  const local = regionalBanners(catalogue.banners, table?.servers[server], server);
  const flags = projectedObtainFlags(catalogue.banners, catalogue.releaseLookup, catalogue.howToObtainLookup);
  const bannerOdds: Record<string, BannerOdds> = {};
  const pools: Record<string, CertificatePool> = {};
  const kernelOnly = new Set(catalogue.kernelExclusiveNames);
  for (const planned of schedule) {
    const raw = local.find(b => b.name === planned.name || b.aliases?.includes(planned.name));
    if (!raw || planned.globalLineupPending || raw.globalLineupPending || raw.lineupSource === 'pending' || !raw.six_stars.length) continue;
    // Selectable lineups and first-unowned guarantees need the reader's actual choices.
    if (['unsupported', 'kernel', 'kernelLocating', 'orienteering', 'celebration'].includes(getMechanicType(raw))) continue;
    const config = simulatorBannerConfig(raw, catalogue.pools, [], catalogue.kernelLookup, catalogue.releaseLookup, kernelOnly, flags, catalogue.operatorSeriesMap);
    const rules = odds[planned.name];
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
    const fourShare = config.fourStarFeatured?.length ? config.type === 'trio' ? .45 : .5 : 0;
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
  const scheduledBanners = schedule.map((banner): UpcomingBanner => {
    if (!banner.globalLineupPending && !pending.has(banner.name)) return banner;
    delete bannerOdds[banner.name];
    return { ...banner, globalLineupPending: true, poolId: null, image: null, sixStars: [], alsoRatedUp: [],
      ruleType: null, freeDaily: 0, freeTicket: 0, freePulls: 0 };
  });
  const global = plannerPools(catalogue, scheduledBanners, bannerOdds);
  // Ship only the JP/KR differences. Most openings have identical pools.
  const regionalPools: Partial<Record<GameServer, PoolChanges>> = {};
  for (const server of ['jp', 'kr'] as const) {
    // A missing schedule means estimated windows. Transfer notices can
    // still change the local Standard roster independently of EN.
    if (!table?.servers[server] && !Object.values(catalogue.howToObtainLookup)
      .some(info => info[server.toUpperCase() + ' Standard Headhunting'] !== undefined)) continue;
    const local = plannerPools(catalogue, scheduledBanners, bannerOdds, server, table);
    for (const key of ['certPools', 'bannerOdds'] as const) {
      for (const name of Object.keys(local[key])) {
        if (JSON.stringify(local[key][name]) === JSON.stringify(global[key][name])) delete local[key][name];
      }
    }
    if (Object.keys(local.certPools).length || Object.keys(local.bannerOdds).length) regionalPools[server] = local;
  }
  return { ...global, scheduledBanners, bannerOdds: { ...bannerOdds, ...global.bannerOdds }, regionalPools };
}

export async function certificatePools(schedule: UpcomingBanner[], odds: Record<string, BannerOdds>, table?: RegionalSchedules) {
  const catalogue = await readPublishedContentPageProps<Catalogue>('/gacha') ?? bundledSimulatorCatalogue();
  return plannerLineups(catalogue, schedule, odds, table);
}

export async function recruitmentCertificatePool() {
  const catalogue = await readPublishedContentPageProps<RecruitmentProps>('/recruitment');
  return smartRecruitPool(catalogue?.operators ?? globalRecruitmentMembers());
}
