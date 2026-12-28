import type { Point } from './terraLayout';
import type { Orbit, unpackModel } from './terraOrbit';

export type NavisPart = 'eye' | 'ship' | 'lantern' | 'glass';
type Face = NavisPart | 'stern';
type Markers = Partial<Record<NavisPart, Point>>;
type Position = [number, number, number];

// story-terra.json and story_coast.cjs (models3d-v16). The lighthouse
// placement cancels the ship's yaw. Its lantern sits beside the steps.
const scale = 1.04, c = Math.cos(-.32), s = Math.sin(-.32);
const ship = (x: number, y: number, z: number): Position =>
  [scale * (x * c - y * s), scale * (x * s + y * c), scale * z];
const [tx, ty] = ship(-12.18, -22.36, 0);
const tower = (x: number, y: number, z: number): Position =>
  [tx + x * scale * .82, ty + y * scale * .82, z * scale * .82];
const lantern = tower(-2.31, 4.9, 2.8);
const anchors: [NavisPart, Position][] = [
  ['eye', tower(0, 0, 13)], ['lantern', lantern], ['ship', ship(2, 0, 6.5)],
];
// Try points either side of the centre if a thin stay crosses a dome.
const domes = {
  glass: [0, .85, -.85].map(y => ship(-15.1, y, 8)),
  stern: [0, .95, -.95].map(y => ship(14.85, y, 7.5)),
};

// TSM1 carries materials and motion, but no object IDs. Combine the
// artist's materials with the bounds of each dome to exclude nearby
// planking and the rigging passing immediately above the glass.
const glazing = new Set([0x2e5863, 0x596a72, 0xedac42, 0xf7e3a2]); // teal, lead, gold, ivory
const cage = new Set([0x201e24, 0xaa5724, 0xf6aa46]); // soot, lip, brass
function classify(x: number, y: number, z: number, color: number, effect: number): Face {
  const u = (x * c + y * s) / scale, v = (y * c - x * s) / scale, h = z / scale;
  if (v < -11) return effect === 3 || cage.has(color) ? 'lantern' : 'eye';
  if (!glazing.has(color)) return 'ship';
  if (h >= 7 && h < 8.75 && ((u + 15.1) / 2.3) ** 2 + (v / 2.15) ** 2 <= 1) return 'glass';
  if (h >= 6.64 && h < 8.45 && ((u - 14.85) / 2.4) ** 2 + (v / 2.78) ** 2 <= 1) return 'stern';
  return 'ship';
}

export function createNavis({ vertices, center, radius, motion }: ReturnType<typeof unpackModel>) {
  const parts: (Face | undefined)[] = [];
  for (let i = 0; i < vertices.length; i += 30) {
    const mean = (d: number) => (vertices[i + d] + vertices[i + d + 10] + vertices[i + d + 20]) / 3;
    // Animated ripples and unanimated flecks of foam are not targets.
    const effect = motion[i / 5];
    if (effect === 2 || (vertices[i + 9] && mean(2) < .3)) {
      parts.push(undefined);
      continue;
    }
    const rgb = (d: number) => Math.round(vertices[i + d] * 255);
    const color = (rgb(6) << 16) | (rgb(7) << 8) | rgb(8);
    parts.push(classify(mean(0), mean(1), mean(2), color, effect));
  }

  // Reuse the projected triangles for pointer movement and marker checks.
  // Orthographic depth is linear. Like WebGL, keep the frontmost face,
  // including occlusion by water and by other parts of the same miniature.
  const screen = new Float32Array(parts.length * 9);
  function surface({ x, y }: Point) {
    let front = -Infinity, part: Face | undefined;
    for (let i = 0; i < screen.length; i += 9) {
      const ax = screen[i], bx = screen[i + 3], cx = screen[i + 6];
      if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx)) continue;
      const ay = screen[i + 1], by = screen[i + 4], cy = screen[i + 7];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) continue;
      const b = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
      const d = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / area;
      if (b < 0 || d < 0 || b + d > 1) continue;
      const depth = (1 - b - d) * screen[i + 2] + b * screen[i + 5] + d * screen[i + 8];
      if (depth >= front) { front = depth; part = parts[i / 9]; }
    }
    return part;
  }

  let last: Orbit | undefined, markers: Markers;
  let preferred: keyof typeof domes = 'glass';
  let visibleDome: keyof typeof domes | undefined;
  function project(view: Orbit) {
    if (last === view) return markers;
    last = view;
    markers = {};
    // Mirror terraRenderer.ts project(), with Y positive down in the lens.
    const cos = Math.cos(view.yaw), sin = Math.sin(view.yaw);
    const up = Math.sin(view.pitch), back = Math.cos(view.pitch);
    const factor = .92 * view.zoom / radius;
    function place(x: number, y: number, z: number, target: Float32Array, i: number) {
      x -= center[0]; y -= center[1]; z -= center[2];
      const along = y * cos - x * sin;
      target[i] = view.x + factor * (x * cos + y * sin);
      target[i + 1] = view.y + factor * 1.06 * (along * up - z * back);
      target[i + 2] = along * back + z * up;
    }
    for (let i = 0; i < vertices.length; i += 10) {
      place(vertices[i], vertices[i + 1], vertices[i + 2], screen, i / 10 * 3);
    }
    const point = new Float32Array(3);
    function visible(part: Face, position: Position) {
      place(...position, point, 0);
      const [x, y] = point;
      return x * x + y * y <= 1 && surface({ x, y }) === part ? { x, y } : undefined;
    }
    for (const [part, position] of anchors) {
      const pin = visible(part, position);
      if (pin) markers[part] = pin;
    }
    // Both domes share a story. Keep the pin on the selected one whenever
    // possible, even when the camera moves back to a view showing both.
    visibleDome = undefined;
    for (const dome of [preferred, preferred === 'glass' ? 'stern' : 'glass'] as const) {
      for (const position of domes[dome]) {
        const pin = visible(dome, position);
        if (!pin) continue;
        visibleDome = dome;
        markers.glass = pin;
        break;
      }
      if (visibleDome) break;
    }
    return markers;
  }
  function hit(view: Orbit, point: Point, tolerance: number, select = false): NavisPart | undefined {
    if (point.x ** 2 + point.y ** 2 > 1) return;
    const visible = project(view);
    let closest: NavisPart | undefined;
    for (const key of Object.keys(visible) as NavisPart[]) {
      const p = visible[key]!;
      const distance = Math.hypot(p.x - point.x, p.y - point.y);
      if (distance <= tolerance) { closest = key; tolerance = distance; }
    }
    const face = closest === 'glass' ? visibleDome : closest ?? surface(point);
    if (face !== 'glass' && face !== 'stern') return face;
    if (select && preferred !== face) {
      preferred = face;
      last = undefined;
    }
    return 'glass';
  }
  return { project, hit };
}
