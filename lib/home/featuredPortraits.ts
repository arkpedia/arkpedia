import { communityOperators } from '@/lib/community/catalogues';
import { portraitPath } from '@/lib/account/portraits';
import { getBannerLineup, TILE_LINEUP_MAX } from '@/lib/gacha/bannerLineup';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';

/** What a featured operator's tile draws (components/home/FeaturedLineup.tsx). */
export interface FeaturedPortrait {
  /** The class, by its English name, for the card's class icon. */
  className: string;
  /** The branch, by its English name, for the card's ring. */
  branch?: string;
  /** The game's 180x360 portrait. Left out while it is not published: the tile then draws the
   *  square icon whole, never cropped to the tall tile (Aphrissa and Pedro came out as
   *  eyes and a chin, 2026-12-16). */
  src?: string;
}

/** The portraits of the operators the given banners feature, by name. From the catalogue the
 *  app ships, so no data release has to carry them; an operator it does not have yet is left
 *  out, and its tile keeps the square icon. */
export async function featuredPortraits(banners: readonly Pick<HeadhuntingBanner, 'six_stars' | 'five_stars' | 'four_stars' | 'rate_up_six_stars' | 'pull_type'>[]): Promise<Record<string, FeaturedPortrait>> {
  const names = new Set(banners.flatMap(banner => {
    const { featured, returning } = getBannerLineup(banner);
    return featured.length > TILE_LINEUP_MAX ? [] : [...featured, ...returning].map(operator => operator.name);
  }));
  if (!names.size) return {};
  return Object.fromEntries((await communityOperators()).flatMap((operator): [string, FeaturedPortrait][] => {
    const id = operator.charIds[0];
    if (!id || !names.has(operator.name)) return [];
    return [[operator.name, { className: operator.className, ...(operator.branch ? { branch: operator.branch } : {}), ...(operator.noPortrait ? {} : { src: portraitPath(`${id}#1`) }) }]];
  }));
}
