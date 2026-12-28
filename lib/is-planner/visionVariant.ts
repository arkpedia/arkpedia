import type { Frame } from './mapCapture';

// EN expanded cards print the name in green beside the art. The HUD
// reuses the exact same picture for all four versions, with no title.
// Return a review hint only. Never resolve an icon by its ID order.
export function titleVariant(frame: Frame, x: number, y: number, size: number, variants: string[]) {
  const { width, data } = frame;
  const base = variants.find(id => variants.includes(id + '_a') && variants.includes(id + '_b') && variants.includes(id + '_c'));
  if (!base || size < 44 || y < size * .57) return;
  const left = Math.round(x + size * .58), end = Math.min(width, Math.round(x + size * 4));
  const top = Math.round(y - size * .57), bottom = Math.round(y - size * .24);
  const ink: { x: number; top: number; bottom: number }[] = [];
  for (let col = left; col < end; col++) {
    let min = bottom, max = top - 1;
    for (let row = top; row <= bottom; row++) {
      const i = 4 * (row * width + col);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (g > 105 && g > r + 47 && g > b + 16 && b > r + 20) {
        min = Math.min(min, row);
        max = row;
      }
    }
    if (max >= min) {
      if (ink.length && col - ink[ink.length - 1].x > size * .15) break;
      ink.push({ x: col, top: min, bottom: max });
    }
  }
  if (ink.length < .65 * size || ink[0].x > x + .88 * size) return;
  const last = ink[ink.length - 1], span = (last.x - ink[0].x) / size;
  const min = Math.min(...ink.map(c => c.top)), max = Math.max(...ink.map(c => c.bottom));
  if (end - last.x < size * .30 || span < .95 || max - min < .12 * size || max - min > .27 * size) return;
  // A detached dash immediately before a Greek glyph. Alpha stays on
  // the baseline, beta has an ascender and descender, gamma only the latter.
  const gaps = ink.flatMap((p, i) => i && p.x - ink[i - 1].x > .033 * size ? [i] : []);
  for (const i of gaps) {
    const j = gaps.find(k => k > i);
    if (!j || last.x - ink[j].x > .15 * size || last.x - ink[j].x < .045 * size) continue;
    if (ink[j - 1].x - ink[i].x > .10 * size || j - i < 2 || ink.slice(i, j).some(p => p.bottom - p.top > size * .04)) continue;
    const before = ink.slice(0, i), suffix = ink.slice(j);
    const baseline = before.map(c => c.bottom).sort((a, b) => b - a)[Math.floor(i * .16)];
    const below = (Math.max(...suffix.map(c => c.bottom)) - baseline) / size;
    const above = (baseline - Math.min(...suffix.map(c => c.top))) / size;
    if (above < .075) return;
    if (below <= .018 && above < .15) return base + '_a';
    if (below >= .025 && above >= .15) return base + '_b';
    if (below >= .025 && above < .14) return base + '_c';
    return;
  }
  // No suffix is meaningful only with a complete, calibrated EN title.
  // A clipped name or weak Greek glyph must keep all choices available.
  if (base.endsWith('_legacy_27') && span > 1.72 && span < 1.98 && end - last.x > size * .36) return base;
}
