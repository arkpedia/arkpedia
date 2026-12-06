import { globalRecruitmentMembers } from '@/lib/gacha/recruitmentPool';
import type { RecruitmentProps } from '@/lib/gacha/recruitmentPageData';
import { smartRecruitPool } from './recruitmentCertificates';
import { bundledSimulatorCatalogue } from '@/lib/gacha/catalogueServer';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { simulatorBannerConfig, getMechanicType } from '@/lib/gacha/realGachaBanners';
import { sixStarWeightedPool, fiveStarWeightedPool, BASE_RATES } from '@/lib/gacha/gachaEngine';
import type { CertificatePool } from './rosterCertificates';
import type { UpcomingBanner } from './pulls';

/** Use the simulator's catalogue from the same content channel, including on
 * Workers serving releases exported before roster estimates existed. */
export async function certificatePools(schedule: UpcomingBanner[]) {
  const catalogue = await readPublishedContentPageProps<ReturnType<typeof bundledSimulatorCatalogue>>('/gacha') ?? bundledSimulatorCatalogue();
  const pools: Record<string, CertificatePool> = {};
  const kernelOnly = new Set(catalogue.kernelExclusiveNames);
  for (const planned of schedule) {
    const raw = catalogue.banners.find(b => b.name === planned.name || b.aliases?.includes(planned.name));
    if (!raw || planned.globalLineupPending || raw.globalLineupPending || raw.lineupSource === 'pending' || !raw.six_stars.length) continue;
    // Selectable lineups and first-unowned guarantees need the reader's actual choices.
    if (['kernel', 'kernelLocating', 'orienteering', 'celebration'].includes(getMechanicType(raw))) continue;
    const config = simulatorBannerConfig(raw, catalogue.pools, [], catalogue.kernelLookup, catalogue.releaseLookup, kernelOnly, catalogue.howToObtainLookup, catalogue.operatorSeriesMap);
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
  return pools;
}

export async function recruitmentCertificatePool() {
  const catalogue = await readPublishedContentPageProps<RecruitmentProps>('/recruitment');
  return smartRecruitPool(catalogue?.operators ?? globalRecruitmentMembers());
}
