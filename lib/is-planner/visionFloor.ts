import type { Frame } from './mapCapture';

// The gold numeral in parentheses uses the same narrow I, slanted V and
// curved brackets across floors. Construct masks in a 540-high reference
// frame, allowing for the slight scaling from a window border or toolbar.
const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI'];
function mask(text: string, scale: number, offset: number, rise: number) {
  const span = (text.length + Number(text.includes('V'))) * 4.8 + 6.6;
  const width = Math.ceil(span * scale) + 7;
  const values = new Float32Array(width * 15);
  const line = (distance: number) => Math.max(0, 1 - Math.abs(distance) / 1.55);
  for (let row = 0; row < 15; row++) for (let col = 0; col < width; col++) {
    const y = (row - 7 - rise) / scale, x = (col - 3 - offset) / scale;
    const bracket = line(Math.min(x, span - x) - .06 * y * y);
    let ink = Math.abs(y) < 5.8 ? bracket : 0;
    if (Math.abs(y) <= 4.8) {
      let pen = 5.7;
      for (const char of text) {
        if (char === 'I') ink = Math.max(ink, line(x - pen));
        else {
          const t = (y + 4.8) / 9.6;
          ink = Math.max(ink, line(x - pen - t * 3), .58 * line(x - pen - 6 + t * 3));
          pen += 4.8;
        }
        pen += 4.8;
      }
    }
    values[row * width + col] = ink;
  }
  const mean = values.reduce((a, b) => a + b) / values.length;
  const length = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0));
  return { width, values: values.map(v => (v - mean) / length) };
}

const masks = numerals.map(text => [1, .94, .87, .81, 1.055].flatMap(scale =>
  [0, .5].flatMap(offset => [0, .5].map(rise => mask(text, scale, offset, rise)))));

export function readFloorNumber({ width, height, data }: Frame): number | undefined {
  if (height < 300 || width < height * 1.4 || width > height * 3) return;
  const factor = height / 540;
  const stride = 216, rows = 78;
  const gold = new Uint8Array(stride * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < stride; x++) {
    const i = (Math.round((y + 12) * factor) * width + Math.round(width / 2 + (x - 155) * factor)) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    gold[y * stride + x] = r > g && g > b ? Math.min(r - b, (g - b) * 1.6) : 0;
  }
  const scores = new Float32Array(masks.length);
  // Reject a shorter numeral embedded in a longer one by checking for
  // another gold stroke immediately outside either parenthesis.
  const edge = (x: number) => {
    for (let col = x - 1; col <= x + 1; col++) {
      if (gold[col - stride] + gold[col] + gold[col + stride] > 290) return true;
    }
    return false;
  };
  let candidates = 0;
  for (let y = 7; y < rows - 7; y++) for (let x = 6; x < stride - 32; x++) {
    const start = y * stride + x;
    if (gold[start] < 95 || gold[start] < gold[start - 1] || gold[start] < gold[start + 1]) continue;
    if (edge(start - 5)) continue;
    if (++candidates > 350) return;
    for (let n = 0; n < masks.length; n++) for (const shape of masks[n]) {
      const end = start + shape.width - 7;
      if (Math.max(gold[end - 1], gold[end], gold[end + 1]) < 90 || edge(end + 5)) continue;
      let sum = 0, squares = 0, dot = 0, k = 0;
      for (let v = -7; v <= 7; v++) {
        const base = start + v * stride - 3;
        for (let u = 0; u < shape.width; u++) {
          const b = gold[base + u];
          dot += b * shape.values[k++];
          sum += b;
          squares += b * b;
        }
      }
      const norm = Math.sqrt(squares - sum * sum / k);
      if (norm > 25 * Math.sqrt(k)) scores[n] = Math.max(scores[n], dot / norm);
    }
  }
  const high = Math.max(...scores);
  if (high > .65 && scores.filter(s => s >= high - .06).length === 1) return scores.indexOf(high) + 1;
}
