import { announcedFourShare } from './announcedBanner';
import type { RegionalSchedule } from '@/lib/time/regional';
import { serverDate, type GameServer } from '@/lib/time/servers.mjs';
import { parseGameWindow } from '@/lib/schedule/gameWindow';
import { BannerConfig, BannerType, GachaItem } from './gachaTypes';
import { GachaIconPools } from './gachaIconPools';
import { HeadhuntingBanner } from './headhuntingBanners';
import { getReleaseDate, ReleaseDateLookup } from '@/lib/operators/operatorReleaseDates';
import { buildOperatorSeriesMap, bannerSeriesFromName, OperatorSeries } from '@/lib/operators/operatorSeries';
import { getKernelAdditionDate, KernelAdditionLookup } from '@/lib/operators/kernelAdditionDates';

import { HowToObtainInfo } from '@/lib/operators/operatorTypes';
import { isLineupPending } from './bannerLineup';
import { buildEligiblePool, isEligibleForKernelBanner, parseOperatorDate, regionalKernelEligible, type BannerDates } from './gachaOperatorEligibility';

export type HowToObtainLookup = Record<string, HowToObtainInfo>;

// Local featured appearances bound releases. Standard admissions are separate:
// an explicit local notice wins. With no notice we model the end of the local
// debut, only for tracked regular additions. These dates stay inside the model.
export function serverPoolInputs(banners: HeadhuntingBanner[], server: GameServer, schedule: RegionalSchedule | undefined,
  releaseLookup: ReleaseDateLookup, howToObtainLookup: HowToObtainLookup, operatorSeriesMap: Record<string, OperatorSeries>) {
  if (server === 'en') return { releaseLookup, howToObtainLookup, operatorSeriesMap };
  const obtain = { ...howToObtainLookup };
  const releases = { ...releaseLookup };
  const field = server.toUpperCase() + ' Standard Addition Date';
  for (const [name, at] of Object.entries(schedule?.standardAdditions ?? {})) {
    if (obtain[name]) obtain[name] = { ...obtain[name], [field]: at };
  }
  const first = new Map<string, HeadhuntingBanner>();
  for (const banner of banners) {
    if (!banner.global_window?.startAt) continue;
    for (const name of [...banner.six_stars, ...banner.five_stars, ...(banner.four_stars ?? []), ...(banner.rate_up_six_stars ?? [])]) {
      const earlier = first.get(name)?.global_window;
      if (!earlier?.startAt || Date.parse(banner.global_window.startAt) < Date.parse(earlier.startAt)) first.set(name, banner);
    }
  }
  for (const [name, info] of Object.entries(obtain)) {
    const debut = first.get(name);
    const window = debut?.global_window;
    const tracked = !!(info['Standard Addition Date'] || info['Projected Standard Addition Date']);
    const regular = info['Standard Headhunting'] === 'Yes' && info.Limited !== 'Yes';
    const original = debut && !/\brerun\b/i.test(debut.name) && (
      debut.pull_type === 'featured' || (debut.pull_type === 'limited' && bannerSeriesFromName(debut.name) !== 'crossover'));
    if (tracked && !info[field] && regular && original && window?.endAt) {
      obtain[name] = { ...info, [field]: window.endAt };
    }
    // Preserve legacy eligibility for launch operators without a featured
    // debut. Never borrow a later EN opening or CN projection for additions.
    const local = obtain[name][field];
    if (typeof local === 'string') releases[name] = local;
    else if (tracked || info.Limited === 'Yes') delete releases[name];
    const known = parseOperatorDate(releases[name], server);
    if (!window?.startAt) continue;
    // A date-only legacy release defaults to reset. When that same day has
    // a local debut, the exact opening wins. A first rate-up days after
    // launch must not move existing operators out of the launch pool.
    const start = new Date(window.startAt);
    const sameDayDebut = original && serverDate(start, server) === releases[name]?.replaceAll('/', '-');
    if (!known || start < known || sameDayDebut) releases[name] = window.startAt;
  }
  return { releaseLookup: releases, howToObtainLookup: obtain, operatorSeriesMap: buildOperatorSeriesMap(banners, obtain) };
}

function findIcon(name: string, pool: GachaItem[]): GachaItem {
  const found = pool.find((item) => item.name === name);
  return found || { name, icon: null };
}

function without(pool: GachaItem[], featured: GachaItem[]): GachaItem[] {
  const featuredNames = new Set(featured.map((f) => f.name));
  return pool.filter((item) => !featuredNames.has(item.name));
}

export function parseBannerWindow(banner: HeadhuntingBanner) {
  const global = Boolean(banner.global_date);
  return parseGameWindow(global ? banner.global_date : banner.cn_date,
    global ? banner.global_window : banner.cn_window, global ? banner.timingServer ?? 'global' : 'cn',
    banner.pull_type === 'standard' || banner.pull_type === 'kernel');
}

