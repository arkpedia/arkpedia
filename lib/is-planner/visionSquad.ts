import type { Frame } from './mapCapture';
import type { InventoryHit } from './visionInventory';
import type { SquadOperator } from './squad';

type Template = { id: string; values: Float32Array };
const indexes = new WeakMap<SquadOperator[], Template[]>();

// Match the central face area. Class, DP, name and level overlays vary
// across views. Keep only reference vectors in memory between frames.
function normalize(values: Float32Array) {
  let sum = 0, squares = 0;
  for (const v of values) { sum += v; squares += v * v; }
  const mean = sum / values.length;
  const norm = Math.sqrt(Math.max(0, squares - sum * mean));
  if (norm < 16 * Math.sqrt(values.length)) return false;
  for (let i = 0; i < values.length; i++) values[i] = (values[i] - mean) / norm;
  return true;
}

function indexFor(operators: SquadOperator[]) {
  const existing = indexes.get(operators);
  if (existing) return existing;
  const records: Template[] = [];
  for (const op of operators) for (const picture of op.portraits) {
    const pixels = atob(picture);
    const values = new Float32Array(108);
    let k = 0;
    for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) {
      const i = 4 * (y * 10 + x);
      const alpha = pixels.charCodeAt(i + 3) / 255;
      for (let c = 0; c < 3; c++) values[k++] = pixels.charCodeAt(i + c) * alpha + (1 - alpha) * 65;
    }
    if (normalize(values)) records.push({ id: op.id, values });
  }
  indexes.set(operators, records);
  return records;
}

function match(frame: Frame, refs: Template[], cx: number, cy: number, size: number, card = false, deployment = false) {
  const { width, height, data } = frame;
  const patch = new Float32Array(108);
  let best = 0, second = 0, id = '';
  for (const scale of [.91, 1, 1.1]) for (const dx of [-.06, 0, .06]) for (const dy of [-.06, 0, .06]) {
    const side = size * scale, x = cx + dx * size, y = cy + dy * size;
    if (x < side * .31 || x + side * .31 >= width || y < side * .31 || y + side * .31 >= height) continue;
    let k = 0;
    for (let row = -3; row < 3; row++) for (let col = -3; col < 3; col++) {
      const left = Math.round(x + col * side / 10), right = Math.round(x + (col + 1) * side / 10);
      const top = Math.round(y + row * side / 10), bottom = Math.round(y + (row + 1) * side / 10);
      let r = 0, g = 0, b = 0;
      for (let v = top; v < bottom; v++) for (let u = left; u < right; u++) {
        const i = 4 * (v * width + u);
        r += data[i]; g += data[i + 1]; b += data[i + 2];
      }
      const n = (bottom - top) * (right - left);
      patch[k++] = r / n; patch[k++] = g / n; patch[k++] = b / n;
    }
    if (!normalize(patch)) continue;
    for (const ref of refs) {
      let score = 0;
      for (let i = 0; i < patch.length; i++) score += ref.values[i] * patch[i];
      if (score > best) {
        if (ref.id !== id) second = best;
        id = ref.id;
        best = score;
      } else if (ref.id !== id && score > second) second = score;
    }
  }
  if (deployment) return best >= .92 && best - second >= .075 ? id : undefined;
  // Only a confirmed roster card can use the narrower margin, and
  // only for a very close match. Deployment portraits remain stricter.
  return best > .82 && best - second > (card && best >= .94 ? .04 : .055) ? id : undefined;
}

export function operatorDrawer({ width, height, data }: Frame) {
  if (height !== 540 || Math.abs(width - 960) > 12 || data.length !== width * height * 4) return false;
  let arrow = 0, label = 0, bar = 0, footer = 0, pane = 0;
  for (let v = 495; v < 532; v++) for (let x = 722; x < 754; x++) {
    const i = (v * width + Math.round(x * width / 960)) * 4;
    if (Math.min(data[i], data[i + 1], data[i + 2]) > 190) {
      if (v < 515) arrow++;
      else label++;
    }
  }
  if (arrow < 20 || label < 12) return false;
  for (let x = 6; x < 220; x++) {
    // The closed Operator button is also white on a dark footer.
    // Require the bright, full-height information pane above the bar.
    for (const y of [92, 156, 202, 254, 335, 408]) {
      const i = (y * width + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 180) pane++;
    }
    if (data[(224 * width + x) * 4] < 140) bar++;
    // The collectible row can fill the lower left. Sample the dark
    // divider above it instead of treating collected icons as noise.
    if (data[(485 * width + x + 255) * 4] < 65) footer++;
  }
  return pane > 800 && bar > 160 && footer > 150;
}

