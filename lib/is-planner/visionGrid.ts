import type { Frame } from './mapCapture';

export function findMarker({ width, height, data }: Frame) {
  // The bright player sprite sits 0.235 tiles to the left of the crosshair.
  // Find its white strokes across zoom levels, then measure the ends of the
  // four diagonal arms for a sharper pitch than the sprite alone provides.
  const white = new Uint8Array(width * height);
  for (let i = 0; i < white.length; i++) {
    white[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  const stroke = (i: number) => Math.max(white[i - 1], white[i], white[i + 1]) >
    50 + (white[i - 4] + white[i + 4]) / 2;
  const directions = [width + 1, width - 1, -width + 1, -width - 1];
  let best: { x: number; y: number; pitch: number; score: number } | undefined;
  let candidates = 0;
  const gap = Math.round(height * .015) * width;
  for (let y = Math.round(height * .055); y < height * .945; y++) {
    for (let left = Math.round(height * .02); left < width - height * .07; left++) {
      const pixel = y * width + left;
      if (white[pixel] < 215 || white[pixel + gap] < 200) continue;
      // A bright emulator title bar can cover several rows of this scan.
      // Ignore a solid white field before counting possible sprites.
      if (white[pixel + Math.round(.03 * height)] > 200 && white[pixel + Math.round(.06 * height)] > 200) continue;
      if (++candidates > 5000) return;
      // Keep all stroke and contrast probes inside the frame, including
      // the four-pixel side samples on either side of the diagonal.
      const limit = Math.min(height * .44, (width - left - 6) / .58,
        (left - 6) / .12, (height - y - 1) / .34, y / .34);
      for (let pitch = Math.round(height * .116); pitch <= limit; pitch += 2) {
        const offset = Math.round(.235 * pitch), centre = pixel + offset;
        if (white[centre] > 135) continue;
        if (!stroke(centre + (width + 1) * Math.round(.26 * pitch)) &&
            !stroke(centre + (width + 1) * Math.round(.31 * pitch))) continue;
        let score = 0;
        for (const direction of directions) {
          let arm = 0;
          for (let j = 21; j <= 34; j += 2) {
            if (stroke(centre + direction * Math.round(pitch * j / 100))) arm++;
          }
          if (arm < 2) { score = 0; break; }
          score += arm;
        }
        if (score < 18) continue;
        // Separate crosshairs (e.g. two games in one window) are ambiguous.
        if (best && best.score >= 24 && score >= 24 && Math.hypot(best.x - left - offset, best.y - y) > .15 * pitch) return;
        if (!best || score > best.score) best = { x: left + offset, y, pitch, score };
      }
    }
  }
  if (!best) return;
  const { x, y, pitch } = best;
  const ends: number[] = [];
  for (const direction of directions) {
    const limit = Math.min(pitch * .42, x - 5, width - x - 6, y, height - y - 1);
    for (let d = Math.floor(limit); d > .29 * pitch; d--) {
      const i = y * width + x + d * direction;
      if (stroke(i) && stroke(i - direction)) { ends.push(d); break; }
    }
  }
  ends.sort((a, b) => a - b);
  const middle = ends.slice(Math.floor((ends.length - 1) / 2), Math.floor(ends.length / 2) + 1);
  const step = ends.length < 3 ? pitch : middle.reduce((a, b) => a + b, 0) / middle.length / .36;
  return { x, y, pitch: step };
}

// Roads leading from the current tile are lit. Sample several perpendicular
// strips clear of the player and the tile art. Mixed or clipped strips are
// inconclusive. A missing highlight alone is never proof of a closed road.
export function litRoads({ width, height, data }: Frame, marker: { x: number; y: number; pitch: number }, columns = 5) {
  const { x, y, pitch } = marker;
  const lit: number[] = [], dark: number[] = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let high = 0, low = 0;
    for (const distance of [.40, .45, .50, .55]) {
      const cx = x + dx * pitch * distance, cy = y - dy * pitch * distance;
      const margin = pitch * .13 + 1;
      if (cx < margin || cy < margin || cx >= width - margin || cy >= height - margin) continue;
      const values = [];
      for (let i = -6; i <= 6; i++) {
        const u = Math.round(cx + i * dy * pitch / 50), v = Math.round(cy + i * dx * pitch / 50);
        const at = (u + width * v) * 4;
        values.push(Math.min(data[at], data[at + 1], data[at + 2]));
      }
      values.sort((a, b) => a - b);
      const contrast = values[12] - values[6];
      if (contrast > 20) high++;
      if (contrast < 10) low++;
    }
    if (high >= 3) lit.push(dx + columns * dy);
    if (low >= 3) dark.push(dx + columns * dy);
  }
  return { lit, dark };
}
