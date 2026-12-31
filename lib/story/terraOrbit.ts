import type { Frame, Point } from './terraLayout';

export const homeOrbit = { yaw: 0, pitch: Math.atan(.75), zoom: 1, x: 0, y: 0 };
export type Orbit = typeof homeOrbit;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(value, limit));

// The frame already excludes the navigation and story footer. Reserve the
// reference tray on the right or below, and use the remaining space for
// the lens. Short landscapes put the controls and country beside it.
export function modelLens({ width, height }: Frame, panel: boolean, details = false) {
  if (details && !panel) {
    // Keep a stable lens through changes of illustration and caption.
    if (width >= 560 && height < 500) {
      const side = Math.min(406, width * .48) + 24;
      return { x: -side / 2, y: 0, horizontal: true, radius: Math.min(height - 8, width - side - 10) / 2 };
    }
    const bottom = width < 360 || width >= 680 ? 136 : 199, top = 46;
    return { x: 0, y: (top - bottom) / 2, horizontal: false,
      radius: Math.max(90, Math.min(width - 16, height - top - bottom)) / 2 };
  }
  const side = width < 560 ? 242 : width < 770 ? 290 : 334;
  if (!panel && width >= 441 && height <= Math.min(460, width - side + 134)) {
    const diameter = Math.min(height - 6, width - side - 12);
    return { x: (12 - side) / 2, y: 0, horizontal: true, radius: diameter / 2 };
  }
  const edge = Math.max(10, Math.min(26, width * .0145));
  const tray = panel ? Math.min(360, Math.max(252, width * .28)) + edge + 56 : 0;
  const top = 46;
  const bottom = (width < 560 ? 40 : 54) + (panel ? 0 : edge + 50);
  const diameter = Math.max(80, Math.min(936, width - tray - 16, height - top - bottom));
  return { x: -tray / 2, y: (top - bottom) / 2, horizontal: false, radius: diameter / 2 };
}

export function rotate(view: Orbit, yaw: number, pitch: number): Orbit {
  return { ...view, yaw: (view.yaw + yaw) % (2 * Math.PI),
    pitch: Math.min(Math.PI / 2, Math.max(.03, view.pitch + pitch)) };
}

// Offsets and gesture coordinates are in viewport radii. At 1× the entire
// model fits the lens again, even after zooming into an off-centre detail.
export function magnify(view: Orbit, factor: number, from: Point = homeOrbit, to = from): Orbit {
  const zoom = Math.max(1, Math.min(8, view.zoom * factor));
  if (zoom === 1) return { ...view, zoom, x: 0, y: 0 };
  const offset = (axis: 'x' | 'y') => clamp(to[axis] + (view[axis] - from[axis]) * zoom / view.zoom, zoom - 1);
  return { ...view, zoom, x: offset('x'), y: offset('y') };
}

const faceEffects = ['', 'waterfall', 'ripples', 'flicker', 'glow', 'cloth', 'ribbon', 'glint', 'train', 'gear', 'rigid'];
export interface Stack {
  x: number; y: number; z: number; radius: number; rise: number; phase: number; steam: boolean;
}

// Optional final RIG1 record. Its vectors have already been transformed
// to this mesh's coordinate frame, including the map's ground offset.
export interface RigidPart {
  rate: number;
  amplitude: number;
  point: number[];
  axis: number[];
}

function readPart(data: DataView, offset: number): RigidPart {
  const values = Array.from({ length: 8 }, (_, i) => data.getFloat32(offset + 4 + i * 4, true));
  const [rate, amplitude] = values;
  const point = values.slice(2, 5), axis = values.slice(5);
  const length = Math.hypot(...axis);
  if (!values.every(Number.isFinite) || rate <= 0 || (length === 0
    ? amplitude !== 0 || Math.hypot(...point) === 0 : Math.abs(length - 1) > .00001)) {
    throw new Error('Invalid Terra rigid transform');
  }
  return { rate, amplitude, point, axis };
}

/** Local TSM1: three xyz int16 positions per face (1/512 map unit),
 * RGB + emissive, effect and phase bytes. Optional 12-byte records after
 * the last triangle locate the actual vents in the same coordinate system. */
