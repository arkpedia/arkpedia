import type { Frame } from './mapCapture';

export type TitleEntry = { id: string; name: string; description?: string };
type Line = { width: number; height: number; columns: Float32Array };
const cache = new Map<string, Line>();
const rows = 9;

// Compare the whole EN title against the local catalogue. Only reference
// lettering is cached. No video pixels or text are sent to an OCR service.
function line(width: number, height: number, ink: (x: number, y: number) => number): Line | undefined {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (ink(x, y) < .36) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (left < 1 || right >= width - 2 || top === 0 || bottom === height - 1 || bottom - top < 6 || right - left < 16) return;
  const w = right - left + 1, h = bottom - top + 1;
  const columns = new Float32Array(w * rows);
  for (let x = 0; x < w; x++) for (let y = 0; y < rows; y++) {
    const v = top + (y + .5) * h / rows - .5;
    const a = Math.floor(v), t = v - a;
    columns[x * rows + y] = (1 - t) * ink(x + left, a) + t * ink(x + left, a + 1);
  }
  return { width: w, height: h, columns };
}

function lettering(name: string, size = 14) {
  const key = size + '/' + name;
  const known = cache.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = 400; canvas.height = 24;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.font = size + 'px "Arial Narrow", sans-serif';
  context.fillText(name, 4, 17);
  const { data } = context.getImageData(0, 0, 400, 24);
  const result = line(400, 24, (x, y) => data[(400 * y + x) * 4 + 3] / 255);
  if (result) cache.set(key, result);
  return result;
}

// Bounded column alignment tolerates different glyph widths and subpixel
// rounding, while charging for stretched strokes and missing letters.
function distance(a: Line, b: Line, prefix = false) {
  const n = a.width, m = b.width;
  let last = new Float32Array(m + 1).fill(Infinity), next = last.slice();
  last[0] = 0;
  for (let x = 1; x <= n; x++) {
    next.fill(Infinity);
    const centre = Math.round(x * m / n);
    for (let j = Math.max(1, centre - 10); j <= Math.min(m, centre + 10); j++) {
      let loss = 0;
      for (let k = 0; k < rows; k++) {
        const d = a.columns[(x - 1) * rows + k] - b.columns[(j - 1) * rows + k];
        loss += d * d;
      }
      const weight = !prefix ? 1 : x < n * .42 ? 1.9 : .35;
      next[j] = weight * loss / rows + Math.min(last[j - 1], weight * .04 + Math.min(last[j], next[j - 1]));
    }
    const previous = last;
    last = next;
    next = previous;
  }
  return last[m] / Math.max(n, m);
}

// Two different reward layouts. Check both the separator and the teal
// button at the same column before reading any text or artwork.
export function rewardSlots({ width, height, data }: Frame) {
  if (height !== 540 || Math.abs(width - 960) > 12) return [];
  function card(x: number, dividerY: number, buttonY: number) {
    let teal = 0, divider = 0;
    for (let u = x - 70; u < x + 70; u++) {
      const p = (dividerY * width + u) * 4;
      if (Math.min(data[p], data[p + 1], data[p + 2]) > 25 && Math.max(data[p], data[p + 1], data[p + 2]) < 150) divider++;
      for (let v = buttonY - 13; v <= buttonY + 12; v += 3) {
        const k = (v * width + u) * 4;
        if (data[k + 1] > 85 && data[k + 1] > data[k] + 50 && data[k + 2] > data[k] + 40) teal++;
      }
    }
    return teal >= 80 && divider >= 85;
  }
  for (const columns of [[374, 586], [267, 480, 693]]) {
    if (columns.every(x => card(x, 264, 372))) return columns.map(x => ({ x, obtain: true }));
  }
  return [106, 285, 464, 643, 822].filter(x => card(x, 285, 394)).map(x => ({ x, obtain: false }));
}

export function rewardTitle({ width, data }: Frame, x: number, obtain: boolean, entries: TitleEntry[], ticket = !obtain) {
  if (typeof document === 'undefined' || !entries.length) return;
  const title = line(174, 24, (u, v) => {
    const p = ((v + (obtain ? 234 : 254)) * width + x - 87 + u) * 4;
    return Math.min(1, Math.max(0, (Math.min(data[p], data[p + 1], data[p + 2]) - 60) / 145));
  });
  return catalogueTitle(title, entries, ticket, 16);
}

