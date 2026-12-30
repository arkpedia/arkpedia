import { loadAssetImage } from '@/lib/assets/assetRetry';
import { canvasFont } from '@/lib/ui/canvasFont';
import type { versionPulls } from './versionPulls';
import { versionPath, type RewardItem, type VersionReward } from './versions';

interface Row {
  title: string;
  when?: string;
  items?: RewardItem[];
  code?: string;
}
interface RewardImage {
  version: string;
  title: string;
  artwork?: string;
  subtotal: string;
  rows: Row[];
  codes: VersionReward[];
  pulls: ReturnType<typeof versionPulls>;
}

const copy = { game: 'ARKNIGHTS ENDFIELD', rewards: 'REWARDS', subtotal: 'Anniversary subtotal',
  code: 'Redeem in game', by: 'By', site: 'arkpedia.net/endfield', brand: 'ARKPEDIA' };
// Print palette shared with the Endfield material planner, independent of the page theme.
const yellow = '#ffed13', white = '#fcfcf8', muted = '#bebfb8', ground = '#17181a', panel = '#242529';
const display = (size: number) => `700 ${size}px Rajdhani, sans-serif`;

async function loadImages(paths: Set<string | undefined>, resolve: (path: string) => string) {
  const images = new Map<string, HTMLImageElement>();
  const ready = Promise.allSettled([
    ...[display(32), canvasFont('body', 600, 22), canvasFont('mono', 700, 26)].map(face => document.fonts.load(face)),
    ...Array.from(paths, async path => {
      if (path) images.set(path, await loadAssetImage(resolve(path), { crossOrigin: 'anonymous' }));
    }),
  ]);
  // Keep the text and all available illustrations if a CDN request stalls.
  let timer: number | undefined;
  await Promise.race([ready, new Promise(done => { timer = window.setTimeout(done, 8000); })]);
  window.clearTimeout(timer);
  return images;
}

function codeRow({ title, code, endsAt, when, items, summary, description }: VersionReward): Row {
  const offset = endsAt?.slice(19).replace('Z', '').replace(/:00$/, '').replace(/^([+-])0/, '$1');
  const deadline = endsAt ? `${copy.by} ${endsAt.slice(0, 10)} ${endsAt.slice(11, 16)} UTC${offset}` : when;
  return { title, code, when: deadline, items: items?.length ? items : [{ label: summary || description, amount: '' }] };
}

// Keep a source with all its rewards, preserving reading order down each column.
const units = (row: Row) => Math.max(row.code ? 2 : 1, row.items?.length || 0);
function columns(rows: Row[]) {
  const total = rows.reduce((sum, row) => sum + units(row), 0);
  if (rows.length < 2) return [rows];
  let split = 1, used = 0, difference = total;
  rows.forEach((row, i) => {
    used += units(row);
    const gap = Math.abs(total - 2 * used);
    if (gap < difference) { difference = gap; split = i + 1; }
  });
  return [rows.slice(0, split), rows.slice(split)];
}

