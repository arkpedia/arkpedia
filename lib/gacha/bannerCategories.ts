import type { BannerType } from './gachaTypes';
import type { HeadhuntingBanner } from './headhuntingBanners';
import { getMechanicType } from './realGachaBanners';
import { upcomingBanners } from './upcomingBanners';

// Navigation groups do not determine odds, pity, guarantees or tutorial rules.
export type DisplayCategory = Exclude<BannerType, 'crossover' | 'stronghold' | 'unsupported'> | 'other' | 'upcoming';
/** The simulator's banner groups in the order its menu lists them. Their names are the page's
 *  own words (components/gacha/strings.ts `category.*`). */
export const CATEGORIES: readonly DisplayCategory[] = ['upcoming', 'featured', 'limited', 'standard', 'kernel', 'kernelLocating', 'joint', 'orienteering', 'celebration', 'trio', 'other'];

export function displayCategory(banner: HeadhuntingBanner): DisplayCategory {
  const mechanic = getMechanicType(banner);
  if (mechanic === 'stronghold') return 'standard';
  if (mechanic === 'unsupported') return 'other';
  return mechanic === 'crossover' ? 'limited' : mechanic;
}

export function groupSimulatorBanners(banners: readonly HeadhuntingBanner[], now: number) {
  const grouped = Object.fromEntries(CATEGORIES.map(category => [category, [] as HeadhuntingBanner[]])) as Record<DisplayCategory, HeadhuntingBanner[]>;
  for (const banner of banners) grouped[displayCategory(banner)].push(banner);
  grouped.upcoming = upcomingBanners(banners, now);
  return grouped;
}
