import { canvasFont } from '@/lib/ui/canvasFont';
import { loadAssetImage } from '@/lib/assets/assetRetry';
import { WIDE_TILE_RATIO, type TierItem } from '@/lib/tier-list/catalogue';
import { cropsFromTop, isModeMark, isSvgMark, isWideTile, tileImage, tileWidthForHeight } from './tierTile';

/*
 * What the makers' share images have in common (TierListShareImage, ChartShareImage): the
 * art, loaded again with CORS (the tiles on the page were not, and a canvas that drew
 * anything else cannot be exported), and one tile drawn as the page draws it.
 */

export interface PlacedTileLayout {
  item: TierItem;
  x: number;
  width: number;
  height: number;
}

export interface TileLineLayout {
  items: PlacedTileLayout[];
  width: number;
  height: number;
}

/** Wrap mixed square (1:1) and wide (16:9) tiles into horizontal lines within `maxWidth`,
 *  keeping every tile on a line at the same height unless a narrow cell clamps wide tiles. */
export function layoutTileLines(items: readonly TierItem[], tileHeight: number, maxWidth: number, gap: number): TileLineLayout[] {
  const lines: TileLineLayout[] = [];
  let current: PlacedTileLayout[] = [];
  let lineWidth = 0;
  let lineHeight = 0;
  const safeMax = Math.max(1, maxWidth);

  for (const item of items) {
    const rawW = tileWidthForHeight(item, tileHeight);
    const width = Math.min(safeMax, rawW);
    const height = width < rawW ? Math.max(1, Math.round(width / (isWideTile(item) ? WIDE_TILE_RATIO : 1))) : tileHeight;
    if (current.length > 0 && lineWidth + gap + width > safeMax) {
      lines.push({ items: current, width: lineWidth, height: lineHeight });
      current = [];
      lineWidth = 0;
      lineHeight = 0;
    }
    const x = current.length > 0 ? lineWidth + gap : 0;
    current.push({ item, x, width, height });
    lineWidth = x + width;
    lineHeight = Math.max(lineHeight, height);
  }
  if (current.length > 0) lines.push({ items: current, width: lineWidth, height: lineHeight });
  return lines;
}

/** Every item's picture by its tile path, as far as it arrived within the deadline. */
export async function loadTileArt(items: readonly TierItem[], url: (path: string) => string, signal: AbortSignal): Promise<Map<string, HTMLImageElement>> {
  const images = new Map<string, HTMLImageElement>();
  const wanted = [...new Set(items.map(tileImage))];
  const deadline = new Promise<void>((resolve) => { const timer = window.setTimeout(resolve, 15000); signal.addEventListener('abort', () => { window.clearTimeout(timer); resolve(); }, { once: true }); });
  await Promise.race([Promise.all(wanted.map(async (path) => { try { images.set(path, await loadAssetImage(url(path), { crossOrigin: 'anonymous', signal })); } catch { /* drawn as its name */ } })), deadline]);
  return images;
}

/** The faces the images draw in, asked for by name: a canvas does not wait for a webfont the
 *  page has not used yet at that weight, and draws a serif in its place. */
export function loadCanvasFonts(): Promise<unknown> {
  const faces = [canvasFont('body', 500, 12), canvasFont('body', 600, 13), '700 26px Rajdhani', canvasFont('mono', 400, 14)];
  return Promise.race([Promise.all(faces.map((face) => document.fonts.load(face))).then(() => document.fonts.ready), new Promise((resolve) => window.setTimeout(resolve, 2500))]).catch(() => undefined);
}

export const fitText = (c: CanvasRenderingContext2D, text: string, width: number) => { let value = text; while (value.length && c.measureText(value).width > width) value = value.slice(0, -1); return value === text ? value : `${value.slice(0, -1)}…`; };

export function wrapText(c: CanvasRenderingContext2D, text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width <= width || !line) line = next; else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  return out.length > lines ? [...out.slice(0, lines - 1), fitText(c, out.slice(lines - 1).join(' '), width)] : out.map((value) => fitText(c, value, width));
}

export interface TileInks { ground: string; dim: string; scrimInk: string; scrimAmber: string }

/** One tile at (x, top): its picture cropped or contained as on the page, emblems and mode marks
 *  on their fixed plate, its name where the art did not arrive, and its name plate when names are on. */
export function drawTile(
  c: CanvasRenderingContext2D,
  item: TierItem,
  image: HTMLImageElement | undefined,
  x: number,
  top: number,
  tileHeight: number,
  names: boolean,
  inks: TileInks,
  tileWidth = tileWidthForHeight(item, tileHeight),
) {
  const svgMark = isSvgMark(item);
  const modeMark = isModeMark(item);
  const emblem = item.kind === 'factions' || item.kind === 'archetypes';
  const w = tileWidth;
  const h = tileHeight;
  c.save();
  c.textBaseline = 'middle';
  c.fillStyle = svgMark ? 'rgb(230 236 242)' : (emblem || modeMark) ? 'rgb(20 27 34)' : inks.ground;
  c.fillRect(x, top, w, h);
  if (image && (emblem || svgMark || modeMark || item.kind === 'efCharStories')) {
    const pad = item.kind === 'efCharStories' ? 0 : h * (svgMark ? 0.14 : modeMark ? 0.1 : 0.12);
    const availW = Math.max(1, w - pad * 2);
    const availH = Math.max(1, h - pad * 2);
    const scale = Math.min(availW / image.naturalWidth, availH / image.naturalHeight);
    const dw = image.naturalWidth * scale;
    const dh = image.naturalHeight * scale;
    c.drawImage(image, x + (w - dw) / 2, top + (h - dh) / 2, dw, dh);
  } else if (image) {
    // Cover the tile box: an illustration from its top edge (the figure's upper body), a banner or icon from its centre.
    const targetRatio = w / h;
    const sourceRatio = image.naturalWidth / image.naturalHeight;
    let sx = 0, sy = 0, sw = image.naturalWidth, sh = image.naturalHeight;
    if (sourceRatio > targetRatio) {
      sw = image.naturalHeight * targetRatio;
      sx = (image.naturalWidth - sw) / 2;
    } else if (sourceRatio < targetRatio) {
      sh = image.naturalWidth / targetRatio;
      sy = cropsFromTop(item) ? 0 : (image.naturalHeight - sh) / 2;
    }
    c.drawImage(image, sx, sy, sw, sh, x, top, w, h);
  } else {
    c.font = canvasFont('body', 600, 13); c.textAlign = 'center'; c.fillStyle = inks.dim;
    const name = wrapText(c, item.name, w - 10, 4);
    name.forEach((line, n) => c.fillText(line, x + w / 2, top + h / 2 + (n - (name.length - 1) / 2) * 16));
  }
  if (names && image) {
    // The name plate, as on the page: whose it is, then which of theirs.
    const lines = [item.label, ...(item.sub ? [item.sub] : [])];
    const lineHeight = 15, plate = lines.length * lineHeight + 5;
    c.fillStyle = 'rgb(0 0 0 / 74%)'; c.fillRect(x, top + h - plate, w, plate);
    c.font = canvasFont('body', 500, 12); c.textAlign = 'center';
    lines.forEach((line, n) => { c.fillStyle = n ? inks.scrimAmber : inks.scrimInk; c.fillText(fitText(c, line, w - 6), x + w / 2, top + h - plate + 3 + lineHeight / 2 + n * lineHeight); });
  }
  c.restore();
}
