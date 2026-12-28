import type { TerraFind } from './terraFind';
import type { Point } from './terraLayout';
import { homeOrbit, type Orbit, type unpackModel } from './terraOrbit';

type Markers = Partial<Record<string, Point>>;
type Position = Point & { z: number };
type Surface = Position & { water: boolean; moving: boolean };

// Match the inspection shader in terraRenderer. Work in units of the
// enclosing sphere so a patch retains its physical size when zooming.
const fit = .92, stretch = 1.06;
function inLens({ x, y }: Point) { return x * x + y * y <= 1; }

/** Resolve the artist's home-view picks on the actual TSM1 triangles.
 * Only the currently inspected landmark needs this index. */
export function createLandmarkPick({ vertices, center, radius, motion }: Pick<ReturnType<typeof unpackModel>, 'vertices' | 'center' | 'radius' | 'motion'>,
  finds: readonly TerraFind[]) {
  const moving: number[] = [];
  const local = new Float32Array(vertices.length / 10 * 3);
  for (let i = 0, j = 0; i < vertices.length; i += 10) {
    if (motion[i / 5] >= 8) moving.push(i);
    for (let axis = 0; axis < 3; axis++) local[j++] = (vertices[i + axis] - center[axis]) / radius;
  }
  const screen = new Float32Array(local.length);
  let yaw: number, pitch: number;
  function turn(view: Orbit) {
    const c = Math.cos(view.yaw), s = Math.sin(view.yaw);
    const up = Math.sin(view.pitch), back = Math.cos(view.pitch);
    if (yaw !== view.yaw || pitch !== view.pitch) {
      yaw = view.yaw;
      pitch = view.pitch;
      for (let i = 0; i < local.length; i += 3) {
        const x = local[i], y = local[i + 1], z = local[i + 2], along = c * y - s * x;
        screen[i] = c * x + s * y;
        screen[i + 1] = up * along - back * z;
        screen[i + 2] = back * along + up * z;
      }
    }
    return ({ x, y, z }: Position): Position => {
      const along = c * y - s * x;
      return { x: c * x + s * y, y: up * along - back * z, z: back * along + up * z };
    };
  }

  // Two-sided orthographic ray test. Interpolated depth is linear.
  // Include water as an occluder and only pick it for water details.
  function front(x: number, y: number): Surface | undefined {
    let z = -Infinity, face = -1;
    for (let i = 0; i < screen.length; i += 9) {
      const ax = screen[i], bx = screen[i + 3], cx = screen[i + 6];
      if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx)) continue;
      const ay = screen[i + 1], by = screen[i + 4], cy = screen[i + 7];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) continue;
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
      if (u < 0 || u > 1) continue;
      const v = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / area;
      if (v < 0 || u + v > 1) continue;
      const depth = (1 - u - v) * screen[i + 2] + u * screen[i + 5] + v * screen[i + 8];
      if (depth >= z) { z = depth; face = i / 9; }
    }
    return face < 0 ? undefined : { x, y, z, water: motion[face * 6] === 2, moving: motion[face * 6] >= 8 };
  }

  turn(homeOrbit);
  function anchor({ x, y }: Point): Surface | undefined {
    const u = (2 * x - 1) / fit, v = (2 * y - 1) / (stretch * fit);
    let p = front(u, v);
    // A thin mast or rail may fall between authored pixels. Search only
    // within 2% of the canvas and leave genuinely missing targets hidden.
    for (let r = .01; !p && r <= .04; r += .01) {
      for (let i = 0; !p && i < 12; i++) {
        const angle = i * Math.PI / 6;
        p = front(u + r * Math.cos(angle), v + r * Math.sin(angle));
      }
    }
    if (!p) return;
    const up = Math.sin(homeOrbit.pitch), back = Math.cos(homeOrbit.pitch);
    return { x: p.x, y: up * p.y + back * p.z, z: up * p.z - back * p.y, water: p.water, moving: p.moving };
  }
  const anchors = finds.map(anchor);
  let last: Orbit | undefined, markers: Markers;
  let positions: (Position | undefined)[];
  function project(view: Orbit, pose?: Float32Array) {
    if (last === view && !pose) return markers;
    last = view;
    markers = {};
    const rotate = turn(view);
    // Reproject just the rigid faces on an idle animation frame. A passing
    // carriage can occlude a pin when the user tilts the camera down.
    if (pose && moving.length) {
      const c = Math.cos(view.yaw), s = Math.sin(view.yaw);
      const up = Math.sin(view.pitch), back = Math.cos(view.pitch);
      for (const i of moving) {
        const u = vertices[i], v = vertices[i + 1], h = vertices[i + 2];
        const x = (pose[0] * u + pose[4] * v + pose[8] * h + pose[12] - center[0]) / radius;
        const y = (pose[1] * u + pose[5] * v + pose[9] * h + pose[13] - center[1]) / radius;
        const z = (pose[2] * u + pose[6] * v + pose[10] * h + pose[14] - center[2]) / radius;
        const j = i * 3 / 10, along = c * y - s * x;
        screen[j] = c * x + s * y;
        screen[j + 1] = up * along - back * z;
        screen[j + 2] = back * along + up * z;
      }
    }
    positions = anchors.map((a, i) => {
      if (!a) return;
      // Follow the actual material picked in the rest pose. An anchor
      // on a moving carriage travels with it through orbit and zoom.
      let point3d = a;
      if (pose && a.moving) {
        const u = a.x * radius + center[0], v = a.y * radius + center[1], h = a.z * radius + center[2];
        point3d = { ...a,
          x: (pose[0] * u + pose[4] * v + pose[8] * h + pose[12] - center[0]) / radius,
          y: (pose[1] * u + pose[5] * v + pose[9] * h + pose[13] - center[1]) / radius,
          z: (pose[2] * u + pose[6] * v + pose[10] * h + pose[14] - center[2]) / radius,
        };
      }
      const p = rotate(point3d);
      const point = { x: view.x + fit * view.zoom * p.x, y: view.y + fit * stretch * view.zoom * p.y };
      if (inLens(point)) {
        const surface = front(p.x, p.y);
        if (!surface || surface.water !== a.water || Math.abs(surface.z - p.z) > .025) return;
        markers[i] = point;
      }
      // A close-up can show the edge of a detail with its pin offscreen.
      return p;
    });
    return markers;
  }

  function hit(view: Orbit, point: Point, tolerance: number, _select?: boolean) {
    if (!inLens(point)) return;
    const pins = project(view);
    let nearest: string | undefined;
    for (const key of Object.keys(pins)) {
      const pin = pins[key]!;
      const distance = Math.hypot(point.x - pin.x, point.y - pin.y);
      if (distance <= tolerance) { nearest = key; tolerance = distance; }
    }
    if (nearest !== undefined) return nearest;
    const p = front((point.x - view.x) / (view.zoom * fit), (point.y - view.y) / (view.zoom * fit * stretch));
    if (!p) return;
    // Away from a pin require a real, visible surface in the same small
    // 3D neighbourhood. Screen-space proximity alone would reach through walls.
    let best = .17 ** 2;
    for (let i = 0; i < positions.length; i++) {
      const a = positions[i];
      if (!a || anchors[i]?.water !== p.water) continue;
      const d = (a.x - p.x) ** 2 + (a.y - p.y) ** 2 + (a.z - p.z) ** 2;
      if (d < best) { nearest = String(i); best = d; }
    }
    return nearest;
  }
  return { project, hit };
}
