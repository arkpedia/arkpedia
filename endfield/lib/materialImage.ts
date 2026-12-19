import { canvasFont } from '@/lib/ui/canvasFont';
import { loadAssetImage } from '@/lib/assets/assetRetry';
import { SITE_EDITION } from '@/lib/edition/editions';
import { number } from './gear';
import { nodeGlyph, splashUrl } from './media';
import type { LevelCost } from './materialCosts';

interface Upgrade { key: string; label: string; range: string; icon?: string; items: LevelCost[] }
export interface MaterialGraphic {
  operator: { id: string; name: string; image: string };
  weapon?: { name: string; image: string };
  groups: Upgrade[];
  total: LevelCost[];
  mode: 'total' | 'separate' | 'both';
}

const brand = '/endfield/icon/brand-endfield.webp';
const text = { exp: 'EXP', title: 'Level-up materials', total: 'Total', separate: 'By upgrade', both: 'By upgrade + total', site: 'arkpedia.net/endfield' };
// Fixed Endfield print palette, independent of the reader's browser theme.
const yellow = '#ffed13', white = '#fcfcf8', muted = '#bebfb8', ground = '#17181a', panel = '#242529';
const display = '700 30px Rajdhani';

async function artwork(plan: MaterialGraphic, url: (src: string) => string) {
  const images = new Map<string, HTMLImageElement>();
  const faces = [display, canvasFont('body', 600, 17), canvasFont('mono', 600, 19)];
  const load = async (path: string) => {
    const local = process.env.NODE_ENV === 'development' && SITE_EDITION !== 'endfield' && /^\/endfield\/(materials|base-skill|talent)\//.test(path);
    try {
      const img = await loadAssetImage(url(local ? '/.cache' + path : path), { crossOrigin: 'anonymous' });
      images.set(path, img);
    } catch { /* Every icon has a printed name. */ }
  };
  const splash = splashUrl(plan.operator.id);
  const paths = new Set([brand, ...plan.total.map(item => item.image), ...plan.groups.map(group => group.icon)]);
  if (plan.weapon) paths.add(plan.weapon.image);
  const ready = Promise.allSettled([
    ...faces.map(face => document.fonts.load(face, "A1' →")),
    load(splash).then(() => images.has(splash) ? undefined : load(plan.operator.image)),
    ...Array.from(paths, path => path ? load(path) : undefined),
  ]);
  // A stalled CDN request mustn't discard images that are already decoded.
  let timeout: number | undefined;
  await Promise.race([ready, new Promise(resolve => { timeout = window.setTimeout(resolve, 15000); })]);
  window.clearTimeout(timeout);
  return images;
}

// Keep long resource names intact. Balance the two lines before fitting the wider one.
function nameLines(c: CanvasRenderingContext2D, name: string, width: number) {
  const words = name.split(' ');
  if (words.length === 1 || c.measureText(name).width <= width) return [name];
  const widthOf = (pair: string[]) => Math.max(...pair.map(line => c.measureText(line).width));
  return words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
    .sort((a, b) => widthOf(a) - widthOf(b))[0];
}

