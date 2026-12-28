import type { Frame } from './mapCapture';
import { signatures, bossSignatures } from './visionSignatures';

// Compare colours and shapes together. Centring on a shared mean across RGB
// keeps hue while removing much of the brightness change outside player vision.
function normalize(values: Float32Array) {
  let sum = 0, squares = 0;
  for (const v of values) { sum += v; squares += v * v; }
  const mean = sum / values.length;
  const length = Math.sqrt(Math.max(0, squares - mean * sum));
  if (length < 1) return false;
  for (let i = 0; i < values.length; i++) values[i] = (values[i] - mean) / length;
  return true;
}

const ordinary = Object.keys(signatures).length;
const trader = Object.keys(signatures).indexOf('SCRAP_SHOP');
const references = Object.entries({ ...signatures, ...bossSignatures }).map(([kind, hex]) => {
  const vector = Float32Array.from(hex.split('').map(n => parseInt(n, 16)));
  normalize(vector);
  return { kind, vector };
});

export function readNode({ data, width, height }: Frame, x: number, y: number, pitch: number, boss = false, includeHidden = false) {
  const margin = (boss ? .64 : .32) * pitch + 1;
  if (x < margin || x >= width - margin || y < margin || y >= height - margin) return;
  const patch = new Float32Array(9 * 9 * 3);
  const scores = new Float32Array(boss ? references.length : ordinary);
  // Allow sub-cell drift from the measured grid. Sample four points in each
  // block rather than scaling a bitmap or revisiting the entire frame.
  // The PC Obscure Trader spans about 65% of a cell. Sampling it only
  // at full size can match the gold portal instead. Keep the smaller
  // search exclusive to this icon and retain the usual runner-up check.
  for (const scale of boss ? [1, 1.75, 1.9, 2] : [.65, .90, 1]) {
    const first = scale === .65 ? trader : 0;
    const end = scale === .65 ? trader + 1 : scores.length;
    const block = pitch * scale / 20;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      let index = 0;
      for (let row = -4; row <= 4; row++) for (let col = -4; col <= 4; col++) {
        const u = x + (col + .6 * dx) * block, v = y + (row + .6 * dy) * block;
        const left = Math.round(u - block / 4), right = Math.round(u + block / 4);
        const top = Math.round(v - block / 4) * width, bottom = Math.round(v + block / 4) * width;
        for (let c = 0; c < 3; c++) {
          patch[index++] = data[(top + left) * 4 + c] + data[(top + right) * 4 + c] +
            data[(bottom + left) * 4 + c] + data[(bottom + right) * 4 + c];
        }
      }
      if (!normalize(patch)) continue;
      for (let k = first; k < end; k++) {
        const { vector } = references[k];
        let score = 0;
        for (let i = 0; i < patch.length; i++) score += vector[i] * patch[i];
        if (score > scores[k]) scores[k] = score;
      }
    }
  }
  let winner = 0, next = 0;
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > scores[winner]) { next = scores[winner]; winner = i; }
    else next = Math.max(next, scores[i]);
  }
  const kind = references[winner].kind;
  if (boss) {
    // A large, multicoloured boss insignia is distinct from an ordinary
    // combat node. The exact boss variant is not inferred or persisted.
    if (winner >= ordinary && scores[winner] >= .69 && scores[winner] - next >= .025) return 'BATTLE_BOSS';
    return;
  }
  if (scores[winner] - next < .045) return;
  // Fog can locate a tile without revealing its type.
  if (kind.startsWith('HIDE_')) return includeHidden && scores[winner] > .71 ? 'HIDDEN' : undefined;
  // Viewpoints have a dark core and a small amber ring. Require the actual
  // amber highlights to distinguish one from a white item overlay.
  if (kind === 'LIGHT') {
    let amber = 0;
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      const at = (Math.round(y + j * pitch / 20) * width + Math.round(x + i * pitch / 20)) * 4;
      if (data[at] > 65 && data[at] > data[at + 2] * 1.5 && data[at + 1] > data[at + 2] * 1.3) amber++;
    }
    if (amber > 3 && scores[winner] > .55) return kind;
  } else if (scores[winner] > .71) return kind;
}
