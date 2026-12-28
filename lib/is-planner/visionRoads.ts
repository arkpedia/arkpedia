import type { Frame } from './mapCapture';
import type { Road } from './floorDraft';

type Point = { x: number; y: number };

// Keep endpoints clear of the screen edges and persistent map controls.
export function clearTile({ width, height }: Frame, { x, y }: Point, pitch: number) {
  const margin = .26 * pitch + 1;
  return x > margin && x < width - margin && y > margin && y + margin < .86 * height &&
    y > height * .10 && !(x > width * .76 && y < height * .30) &&
    !(x < width * .20 && y > height * .56);
}

// Inspect the middle of the corridor, clear of the icon captions, using
// perpendicular scans. Roads are thin neutral ribbons over tinted terrain.
// The ribbon can be darker OR lighter than its surroundings.
export function readCorridor({ width, data }: Frame, a: Point, b: Point): boolean | undefined {
  const dx = b.x - a.x, dy = b.y - a.y;
  let ribbons = 0, clear = 0, variation = 0;
  let last = 0;
  for (let t = 38; t <= 62; t += 2) {
    const x = a.x + dx * t / 100, y = a.y + dy * t / 100;
    let first = 0, end = 0, count = 0, tint = 255;
    let left = 0, right = 0, neutral = 0;
    let rMin = 255, gMin = 255, bMin = 255, rMax = 0, gMax = 0, bMax = 0;
    for (let u = -12; u <= 12; u++) {
      const i = 4 * (Math.round(x - dy * u / 75) + width * Math.round(y + dx * u / 75));
      const r = data[i], g = data[i + 1], blue = data[i + 2];
      const high = Math.max(r, g, blue), low = Math.min(r, g, blue);
      if (high > 210) return;
      if (u === -12) left = i;
      if (u === 12) right = i;
      rMin = Math.min(rMin, r); gMin = Math.min(gMin, g); bMin = Math.min(bMin, blue);
      rMax = Math.max(rMax, r); gMax = Math.max(gMax, g); bMax = Math.max(bMax, blue);
      tint = Math.min(tint, high - low);
      if (high - low <= 9 && low >= 25) {
        if (!count) first = u;
        end = u;
        neutral += (r + g + blue) / 3;
        count++;
      }
    }
    const range = Math.max(rMax - rMin, gMax - gMin, bMax - bMin);
    const centre = (first + end) / 2;
    // The line must stand out from both banks, not just one edge of
    // an overlay. Use RGB contrast to include roads on bright terrain.
    const contrast = (i: number) => Math.max(Math.abs(data[i] - neutral / count),
      Math.abs(data[i + 1] - neutral / count), Math.abs(data[i + 2] - neutral / count));
    if (count >= 2 && contrast(left) >= 12 && contrast(right) >= 12 && first >= -9 && end <= 9 && end - first <= 10 &&
        Math.abs(centre) <= 6 && (!ribbons || Math.abs(centre - last) <= 4) && range >= 17) {
      ribbons++;
      last = centre;
    }
    // A gap needs uninterrupted coloured terrain with texture, not just
    // dark pixels, an opaque fill, or the absence of a highlighted road.
    if (tint >= 6 && range <= Math.max(13, tint * .55) && Math.max(rMax, gMax, bMax) >= 17) clear++;
    if (range >= 3) variation++;
  }
  if (ribbons >= 11) return true;
  if (!ribbons && clear === 13 && variation >= 10) return false;
}

// A short survey per view. Stop even if glare or an overlay makes a
// connection unreadable. Changing viewpoint can reveal new connections.
export interface RoadSurvey {
  settled: readonly Road[];
  view?: { current: number; x: number; y: number; pitch: number; frames: number };
}

export function surveyView(survey: RoadSurvey, current: number, grid: { x: number; y: number; pitch: number }) {
  const view = survey.view;
  if (!view || view.current !== current || Math.abs(grid.pitch / view.pitch - 1) > .05 ||
      Math.hypot(grid.x - view.x, grid.y - view.y) > view.pitch * .2) {
    survey.view = { current, ...grid, frames: 1 };
    return true;
  }
  if (view.frames >= 10) return false;
  view.frames++;
  return true;
}

// Never use the template's list of edges here. Only pairs of independently
// seen tiles on the same row or column may contribute evidence.
export function readRoads(frame: Frame, points: Map<number, Point>, columns: number, settled?: readonly Road[]): Road[] {
  const roads: Road[] = [];
  for (const [a, start] of points) {
    for (const b of [a + 1, a + columns]) {
      if (b === a + 1 && b % columns === 0) continue;
      const end = points.get(b);
      if (!end || settled?.some(road => road.a === a && road.b === b)) continue;
      const connected = readCorridor(frame, start, end);
      if (connected !== undefined) roads.push({ a, b, connected });
    }
  }
  // For a gap, verify that nearby roads actually resolve at this zoom and
  // brightness. Faded maps and full-frame overlays cannot close every road.
  return roads.filter(({ a, b, connected }) => connected || roads.some(other => other.connected &&
    (other.a === a || other.a === b || other.b === a || other.b === b)));
}