function catalogueTitle(title: Line | undefined, entries: TitleEntry[], ticket: boolean, size: number) {
  if (!title || title.width < (ticket ? 85 : 35) || title.height > 20) return;
  const scores = entries.map(entry => {
    const ref = lettering(entry.name, size);
    const usable = ref && (ticket || ref.width > title.width * .74 && ref.width < title.width * 1.28);
    return { id: entry.id, value: usable ? distance(title, ref, ticket) : Infinity };
  }).sort((a, b) => a.value - b.value);
  if (scores.length >= 2 && scores[0].value < (ticket ? .083 : .07) &&
      scores[1].value - scores[0].value > (ticket ? .012 : .016)) return scores[0].id;
}

// Encounter rewards have pink names below a white option heading.
// The selected row slides left for confirmation, so inspect both offsets.
export function encounterRewards({ width, height, data }: Frame, entries: TitleEntry[]) {
  if (typeof document === 'undefined' || !entries.length || height !== 540 || Math.abs(width - 960) > 10) return [];
  const rows: { id: string; top: number }[] = [];
  for (const x of [704, 579]) {
    function pink(u: number, v: number) {
      const i = 4 * (v * width + x + u);
      const red = data[i], green = data[i + 1], blue = data[i + 2];
      return blue > green + 10 && red > blue + 30 ? Math.min(1, Math.max(0, (red - green - 24) / 107)) : 0;
    }
    let start = 0;
    for (let y = 76; y < 456; y++) {
      let count = 0;
      for (let u = 2; u < 83; u++) if (pink(u, y) > .36) count++;
      if (count >= 1) {
        if (!start) start = y;
        continue;
      }
      const top = start;
      start = 0;
      if (!top || y - top < 7 || y - top > 15) continue;
      let white = 0;
      for (let v = top - 66; v < top - 32; v += 2) for (let u = 0; u < 170; u += 3) {
        const p = 4 * (v * width + x + u);
        if (Math.min(data[p], data[p + 1], data[p + 2]) > 208) white++;
      }
      if (white < 240) continue;
      const title = line(166, y - top + 8, (u, v) => u < 2 ? 0 : pink(u, top + v - 4));
      const id = catalogueTitle(title, entries, false, 12);
      if (id) rows.push({ id, top });
    }
  }
  return [...new Set(rows.sort((a, b) => a.top - b.top).map(row => row.id))];
}

export function readTitle(frame: Frame, x: number, y: number, entries: TitleEntry[], choices?: string[], suffixHint?: string) {
  if (typeof document === 'undefined' || !entries.length) return;
  const title = line(207, 22, (u, v) => {
    const p = ((y - 32 + v) * frame.width + x + 37 + u) * 4;
    const r = frame.data[p], g = frame.data[p + 1], b = frame.data[p + 2];
    return g > b + 8 && b > r + 8 ? Math.min(1, Math.max(0, (g - r - 10) / 120)) : 0;
  });
  if (!title || title.height > 15 || (!choices && title.width < 52)) return;
  // Eight promotion books share the same ending. Compare the opening
  // words and the first effect line, which contains the promoted class.
  const effect = title.width > 120 ? line(202, 14, (u, v) => {
    const p = ((y - 11 + v) * frame.width + x + 37 + u) * 4;
    const value = Math.min(frame.data[p], frame.data[p + 1], frame.data[p + 2]);
    return Math.min(1, Math.max(0, (value - 40) / 145));
  }) : undefined;
  let best = Infinity, second = Infinity, winner: TitleEntry | undefined;
  for (const entry of entries) {
    if (choices && !choices.includes(entry.id)) continue;
    const template = lettering(entry.name);
    if (!template || template.width < title.width * .74 || template.width > title.width * 1.28) continue;
    const promotion = entry.description?.match(/^Immediately Promote a [A-Za-z]+ Operator/)?.[0];
    let score = distance(title, template, !!promotion);
    if (promotion && effect && effect.width > 135) {
      const hint = lettering(promotion, 12);
      if (hint && hint.width > effect.width * .75 && hint.width < effect.width * 1.3) {
        score = .75 * score + .25 * distance(effect, hint);
      }
    }
    if (score < best) { second = best; best = score; winner = entry; }
    else second = Math.min(second, score);
  }
  if (!winner || best > (choices ? .091 : .068) || second - best < (choices ? .011 : .018)) return;
  // A tiny or clipped suffix must not turn an upgraded item into its base.
  const name = winner.name;
  if ((entries.some(e => e.name.startsWith(name + ' - ')) || / - [αβγ]$/.test(name)) &&
      suffixHint !== winner.id) return;
  return winner.id;
}