/** Render the same hydrated rewards and active codes as the guide. Never sum overlapping rewards. */
export async function drawVersionRewardImage(input: RewardImage, resolve: (path: string) => string) {
  const rows = [...input.codes.map(codeRow), ...input.rows];
  const rewards = rows.flatMap(row => row.items || []);
  const images = await loadImages(new Set([input.artwork, ...rewards.map(item => item.icon)]), resolve);
  const hasIcons = rewards.some(item => item.icon && images.has(item.icon));
  const groups = columns(rows);
  const counts = groups.map(group => group.reduce((sum, row) => sum + units(row), 0));
  const inset = 36, gutter = 36, column = 780, header = 184, footer = 74;
  const area = 78 * Math.max(...counts);
  const width = 2 * inset + groups.length * column + (groups.length - 1) * gutter;
  const { pulls } = input;
  const summary = pulls ? 118 : 0;
  const height = header + area + summary + footer;
  const scale = Math.min(1.5, 4096 / height, Math.sqrt(15_500_000 / (width * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.textBaseline = 'middle';
  const body = canvasFont('body', 600, 22), date = canvasFont('body', 500, 20);
  const quantity = canvasFont('mono', 700, 27);
  const rect = (fill: string | CanvasGradient, x: number, y: number, w: number, h: number) => {
    c.fillStyle = fill; c.fillRect(x, y, w, h);
  };
  const label = (value: string, x: number, y: number, room: number, font: string, color = white, align: CanvasTextAlign = 'left') => {
    c.textAlign = align; c.font = font; c.fillStyle = color;
    c.fillText(value, x, y, room);
  };
  const itemName = (name: string, x: number, y: number, room: number) => {
    c.font = body;
    const words = name.split(' ');
    if (words.length < 2 || c.measureText(name).width <= room) return label(name, x, y, room, body);
    const pairs = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    const longest = (pair: string[]) => Math.max(...pair.map(line => c.measureText(line).width));
    const [first, second] = pairs.sort((a, b) => longest(a) - longest(b))[0];
    label(first, x, y - 13, room, body); label(second, x, y + 13, room, body);
  };

  rect(ground, 0, 0, width, height);
  const art = input.artwork && images.get(input.artwork);
  if (art && groups.length > 1) {
    const w = 880, x = width / 2 - w / 2, h = w * art.naturalHeight / art.naturalWidth;
    c.save();
    c.beginPath(); c.rect(0, 0, width, header); c.clip();
    c.drawImage(art, x, -h * .04, w, h);
    const shade = c.createLinearGradient(x, 0, x + w, 0);
    shade.addColorStop(0, ground); shade.addColorStop(.38, 'transparent');
    shade.addColorStop(.65, 'transparent'); shade.addColorStop(1, ground);
    rect(shade, x, 0, w, header);
    c.restore();
  }
  const half = width / 2 - inset - 16;
  label(copy.game, inset, 39, half, display(28), yellow);
  label(`${input.version} ${copy.rewards}`, inset, 95, half, display(76));
  label(input.title, inset, 149, half, canvasFont('body', 600, 26));
  if (input.subtotal) {
    label(copy.subtotal, width - inset, 63, half, canvasFont('body', 600, 25), white, 'right');
    label(input.subtotal, width - inset, 121, half, display(60), yellow, 'right');
  }

  groups.forEach((group, i) => {
    const x = inset + i * (column + gutter), step = area / counts[i];
    let top = header;
    group.forEach((row, index) => {
      const h = units(row) * step, center = top + h / 2;
      rect(row.code ? '#383627' : index % 2 ? '#202124' : panel, x, top, column, h);
      if (index) rect('#393a3e', x, top, column, 1);
      if (row.code) {
        label(copy.code, x + 18, center - 36, 276, body);
        label(row.code, x + 18, center, 276, canvasFont('mono', 700, 35), yellow);
      } else {
        label(row.title, x + 18, center - (row.when ? 12 : 0), 276, display(30));
      }
      if (row.when) label(row.when, x + 18, center + (row.code ? 38 : 17), 276, date, muted);
      const items = row.items || [];
      items.forEach(({ icon, label: name, amount }, j) => {
        const mid = top + (j + .5) * h / items.length;
        const img = icon && images.get(icon);
        if (img) {
          const ratio = 70 / Math.max(img.naturalWidth, img.naturalHeight);
          const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
          c.drawImage(img, x + 342 - w / 2, mid - h / 2, w, h);
        }
        const start = hasIcons ? 386 : 312;
        const value = /^\d{1,2}$/.test(amount) ? '×' + amount : amount;
        c.font = quantity;
        const room = value ? Math.min(150, c.measureText(value).width) + 14 : 0;
        itemName(name, x + start, mid, column - 18 - start - room);
        label(value, x + column - 18, mid, 150, quantity, yellow, 'right');
      });
      top += h;
    });
    rect(yellow, x, header, column, 2);
  });

  if (pulls) {
    const top = header + area, center = top + summary / 2;
    const start = inset + 396, room = width - inset - 18 - start;
    rect(panel, inset, top, width - 2 * inset, summary);
    rect(yellow, inset, top, width - 2 * inset, 2);
    label(pulls.label, inset + 18, center - 19, 200, display(44));
    label(pulls.value, inset + 236, center - 19, 136, display(60), yellow);
    label(pulls.condition, inset + 18, center + 22, 354, canvasFont('body', 500, 24), muted);
    label(pulls.breakdown.join(' '), start, center - (pulls.note ? 19 : 0), room, canvasFont('body', 600, 29));
    label(pulls.note, start, center + 22, room, canvasFont('body', 500, 24), muted);
  }
  label(copy.brand, inset, height - footer / 2, 200, display(30), yellow);
  label(`${copy.site}${versionPath(input.version)}#gifts`, width - inset, height - footer / 2,
    width - 2 * inset - 212, canvasFont('mono', 600, 22), muted, 'right');
  const blob = await new Promise<Blob>((accept, reject) => canvas.toBlob(
    result => result ? accept(result) : reject(new Error('Could not encode the reward image.')), 'image/png'));
  return { blob, width: canvas.width, height: canvas.height };
}