export function unpackModel(bytes: ArrayBuffer) {
  const data = new DataView(bytes);
  const count = data.getUint32(4, true);
  const end = 8 + count * 24;
  const tail = bytes.byteLength - end;
  if (data.getUint32(0) !== 0x54534d31 || !count || count > 100000 || tail < 0 || tail % 12 || tail > 12 * 64) {
    throw new Error('Invalid Terra model');
  }
  const part = tail >= 36 && data.getUint32(bytes.byteLength - 36) === 0x52494731
    ? readPart(data, bytes.byteLength - 36) : undefined;
  const vertices = new Float32Array(count * 3 * 10);
  const motion = new Uint8Array(count * 3 * 2);
  const effects = new Set<string>();
  const stacks: Stack[] = [];
  for (let i = end; i < bytes.byteLength - (part ? 36 : 0); i += 12) {
    const x = data.getInt16(i, true) / 512, y = data.getInt16(i + 2, true) / 512, z = data.getInt16(i + 4, true) / 512;
    const radius = data.getUint16(i + 6, true) / 512, rise = data.getUint16(i + 8, true) / 512;
    const phase = data.getUint8(i + 10) / 256, kind = data.getUint8(i + 11);
    if (!radius || !rise || kind > 1) throw new Error('Invalid Terra vent');
    stacks.push({ x, y, z, radius, rise, phase, steam: !!kind });
    effects.add(kind ? 'steam' : 'smoke');
  }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let index = 0, attribute = 0;
  for (let i = 8; i < end; i += 24) {
    const v = (k: number) => data.getInt16(i + 2 * k, true) / 512;
    const ax = v(3) - v(0), ay = v(4) - v(1), az = v(5) - v(2);
    const bx = v(6) - v(0), by = v(7) - v(1), bz = v(8) - v(2);
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const length = Math.hypot(nx, ny, nz);
    if (!length) continue;
    const tag = data.getUint8(i + 22), phase = data.getUint8(i + 23);
    // Lit RIG1 faces keep their light type and phase, with bit 4 set.
    if (tag >= 16) {
      const light = tag - 16;
      if (light !== 3 && light !== 4 && light !== 6 && light !== 7) throw new Error('Invalid Terra moving light');
      effects.add('rigid');
      effects.add(faceEffects[light]);
    } else if (tag >= faceEffects.length) throw new Error('Invalid Terra surface');
    else if (tag) effects.add(faceEffects[tag]);
    for (let k = 0; k < 9; k += 3) {
      motion[attribute++] = tag;
      // Cloth packs a two-bit phase and three two-bit corner weights
      // (PP CC BB AA). Keep the GPU attribute at two bytes per vertex.
      motion[attribute++] = tag === 5 ? (phase & 192) | ((phase >> (2 * k / 3)) & 3) : phase;
      for (let dim = 0; dim < 3; dim++) {
        const p = v(k + dim);
        min[dim] = Math.min(min[dim], p);
        max[dim] = Math.max(max[dim], p);
        vertices[index++] = p;
      }
      vertices[index++] = nx / length;
      vertices[index++] = ny / length;
      vertices[index++] = nz / length;
      for (let c = 18; c < 22; c++) vertices[index++] = data.getUint8(i + c) / 255;
    }
  }
  if (effects.has('rigid') !== !!part) throw new Error('Missing Terra rigid transform or geometry');
  if (!index) throw new Error('Empty Terra model');
  // A tall spire above a broad foundation leaves a lot of empty space
  // around the box centre. Move toward the most distant vertex in smaller
  // steps, keeping only improvements. Every candidate encloses the entire
  // mesh. Fit once on load so the scale stays fixed through every rotation.
  let center = min.map((p, i) => (p + max[i]) / 2);
  let [x, y, z] = center;
  let best = Infinity;
  for (let step = .17; step > .003; step *= .71) {
    let farthest = 0, offset = 0;
    for (let i = 0; i < index; i += 10) {
      const d = (vertices[i] - x) ** 2 + (vertices[i + 1] - y) ** 2 + (vertices[i + 2] - z) ** 2;
      if (d > farthest) { farthest = d; offset = i; }
    }
    if (farthest < best) { best = farthest; center = [x, y, z]; }
    x += (vertices[offset] - x) * step;
    y += (vertices[offset + 1] - y) * step;
    z += (vertices[offset + 2] - z) * step;
  }
  const fps = stacks.length || effects.has('waterfall') || effects.has('train') || effects.has('gear') ? 12
    : ['ripples', 'flicker', 'cloth', 'ribbon', 'rigid'].some(effect => effects.has(effect)) ? 8 : effects.size ? 5 : 0;
  return { vertices: vertices.subarray(0, index), center, radius: Math.sqrt(best),
    motion: motion.subarray(0, attribute), stacks, part, effects: [...effects].join(' '), fps };
}