export function bannerRun(banner: HeadhuntingBanner): BannerDates {
  const window = parseBannerWindow(banner);
  return {
    start: window?.start ?? null, end: window?.end ?? null,
    server: banner.timingServer ?? 'en', estimated: !!banner.global_date_estimated,
  };
}

// An EN rate-up can arrive before JP or KR confirms that operator. Keep
// the local rotation pending instead of redistributing the missing slot.
export function simulatorLineup(banner: HeadhuntingBanner, lookup: HowToObtainLookup): HeadhuntingBanner {
  if (banner.pull_type !== 'kernel' || isLineupPending(banner)) return banner;
  const run = bannerRun(banner);
  const names = [...banner.six_stars, ...banner.five_stars, ...(banner.four_stars ?? [])];
  if (!names.some(name => regionalKernelEligible(lookup[name] ?? {}, run) === false)) return banner;
  return { ...banner, lineupSource: 'pending', banner_image: null, announcedLineup: undefined,
    six_stars: [], five_stars: [], four_stars: [], rate_up_six_stars: [] };
}

export function parseBannerDate(banner: HeadhuntingBanner): Date | null {
  return parseBannerWindow(banner)?.start ?? null;
}

export function parseBannerEndDate(banner: HeadhuntingBanner): Date | null {
  return parseBannerWindow(banner)?.end ?? null;
}

export const PULL_TYPE_TO_MECHANIC: Record<string, BannerType> = {
  featured: 'featured',
  limited: 'limited',
  special: 'crossover', // Special Headhunting banners are one-off, exclusive Crossover-style banners
  standard: 'standard',
  kernel: 'kernel',
  orienteering: 'orienteering',
  joint: 'joint',
  celebration: 'celebration',
  stronghold: 'stronghold',
  unknown: 'unsupported',
};

/** Determines which six-stars are the TRUE featured ones for display
 * purposes (e.g. the sidebar banner list) -- same logic buildRealBannerConfig
 * uses internally, extracted so both stay in sync rather than the UI
 * showing raw scraped order while the simulator uses the corrected one. */
export function getDisplayFeaturedSixStars(banner: HeadhuntingBanner, releaseLookup: ReleaseDateLookup): string[] {
  if (getMechanicType(banner) === 'celebration') return [banner.name];
  if (banner.timingServer === 'jp' || banner.timingServer === 'kr') return banner.six_stars;
  const isLimitedCrossover = banner.pull_type === 'limited' && bannerSeriesFromName(banner.name) === 'crossover';
  if (banner.pull_type !== 'limited' || isLimitedCrossover) {
    return banner.six_stars;
  }
  const combined = [...banner.six_stars, ...(banner.rate_up_six_stars || [])];
  const sorted = combined
    .map((name) => ({ name, date: getReleaseDate(name, releaseLookup) }))
    .sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return b.date.getTime() - a.date.getTime();
    })
    .map((x) => x.name);
  return sorted.slice(0, 2);
}

/** Display-only wrapper around getDisplayFeaturedSixStars: says whether
 * the banner is a rerun, so a list can mark each name ("Thorns (Rerun)").
 * Kept separate from the
 * underlying function, which is also used for actual game logic
 * (e.g. celebrationExcludeNames) that needs the real, unmodified
 * operator name to match against the operator database -- appending
 * text there would break that matching. */
export function getDisplayFeaturedSixStarsWithRerun(banner: HeadhuntingBanner, releaseLookup: ReleaseDateLookup): { names: string[]; rerun: boolean } {
  const names = getDisplayFeaturedSixStars(banner, releaseLookup);
  // Celebration's display value IS the banner's own name, which
  // already includes "Rerun" if it's a rerun -- marking it again would
  // produce "... Rerun Rerun". The page words the mark (components/gacha/strings.ts).
  return { names, rerun: getMechanicType(banner) !== 'celebration' && /\bRerun\b/i.test(banner.name) };
}

/** Determines the actual pull mechanic for a banner -- a Limited banner
 * without a Festival/Celebration/Carnival tag is Crossover, a Kernel
 * banner named "Kernel Locating #N" is its own choose-2-six/choose-3-five
 * mechanic, everything else follows PULL_TYPE_TO_MECHANIC directly.
 * Exported so any UI that needs to group/label banners by mechanic
 * (e.g. the category sidebar) uses the exact same logic the simulator
 * itself uses, rather than a second copy that can silently drift out
 * of sync. */
