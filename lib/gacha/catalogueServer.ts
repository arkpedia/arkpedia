import { announcedFeaturedBanner } from '@/lib/gacha/announcedBanner';
import { getGachaIconPools } from './gachaIconPools';
import { getCanonicalSchedule } from '@/lib/schedule/canonicalServer';
import { readReleasedSchedule } from '@/lib/schedule/releasedServer';
import { buildOperatorSeriesMap } from '@/lib/operators/operatorSeries';
import { poolDateFields, regionalPoolMethods } from './gachaOperatorEligibility';
import type { HeadhuntingBanner } from './headhuntingBanners';
import { parseBannerWindow, type HowToObtainLookup } from './realGachaBanners';
import type { KernelAdditionLookup } from '@/lib/operators/kernelAdditionDates';
import { deriveReleaseDatesFromBanners, type ReleaseDateLookup } from '@/lib/operators/operatorReleaseDates';
import { getAllOperators } from '@/lib/operators/operators';

export async function compatibleSimulatorBanners(banners: HeadhuntingBanner[], page: object, loaded?: Parameters<typeof readReleasedSchedule>[1]) {
  const released = await readReleasedSchedule(page, loaded);
  if (!released) return banners;
  const byName = new Map(released.banners.map(b => [b.name, b]));
  return banners.map(banner => {
    const current = byName.get(banner.name);
    if (!current || (banner.timingServer && banner.timingServer !== 'en')) return banner;
    const { global_date, global_window, globalScheduleStatus, global_date_estimated } = current;
    return { ...banner, global_date, global_date_estimated: !!global_date_estimated,
      ...(global_window && { global_window }), ...(globalScheduleStatus && { globalScheduleStatus }) };
  });
}

/** Keep regional No values. Missing flags identify legacy records that
 * still use EN's transfer day where no regional date is known. */
export function simulatorObtainFlags(lookup: HowToObtainLookup): HowToObtainLookup {
  const methods = ['Standard Headhunting', 'Kernel Headhunting', 'Limited'];
  const fields = [...regionalPoolMethods, ...poolDateFields.flatMap(field => [field, 'JP ' + field, 'KR ' + field]), 'Projected Standard Addition Date'];
  return Object.fromEntries(Object.entries(lookup).map(([name, info]) => [
    name, Object.fromEntries([
      ...methods.filter(method => info[method] === 'Yes').map(method => [method, 'Yes']),
      ...fields.filter(key => typeof info[key] === 'string').map(key => [key, info[key]]),
    ]),
  ]));
}

// CN forecasts can model later *estimated* Standard pools after the
// operator's projected debut ends. Never turn that estimate into an EN fact.
export function projectedObtainFlags(banners: HeadhuntingBanner[], releases: ReleaseDateLookup, lookup: HowToObtainLookup): HowToObtainLookup {
  const result = { ...lookup };
  for (const banner of banners) {
    if (!banner.global_date_estimated || !banner.global_date || !['featured', 'limited'].includes(banner.pull_type)) continue;
    const window = parseBannerWindow(banner);
    if (!window) continue;
    for (const name of [...banner.six_stars, ...banner.five_stars, ...(banner.four_stars ?? [])]) {
      const flags = lookup[name];
      if (flags?.['Standard Headhunting'] !== 'Yes' || flags['Standard Addition Date']) continue;
      if (releases[name]?.replaceAll('/', '-') !== banner.global_date.slice(0, 10).replaceAll('/', '-')) continue;
      result[name] = { ...flags, 'Projected Standard Addition Date': window.end.toISOString() };
    }
  }
  return result;
}

export function bundledSimulatorCatalogue() {
  const pools = getGachaIconPools();
  const banners = getCanonicalSchedule().banners.map(announcedFeaturedBanner);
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