// The voucher screen has a Hope strip at the top and a blue Confirm
// button. Locate gold price badges on each row independently of scrolling.
// Never feed these matches into the owned-roster reader.
export function recruitOffers(frame: Frame, operators: SquadOperator[]): (string | null)[] | undefined {
  const { width, height, data } = frame;
  if (Math.abs(width - 960) > 12 || height !== 540 || data.length !== width * height * 4) return;
  const at = (x: number, y: number) => 4 * (Math.round(y) * width + Math.round(x * width / 960));
  let gold = 0, confirm = 0;
  for (let y = 14; y < 31; y++) for (let x = 300; x < 372; x++) {
    const i = at(x, y);
    if (data[i] > 95 && data[i + 1] > 55 && data[i + 2] < 70 && data[i] > data[i + 1]) gold++;
  }
  if (gold < 350) return;
  for (let y = 496; y < 526; y++) for (let x = 814; x < 939; x += 2) {
    const i = at(x, y);
    if (data[i + 2] > 110 && data[i + 1] > 70 && data[i + 2] > data[i] + 65) confirm++;
  }
  if (confirm < 300) return;
  const hits: (string | null)[] = [];
  const refs = indexFor(operators);
  for (const y of [133, 225.5, 318, 410.5]) {
    let span = 0;
    for (let x = 268; x < 960; x++) {
      let count = 0;
      for (let dy = -4; dy <= 4; dy++) {
        const i = at(x, y + dy);
        if (data[i] > 100 && data[i + 1] > 55 && data[i + 2] < 65 && data[i] > data[i + 1] + 12) count++;
      }
      if (count >= 6) { span++; continue; }
      if (span >= 21 && span <= 29) {
        const id = match(frame, refs, (x - span / 2 - 62.5) * width / 960, y - 9, 73, true);
        hits.push(id ?? null);
      }
      span = 0;
    }
  }
  return hits;
}

export function readOperators(frame: Frame, operators: SquadOperator[], explicit = false, deploymentOnly = false): InventoryHit[] {
  const { width, height, data } = frame;
  if (!operators.length || height !== 540 || Math.abs(width - 960) > 12 || data.length !== 4 * width * height) return [];
  function count(x: number, y: number, w: number, h: number, test: (r: number, g: number, b: number) => boolean) {
    let n = 0;
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) {
      const i = (v * width + Math.round(u * width / 960)) * 4;
      if (test(data[i], data[i + 1], data[i + 2])) n++;
    }
    return n;
  }
  const white = (r: number, g: number, b: number) => Math.min(r, g, b) > 215;
  const battle = count(897, 25, 30, 22, white) > 170 && count(812, 16, 48, 40, white) > 90 &&
    count(500, 7, 35, 28, (r, g, b) => b > 150 && b > r + 65 && g > 75) > 30;
  if (deploymentOnly && !battle) return [];
  const squad = count(646, 12, 113, 32, (r, _g, b) => b > 165 && b > r + 60) > 140 &&
    count(901, 8, 58, 43, (r, g) => r > 150 && r > g + 55) > 100 &&
    count(781, 488, 168, 47, (r, g, b) => r > 175 && g > 65 && b < 115) > 200;
  // The map's Operator drawer has a dark footer with a white Hide arrow,
  // a light details pane, and four short cards per column. Recruitment
  // offers have neither this footer control nor the Skill / Branch+ bar.
  const drawer = operatorDrawer(frame);
  if (deploymentOnly && (squad || drawer)) return [];
  if (!battle && !squad && !drawer && !explicit) return [];
  const refs = indexFor(operators);
  const hits = new Set<string>();
  function slot(x: number, y: number, size: number) {
    const id = match(frame, refs, x * width / 960, y, size, drawer, deploymentOnly);
    if (id) hits.add(id);
  }
  if (drawer || (explicit && !battle && !squad)) {
    // Locate each card's left edge independently so horizontal scrolling
    // and partial columns do not shift the entire roster by one slot.
    for (const y of [96.5, 189, 281.5, 374]) {
      for (let x = 244; x < 855; x++) {
        const i = (Math.round(y - 31) * width + Math.round(x * width / 960)) * 4;
        if (data[i] > 105 || data[i + 1] > 105 || data[i + 2] > 105) continue;
        // Promotion glows and class badges overlap the lower part
        // of the left edge, leaving the top corner intact.
        if (count(x, Math.round(y - 31), 9, 7, (r, g, b) => Math.max(r, g, b) < 125) < 42) continue;
        // When a third column slides in, the details pane can cover
        // the first column's badge while leaving the entire face visible.
        // Anchor that portrait to the next column's intact corner.
        if (drawer && x >= 474 && x < 524) slot(x - 280.5 + 83.5, y, 73);
        slot(x + 83.5, y, 73);
        x += 222;
      }
    }
  }
  if (battle) {
    for (let i = 0; i < 12; i++) {
      const x = 920 - 80 * i;
      if (deploymentOnly) {
        // A ready deployment slot has a light class tile with a dark glyph
        // and white DP digits on a dark tile. Ignore cooldowns and terrain.
        const dark = (r: number, g: number, b: number) => Math.max(r, g, b) < 100;
        if (count(x - 20, 458, 19, 18, white) < 100 || count(x - 20, 458, 19, 18, dark) < 20 ||
            count(x, 461, 20, 13, white) < 12 || count(x, 461, 20, 13, dark) < 85) continue;
      }
      slot(x, 499, 80);
    }
  } else if (!drawer) {
    for (const x of [167, 437, 728]) for (const y of [145, 229, 312, 395]) slot(x, y, 86);
  }
  return [...hits].map(id => ({ id, kind: 'operator' }));
}