/** A PNG at the same resolution on desktop and mobile, using the planner's exact rows. */
export async function materialImage(plan: MaterialGraphic, url: (src: string) => string) {
  const images = await artwork(plan, url);
  const body = canvasFont('body', 600, 17);
  const mono = canvasFont('mono', 600, 19);
  const { operator, total, mode, groups } = plan;
  const weapon = groups.some(row => row.key === 'weapon') ? plan.weapon : undefined;
  // Both upgrade views share the same icon rows. Keep names if an icon failed to load.
  const compact = mode !== 'total' && total.every(item => images.has(item.image));
  const single = total.length <= 3;
  const small = total.length <= 6;
  const columns = single ? 1 : small ? 2 : mode === 'total' || total.length <= 15 ? 3 : 4;
  const rowH = single ? 116 : columns < 4 ? 102 : 88;
  const iconsOnly = compact && mode === 'separate';
  const perRow = small ? 6 : 10;
  const groupHeight = (items: LevelCost[]) => compact ? 12 + 82 * Math.ceil(items.length / perRow) : 62 + Math.ceil(items.length / columns) * rowH;
  const listHeight = (mode === 'total' ? 0 : groups.reduce((sum, g) => sum + groupHeight(g.items), 0)) +
    (mode === 'separate' ? 0 : Math.ceil(total.length / columns) * rowH + (mode === 'both' ? 58 : 0));
  const height = Math.max(small ? 406 : 554, 148 + listHeight, mode === 'total' ? (small ? 378 : 468) + groups.length * 38 : 0);
  // When the splash sets the minimum height, give short icon-only plans more room.
  const rowScale = iconsOnly ? (height - 148) / listHeight : 1;
  const slots = rowScale > 1 ? Math.min(perRow, Math.max(...groups.map(g => g.items.length))) : perRow;
  // Tall plans have room to recap the upgrade targets under the illustration.
  const tall = height > 1750;
  const showTargets = mode === 'total' || tall;
  const side = tall ? 660 : small ? 420 : 550, width = side + (small ? 750 : 1120);
  const start = side + 32, right = width - 32, area = right - start;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1.5, 4096 / height);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.textBaseline = 'middle';
  const rect = (color: string, x: number, y: number, w: number, h: number) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const label = (value: string, x: number, y: number, max: number, font = body, color = white, align: CanvasTextAlign = 'left') => {
    c.font = font; c.fillStyle = color; c.textAlign = align;
    c.fillText(value, x, y, max);
  };
  const art = (path: string | undefined, x: number, y: number, size: number) => {
    const img = path && images.get(path);
    if (!img) return;
    const ratio = size / Math.max(img.naturalWidth, img.naturalHeight);
    const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
    c.drawImage(img, x - w / 2, y - h / 2, w, h);
  };

  const upgradeIcon = (group: Upgrade, x: number, y: number, size: number) => {
    if (group.key !== 'nodes') return art(group.icon, x, y, size);
    c.save();
    c.translate(x - size / 2, y - size / 2);
    c.scale(size / 24, size / 24);
    c.strokeStyle = white;
    c.lineWidth = 2;
    c.lineJoin = 'round';
    c.stroke(new Path2D(nodeGlyph));
    c.restore();
  };

  rect(ground, 0, 0, width, height);
  const targetHeight = tall ? 72 : 38;
  const weaponHeight = weapon ? tall ? 142 : 58 : 0;
  const caption = height - (tall ? 108 : 62) - (showTargets ? groups.length * targetHeight : 0) - weaponHeight;
  c.save();
  c.beginPath(); c.rect(0, 0, side, height); c.clip();
  rect('#303136', 0, 0, side, height);
  for (let x = 0; x < side; x += 30) for (let y = 0; y < height; y += 30) rect('#494a50', x, y, 2, 2);
  // A slanted yellow strip behind the transparent game illustration.
  c.save();
  c.transform(1, 0, -.32, 1, side * .48 + caption * .16, 0);
  rect(yellow, -side * .16, 0, side * .32, height);
  rect(yellow, side * .18, 0, 4, height);
  c.restore();
  const splash = splashUrl(operator.id);
  if (images.has(splash)) art(splash, side / 2, caption * .5, Math.min(side * (tall ? 2.35 : 2.08), caption * 1.25));
  else art(operator.image, side / 2, caption * .5, Math.min(side, caption));
  const shade = c.createLinearGradient(0, caption - 150, 0, caption + 38);
  shade.addColorStop(0, 'transparent'); shade.addColorStop(1, '#101113');
  c.fillStyle = shade; c.fillRect(0, caption - 150, side, height);
  c.restore();
  label(operator.name.toUpperCase(), 30, caption, side - 60, '700 76px Rajdhani');
  let y = caption + (tall ? 108 : 58);
  if (weapon) {
    const x = tall ? 185 : 104;
    art(weapon.image, x / 2, y, weaponHeight);
    label(weapon.name, x, y, side - x - 32, canvasFont('body', 600, tall ? 36 : 23));
    y += weaponHeight;
  }
  if (showTargets) for (const group of groups) {
    if (tall) rect('#393a3e', 30, y - 36, side - 60, 1);
    upgradeIcon(group, tall ? 57 : 47, y, tall ? 48 : 30);
    const x = tall ? 100 : 76;
    label(group.label, x, y, side - x - 160, canvasFont('body', 600, tall ? 27 : 20));
    label(group.range, side - 30, y, 130, tall ? canvasFont('mono', 600, 25) : mono, yellow, 'right');
    y += targetHeight;
  }

  rect(yellow, start, 30, 7, 36);
  label(text.title.toUpperCase(), start + 22, 50, area - 260, '700 44px Rajdhani');
  label(text[mode].toUpperCase(), right, 50, 228, mono, yellow, 'right');
  const list = (items: LevelCost[], top: number) => {
    // Avoid an isolated ninth item under two rows of four.
    const perLine = Math.min(items.length, columns === 4 && items.length === 9 ? 3 : columns);
    const size = area / perLine;
    const itemHeight = mode === 'total' ? (height - 148) / Math.ceil(items.length / columns) : rowH;
    items.forEach((item, i) => {
      const x = start + i % perLine * size, y = top + Math.floor(i / perLine) * itemHeight;
      const mid = y + itemHeight / 2 - 3;
      rect(panel, x, y, size - 6, itemHeight - 6);
      const icon = Math.min(itemHeight - 14, single ? 154 : columns < 4 ? 94 : 68);
      art(item.image, x + 6 + icon / 2, mid, icon);
      const left = x + icon + 10, room = size - icon - 26;
      const title = canvasFont('body', 600, single ? 25 : columns < 4 ? 20 : 17);
      c.font = title;
      const lines = nameLines(c, item.name, room);
      const gap = single ? 30 : columns < 4 ? 24 : 20;
      lines.forEach((line, j) => label(line, left, mid + (j - lines.length + 1) * gap - 2, room, title));
      const baseline = mid + gap + 2;
      const quantity = number(item.amount);
      label(quantity, left, baseline, room, canvasFont('mono', 700, single ? 30 : 23), yellow);
      const offset = c.measureText(quantity).width + 12;
      if (item.exp) label(number(item.exp) + ' ' + text.exp, left + offset, baseline, room - offset, canvasFont('mono', 500, 15), muted);
    });
  };
  y = 92;
  if (mode !== 'total') for (const group of groups) {
    const middle = y + (compact ? groupHeight(group.items) * rowScale / 2 : 24);
    upgradeIcon(group, start + 21, middle, 42);
    const x = start + 50;
    if (compact) {
      rect('#393a3e', start, y, area, 1);
      const font = '700 22px Rajdhani';
      c.font = font;
      const titles = nameLines(c, group.label, 125);
      titles.forEach((title, i) => label(title, x, middle - 13 + (i - (titles.length - 1) * .6) * 22, 125, font));
      label(group.range, x, middle + (titles.length > 1 ? 22 : 13), 125, mono, yellow);
      const step = (area - 180) / slots;
      const zoom = Math.min(rowScale, step / 82, 2);
      group.items.forEach((item, i) => {
        const cx = start + 180 + (i % perRow + .5) * step;
        const cy = y + (47 + Math.floor(i / perRow) * 82) * rowScale;
        art(item.image, cx, cy - 13 * zoom, 57 * zoom);
        label(number(item.amount), cx, cy + 26 * zoom, step - 6, canvasFont('mono', 600, 19 * zoom), white, 'center');
      });
    } else {
      label(group.label, x, middle, area - 220, display);
      label(group.range, right - 6, middle, 155, mono, yellow, 'right');
      list(group.items, y + 51);
    }
    y += groupHeight(group.items) * rowScale;
  }
  if (mode !== 'separate') {
    if (mode === 'both') {
      rect(yellow, start, y + 5, area, 3);
      label(text.total.toUpperCase(), start, y + 34, area, display, yellow);
      y += 58;
    }
    list(total, y);
  }
  label('ARKPEDIA', start, height - 25, 128, '700 24px Rajdhani');
  c.filter = 'brightness(0) invert(1)';
  art(brand, start + 122, height - 26, 28);
  c.filter = 'none';
  label(text.site, right, height - 25, area - 180, canvasFont('mono', 500, 16), muted, 'right');
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    // Release the backing store immediately for repeated exports on mobile.
    canvas.width = canvas.height = 0;
    if (blob) resolve(blob);
    else reject(new Error('PNG'));
  }, 'image/png'));
}