export function getMechanicType(banner: HeadhuntingBanner): BannerType {
  if (banner.pull_type === 'kernel') {
    // CLASSIC_ATTAIN uses the Kernel roster with Celebration's first-unowned rule.
    // Older simulator releases omitted the client pool IDs.
    const pool = banner.globalPoolId ?? banner.cnPoolId;
    if (pool ? pool.startsWith('CLASSIC_ATTAIN_') : /^Celebration - Kernel #\d+/.test(banner.name)) return 'celebration';
    if (/^Kernel Locating #\d+/.test(banner.name)) return 'kernelLocating';
  }
  if (/^The Front That Was #\d+/i.test(banner.name)) return 'trio';
  const isLimitedCrossover = banner.pull_type === 'limited' && bannerSeriesFromName(banner.name) === 'crossover';
  // Earlier releases omitted client IDs and classified these three as unknown.
  if (banner.pull_type === 'unknown') {
    if (banner.cnPoolId === 'NORM_79_0_3' || banner.name === '[Headhunting] Stronghold Headhunting') return 'stronghold';
    if (/^\[Limited-Time\] (Misty Wild|Quicksand Vortex)$/.test(banner.name)) return 'standard';
  }
  return isLimitedCrossover ? 'crossover' : PULL_TYPE_TO_MECHANIC[banner.pull_type] ?? 'unsupported';
}

// Use the regional client's rule ID when available. Date fallbacks cover older
// archive records without IDs. CN selection rollout: ak.hypergryph.com/news/3064.html.
function sixStarGuarantee(banner: HeadhuntingBanner, mechanic: BannerType): BannerConfig['sixStarGuarantee'] {
  const cn = banner.timingServer === 'cn' || !banner.global_date;
  const pool = cn ? banner.cnPoolId : banner.globalPoolId;
  const start = (banner.global_date || banner.cn_date || '').slice(0, 10);
  if (mechanic === 'limited') return start >= (cn ? '2024/05/01' : '2024/10/31') ? 'limitedBonus' : undefined;
  if (mechanic === 'featured') {
    const focused = pool ? pool.startsWith('SINGLE_') : start >= (cn ? '2023/04/06' : '2023/10/24');
    return focused ? 'focused' : undefined;
  }
  if (mechanic === 'crossover') {
    // The original Monster Hunter run and its rerun have different rules
    // (ak.hypergryph.com/news/2023033630 and /news/9699).
    return (banner.cn_date ?? banner.global_date ?? '').slice(0, 10) >= '2026/06/01' ? 'every120' : 'first120';
  }
  const standard = banner.pull_type === 'standard';
  if (!standard && (mechanic !== 'kernel' || !/^Kernel #/.test(banner.name))) return undefined;
  const first = cn ? (standard ? '2025/03/13' : '2025/03/20') : (standard ? '2025/08/29' : '2025/09/09');
  const selection = pool ? /^(?:CLASSIC_)?DOUBLE_/.test(pool) : start >= first;
  return selection ? 'selection' : undefined;
}

/** Apply ownership only to the first 6★. Owning everyone leaves the full pool open. */
export function celebrationSelection(banner: BannerConfig, isMissing: (name: string) => boolean): BannerConfig {
  const full = banner.sixStarFeatured;
  const missing = full.filter(op => isMissing(op.name));
  return missing.length && missing.length < full.length
    ? { ...banner, sixStarFeatured: missing, celebrationFullPool: full }
    : banner;
}

export function buildRealBannerConfig(
  banner: HeadhuntingBanner,
  pools: GachaIconPools,
  excludeSixStarNames: string[] = [],
  kernelLookup: KernelAdditionLookup = {},
  releaseLookup: ReleaseDateLookup = {},
  kernelExclusiveNames: Set<string> = new Set(),
  howToObtainLookup: HowToObtainLookup = {},
  operatorSeriesMap: Record<string, OperatorSeries> = {}
): BannerConfig {
  const type = getMechanicType(banner);
  const kernel = banner.pull_type === 'kernel';
  const run = bannerRun(banner);
  if (run.server !== 'en' && isLineupPending(banner)) {
    return { label: banner.name, description: '', type, sixStarFeatured: [], fiveStarFeatured: [],
      otherSixStarPool: [], otherFiveStarPool: [], fourStarPool: [], threeStarPool: [] };
  }
  const eligible = (pool: GachaItem[], exclude: GachaItem[] = []) => buildEligiblePool(
    pool, howToObtainLookup, releaseLookup, kernelLookup, run, kernel, new Set(exclude.map(op => op.name)),
  );
  const excluded = new Set(excludeSixStarNames);
  if (type === 'celebration') {
    // A pending Kernel celebration must not derive a roster from CN dates.
    const sixStarFeatured = isLineupPending(banner) ? [] : kernel && run.server === 'en' ? eligible(pools.six)
      : banner.six_stars.map(name => findIcon(name, pools.six));
    return celebrationSelection({
      label: banner.name, description: '', type,
      sixStarFeatured, otherSixStarPool: [],
      fiveStarFeatured: [], otherFiveStarPool: eligible(pools.five),
      fourStarPool: eligible(pools.four), threeStarPool: eligible(pools.three),
    }, name => !excluded.has(name));
  }

  // Featured operators debut before entering Standard. Only Kernel
  // candidates must already be in their own pool during this run.
  const candidates = (names: string[], pool: GachaItem[]) => {
    const items = names.map(name => findIcon(name, pool));
    // Older releases lack the original transfer date for some named
    // candidates. Retain the launch fallback for those slots only.
    return kernel ? items.filter(({ name }) => isEligibleForKernelBanner(
      howToObtainLookup[name] ?? {}, parseOperatorDate(releaseLookup[name], run.server),
      getKernelAdditionDate(name, kernelLookup, run.server), run,
    )) : items;
  };
  const featured = getDisplayFeaturedSixStars(banner, releaseLookup);
  const sixStarFeatured = candidates(featured.filter(name => !excluded.has(name)), pools.six);
  const fiveStarFeatured = candidates(banner.five_stars, pools.five);
  const fourStarFeatured = candidates(banner.four_stars ?? [], pools.four);
  const rateUpSixStars = type === 'limited' ? [...banner.six_stars, ...(banner.rate_up_six_stars ?? [])]
    .filter(name => !featured.includes(name) && !excluded.has(name)).map(name => findIcon(name, pools.six)) : [];

  const fixedSix = ['joint', 'orienteering', 'kernelLocating', 'trio', 'stronghold', 'unsupported'].includes(type);
  const fixedFive = ['joint', 'kernelLocating', 'unsupported'].includes(type);
  const otherSixStarPool = fixedSix ? [] : eligible(pools.six, [...sixStarFeatured, ...rateUpSixStars]);
  const otherFiveStarPool = fixedFive ? [] : eligible(pools.five, fiveStarFeatured);

  if (type === 'limited') {
    // Add only Limited-exclusive members of this series. Never union an
    // unfiltered Standard list back into the time-gated opening roster.
    const series = bannerSeriesFromName(banner.name);
    const rest = without(pools.six, [...sixStarFeatured, ...rateUpSixStars, ...otherSixStarPool]);
    for (const item of rest) {
      if (operatorSeriesMap[item.name] !== series || howToObtainLookup[item.name]?.Limited !== 'Yes'
        || kernelExclusiveNames.has(item.name)) continue;
      const date = getReleaseDate(item.name, releaseLookup);
      if (!date) continue;
      date.setUTCMonth(date.getUTCMonth() + 10);
      if (!run.start || date <= run.start) otherSixStarPool.push(item);
    }
  }

  return {
    label: banner.announcedBannerName ?? banner.name, description: '', type, sixStarGuarantee: sixStarGuarantee(banner, type),
    sixStarFeatured, fiveStarFeatured, otherSixStarPool, otherFiveStarPool,
    ...(type === 'limited' ? {
      rateUpSixStars,
      limitedExclusiveSixStar: sixStarFeatured.find(op => howToObtainLookup[op.name]?.Limited === 'Yes') ?? sixStarFeatured[0],
    } : {}),
    fourStarShare: announcedFourShare(banner),
    fourStarFeatured: fourStarFeatured.length ? fourStarFeatured : undefined,
    fourStarPool: eligible(pools.four, fourStarFeatured), threeStarPool: eligible(pools.three),
  };
}

// The planner, the simulator and publication checks use the same builder.
export const simulatorBannerConfig = buildRealBannerConfig;

/** Only the chosen 6★ are available on Orienteering. Unchosen 5★
 * candidates rejoin every other eligible Standard 5★ in the 40% pool. */
export function selectedBannerConfig(base: BannerConfig, six: GachaItem[], five: GachaItem[]): BannerConfig {
  return {
    ...base, sixStarFeatured: six, fiveStarFeatured: five,
    otherSixStarPool: base.type === 'kernelLocating' ? without(base.sixStarFeatured, six) : [],
    otherFiveStarPool: without([...base.fiveStarFeatured, ...base.otherFiveStarPool], five),
  };
}

/** Other 6★ operators shown in the simulator's "Other available operators" roster group:
 *  on Limited banners, non-rate-up Limited operators in the pool stay visible before and
 *  after pulls; any off-rate 6★ that has been pulled is also shown. */
export function visibleOtherSixStars(
  banner: Pick<BannerConfig, 'type' | 'otherSixStarPool'>,
  howToObtainLookup: HowToObtainLookup,
  obtainedCounts: Record<string, number>,
): GachaItem[] {
  return banner.otherSixStarPool.filter((item) => {
    const isLimited = banner.type === 'limited' && howToObtainLookup[item.name]?.Limited === 'Yes';
    return isLimited || Boolean(obtainedCounts[item.name]);
  });
}
