import { getGachaIconPools } from './gachaIconPools';
import { getBannersSortedByDate } from './headhuntingBannerData';
import { resolveGachaSimulatorBanners } from './gachaBannerWindows';
import { buildOperatorSeriesMap } from '@/lib/operators/operatorSeries';
import type { HowToObtainLookup } from './realGachaBanners';
import type { KernelAdditionLookup } from '@/lib/operators/kernelAdditionDates';
import { deriveReleaseDatesFromBanners, type ReleaseDateLookup } from '@/lib/operators/operatorReleaseDates';
import { getAllOperators } from '@/lib/operators/operators';

export function bundledSimulatorCatalogue() {
  const pools = getGachaIconPools();
  const banners = resolveGachaSimulatorBanners(getBannersSortedByDate());
  const derivedReleaseDates = deriveReleaseDatesFromBanners(banners);
  const operators = getAllOperators();

  const kernelLookup: KernelAdditionLookup = {};
  const releaseLookup: ReleaseDateLookup = {};
  const kernelExclusiveNames: string[] = [];
  const howToObtainLookup: HowToObtainLookup = {};
  for (const op of operators) {
    const kernelDate = op.characterInfo?.['Kernel Addition Date'];
    if (kernelDate) kernelLookup[op.name] = kernelDate;
    // The operator's own recorded Release Date takes priority; when
    // it's missing, fall back to their earliest banner appearance
    // instead of leaving them with no release date on record at all.
    const releaseDate = op.characterInfo?.['Release Date'] || derivedReleaseDates[op.name];
    if (releaseDate) releaseLookup[op.name] = releaseDate;

    const obtain = op.howToObtain;
    if (obtain && typeof obtain === 'object') {
      howToObtainLookup[op.name] = obtain;
      if (obtain['Kernel Headhunting'] === 'Yes' && obtain['Standard Headhunting'] !== 'Yes') {
        kernelExclusiveNames.push(op.name);
      }
    }
  }

  const operatorSeriesMap = buildOperatorSeriesMap(banners, howToObtainLookup);

  return { pools, banners, kernelLookup, releaseLookup, kernelExclusiveNames, howToObtainLookup, operatorSeriesMap };
}
