import { getSkinArtworkSources } from '@/lib/assets/skinArtwork';
import { isWideKind, WIDE_TILE_RATIO, type TierItem } from '@/lib/tier-list/catalogue';

/** A full illustration (promotion or outfit art) is cropped to a square from its top edge,
 *  where the figure's head and shoulders are; an icon is already square. */
export const cropsFromTop = (item: Pick<TierItem, 'kind'>) => item.kind === 'e0' || item.kind === 'e2' || item.kind === 'skins';

/** Landscape banner kinds (events, gamemodes, stories, Endfield patches/stories/maps/gamemodes)
 *  render as 16:9 rectangular tiles sharing the same height as square tiles. */
export const isWideTile = (item: Pick<TierItem, 'kind'>): boolean => isWideKind(item.kind);

/** High-level Arknights gamemode icons live in /mode-marks/ and are square marks rather than
 *  16:9 banners; they sit contained on a clean plate inside wide tiles. */
export const isModeMark = (item: Pick<TierItem, 'image'>): boolean => item.image.includes('/mode-marks/');

/** Monochrome dark SVG marks (such as Paradox Simulation) sit on a crisp light plate. */
export const isSvgMark = (item: Pick<TierItem, 'image'>): boolean => item.image.endsWith('.svg');

/** Tile width in pixels for a given row height (square 1:1 or widescreen 16:9). */
export const tileWidthForHeight = (item: Pick<TierItem, 'kind'>, height: number): number => (
  isWideKind(item.kind) ? Math.round(height * WIDE_TILE_RATIO) : height
);

/** The picture a tile draws: an illustration's 320px rendition (the full file is a megabyte
 *  or more, and a pool holds hundreds), an icon as it is. */
export function tileImage(item: Pick<TierItem, 'kind' | 'image'>): string {
  return cropsFromTop(item) ? getSkinArtworkSources(item.image)?.webp[320] ?? item.image : item.image;
}
