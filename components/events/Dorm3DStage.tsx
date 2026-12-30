import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useEventMotion } from './useEventMotion';
import { useContentUrl } from '@/lib/content/context';
import { fetchAsset, loadAssetImage } from '@/lib/assets/assetRetry';
import type { FurniturePiece } from '@/lib/events/tableRewards';
import type { DormOperatorChibi } from '@/lib/events/dormTypes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';
import {
  chibiActivities,
  chibiIdleAnimation,
  chooseChibiTap,
  type ChibiActivity,
  type ChibiAnimation,
} from '@/lib/operators/chibiRoutine';

const ChibiCanvas = dynamic(() => import('@/components/operators/ChibiCanvas'), { ssr: false });

async function decodeGzipBase64(b64: string): Promise<ArrayBuffer> {
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Response(stream).arrayBuffer();
}

/** The room shell is reflected in Z to face the browser camera. Its back wall
 * then reads right-to-left. Reverse just that rectangle inside the wallpaper
 * atlas, leaving the ceiling and side walls on their own texture coordinates. */
export function orientDormWallpaper(positions: Float32Array, normals: Float32Array, uv: Float32Array<ArrayBuffer>) {
  const back: number[] = [];
  for (let i = 0; i < normals.length / 3; i++) {
    if (Math.abs(normals[i * 3 + 2]) > 0.99) back.push(i);
  }
  if (!back.length) return uv;
  back.sort((a, b) => positions[a * 3] - positions[b * 3]);
  const left = uv[back[0] * 2];
  const right = uv[back[back.length - 1] * 2];
  if (left <= right) return uv;
  const result = uv.slice();
  for (const i of back) result[i * 2] = left + right - uv[i * 2];
  return result;
}

export interface DormBufferSlice {
  byteOffset: number;
  count: number;
}

export interface DormDrawDesc {
  name: string;
  texture: string | null;
  alphaMode: 'OPAQUE' | 'CUTOUT' | 'SHADOW';
  positions: DormBufferSlice;
  uvs: DormBufferSlice;
  normals: DormBufferSlice;
  indices: DormBufferSlice;
}

export interface DormAttachPoint {
  name: string;
  x: number;
  y: number;
  z: number;
}

export interface DormPrefabDesc {
  draws: DormDrawDesc[];
  attachPoints?: DormAttachPoint[];
}

export interface DormPlacementDesc {
  furnitureId: string;
  name: string;
  location: string;
  type: string;
  subType: string;
  action: 'sit' | 'sleep' | 'inspect';
  width: number;
  depth: number;
  height: number;
  x: number;
  y: number;
  z: number;
  dir?: number;
}

export interface DormSceneData {
  version: number;
  themeId: string;
  title: string;
  room: { width: number; height: number; depth: number };
  textures: string[];
  roomDraws: DormDrawDesc[];
  prefabs: Record<string, DormPrefabDesc>;
  placements: DormPlacementDesc[];
  binGzipBase64?: string;
  binBytes?: number;
}

interface Dorm3DStageProps {
  baseUrl: string;
  pieces: FurniturePiece[];
  scene: DormSceneData;
  title: string;
  chibis: DormOperatorChibi[];
  onUnavailable?: () => void;
}

interface Chibi3DActor {
  name: string;
  wx: number;
  wy: number;
  wz: number;
  waypoints: [number, number][];
  finalSeat: { wx: number; wy: number; wz: number } | null;
  flipped: boolean;
  moving: boolean;
  activity: ChibiActivity;
  clip: string;
  animationSequence: number;
  reaction: 'heart' | 'sparkle' | null;
  seatKey: string | null;
  pendingAction: 'sit' | 'sleep' | 'inspect' | null;
  pendingSeatKey: string | null;
}

export interface DormWalkGrid {
  cols: number;
  rows: number;
  blocked: Uint8Array;
  openCells: [number, number][];
}

interface InteractiveSpot {
  key: string;
  placementIndex: number;
  name: string;
  action: 'sit' | 'sleep' | 'inspect';
  /** World-space position in z' = -z right-handed coordinates */
  wx: number;
  wy: number;
  wz: number;
  /** World-space AABB for click/hover hit testing */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  hasAttachPoint: boolean;
}

const MAX_CHIBIS = 5;
const CAM_X = 17.0;
const CAM_Y = 5.1;
const TARGET_Y = 4.6;
const TARGET_Z = 4.5;
const FOV_DEG = 24;
const WALK_SPEED = 1.65; // calm, natural Arknights dorm walking pace
const CHIBI_QUAD_SIZE = 5.4; // 5.4 / 1.4 ~= 3.85 visible body units (~85-88% of 4.55 door height)
const CHIBI_FOOT_OFFSET = 0.55; // compensates for ChibiCanvas ~14% bottom framing margin
const NOOP = () => {};

// --- Minimal 4x4 column-major matrix math ---
function mat4Identity(): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
  return m;
}

function mat4Perspective(fovDeg: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(0.01, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(
  ex: number, ey: number, ez: number,
  tx: number, ty: number, tz: number,
  ux: number, uy: number, uz: number,
): Float32Array {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz;
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;

  let xx = uy * zz - uz * zy;
  let xy = uz * zx - ux * zz;
  let xz = ux * zy - uy * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xy * ey + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
  return out;
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4Placement(x: number, y: number, zPrime: number, dir = 0): Float32Array {
  const m = mat4Identity();
  const angle = ((dir || 0) % 4) * (Math.PI / 2);
  if (angle !== 0) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    m[0] = c; m[2] = -s;
    m[8] = s; m[10] = c;
  }
  m[12] = x;
  m[13] = y;
  m[14] = zPrime;
  return m;
}

function mat4Billboard(x: number, y: number, z: number, scaleX: number, scaleY: number): Float32Array {
  const m = mat4Identity();
  m[0] = scaleX;
  m[5] = scaleY;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

function projectPoint(
  vp: Float32Array,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
): { sx: number; sy: number; w: number } | null {
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (cw <= 0.001) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    sx: (ndcX * 0.5 + 0.5) * width,
    sy: (0.5 - ndcY * 0.5) * height,
    w: cw,
  };
}

function isPowerOfTwo(v: number): boolean {
  return v > 0 && (v & (v - 1)) === 0;
}

const VERT_SRC = `
attribute vec3 aPosition;
attribute vec2 aUv;
attribute vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uFlipX;
varying vec2 vUv;
varying vec3 vNormal;
void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  gl_Position = uViewProj * worldPos;
  vUv = vec2(uFlipX > 0.5 ? 1.0 - aUv.x : aUv.x, aUv.y);
  vNormal = mat3(uModel) * aNormal;
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;
varying vec3 vNormal;
uniform sampler2D uTexture;
uniform int uHasTexture;
uniform vec4 uSolidColor;
uniform int uAlphaMode;
void main() {
  vec4 base = uHasTexture == 1 ? texture2D(uTexture, vUv) : uSolidColor;
  if (uAlphaMode == 4) {
    float lum = max(base.r, max(base.g, base.b));
    float glow = lum * base.a * 0.28;
    if (glow < 0.008) discard;
    gl_FragColor = vec4(vec3(1.0, 0.96, 0.86) * glow, glow);
    return;
  }
  if (uAlphaMode == 3) {
    if (base.a < 0.05) discard;
    gl_FragColor = base;
    return;
  }
  if (uAlphaMode == 2) {
    float a = uHasTexture == 1 ? base.a * 0.48 : 0.22;
    if (a < 0.01) discard;
    gl_FragColor = vec4(0.05, 0.06, 0.09, a);
    return;
  }
  if (uAlphaMode == 1 && base.a < 0.35) discard;
  vec3 n = normalize(vNormal);
  float shade = 0.9 + 0.1 * max(dot(n, normalize(vec3(0.2, 0.85, 0.5))), 0.0);
  gl_FragColor = vec4(base.rgb * shade, base.a);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL shader creation failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL program creation failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

function ReactionIcon({ kind }: { kind: 'heart' | 'sparkle' }) {
  if (kind === 'heart') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6L12 2z" />
    </svg>
  );
}

function buildInteractiveSpots(scene: DormSceneData, pieces: FurniturePiece[]): InteractiveSpot[] {
  // Geometry comes from the CN client. Prefer the event checklist's labels.
  const names = new Map(pieces.map(piece => [piece.id, piece.name]));
  const spots: InteractiveSpot[] = [];
  scene.placements.forEach((p, idx) => {
    if (p.location === 'CEILING' || p.location === 'CARPET') return;
    const prefab = scene.prefabs[p.furnitureId];
    const aps = prefab?.attachPoints ?? [];
    const zPrime = -p.z;
    const minX = p.x;
    const maxX = p.x + Math.max(1.5, p.width);
    const minY = p.y;
    const maxY = p.y + Math.max(1.5, p.height);
    const minZ = zPrime;
    const maxZ = zPrime + Math.max(1.2, p.depth);

    if (aps.length > 0) {
      aps.forEach((ap, apIdx) => {
        spots.push({
          key: `${p.furnitureId}-${idx}-ap${apIdx}`,
          placementIndex: idx,
          name: names.get(p.furnitureId) ?? p.name,
          action: p.action === 'sleep' ? 'sleep' : 'sit',
          wx: p.x + ap.x,
          wy: p.y + ap.y,
          wz: -(p.z + ap.z),
          minX, maxX, minY, maxY, minZ, maxZ,
          hasAttachPoint: true,
        });
      });
    } else if (p.location === 'FLOOR') {
      const standZ = Math.min(7.5, Math.max(2.2, maxZ + 0.9));
      spots.push({
        key: `${p.furnitureId}-${idx}`,
        placementIndex: idx,
        name: names.get(p.furnitureId) ?? p.name,
        action: p.action,
        wx: Math.min(31.5, Math.max(2.5, (minX + maxX) / 2)),
        wy: 0,
        wz: standZ,
        minX, maxX, minY, maxY, minZ, maxZ,
        hasAttachPoint: false,
      });
    }
  });
  return spots;
}

/** Build the 34x10 Arknights Dormitory floor walkability grid from FLOOR placements (CARPET/WALL/CEILING stay walkable). */
export function buildWalkGrid(scene: Pick<DormSceneData, 'room' | 'placements'>): DormWalkGrid {
  const cols = Math.max(1, Math.round(scene.room?.width || 34));
  const rows = Math.max(1, Math.round(scene.room?.depth || 10));
  const blocked = new Uint8Array(cols * rows);

  // Back wall rows (gz <= 1), front edge rows (gz >= rows - 2, i.e. 8..9), and side columns (gx = 0, cols - 1)
  // are margin-blocked so chibis stay cleanly inside the visible floor corridor (gz in 2..7).
  for (let gx = 0; gx < cols; gx++) {
    for (let gz = 0; gz <= Math.min(1, rows - 1); gz++) blocked[gz * cols + gx] = 1;
    for (let gz = Math.max(0, rows - 2); gz < rows; gz++) blocked[gz * cols + gx] = 1;
  }
  for (let gz = 0; gz < rows; gz++) {
    blocked[gz * cols] = 1;
    blocked[gz * cols + (cols - 1)] = 1;
  }

  for (const p of scene.placements) {
    if (p.location !== 'FLOOR') continue;
    const x0 = Math.max(0, Math.floor(p.x));
    const x1 = Math.min(cols - 1, Math.ceil(p.x + p.width) - 1);
    const z0 = Math.max(0, Math.floor(-p.z));
    const z1 = Math.min(rows - 1, Math.ceil(-p.z + p.depth) - 1);
    for (let gz = z0; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        blocked[gz * cols + gx] = 1;
      }
    }
  }

  const openCells: [number, number][] = [];
  for (let gz = 0; gz < rows; gz++) {
    for (let gx = 0; gx < cols; gx++) {
      if (!blocked[gz * cols + gx]) openCells.push([gx, gz]);
    }
  }
  return { cols, rows, blocked, openCells };
}

function isCellWalkable(grid: DormWalkGrid, gx: number, gz: number): boolean {
  return gx >= 0 && gx < grid.cols && gz >= 0 && gz < grid.rows && grid.blocked[gz * grid.cols + gx] === 0;
}

function nearestOpenCell(grid: DormWalkGrid, wx: number, wz: number): [number, number] {
  const cgx = Math.max(0, Math.min(grid.cols - 1, Math.floor(wx)));
  const cgz = Math.max(0, Math.min(grid.rows - 1, Math.floor(wz)));
  if (isCellWalkable(grid, cgx, cgz)) return [cgx, cgz];
  let best: [number, number] = grid.openCells[0] ?? [Math.floor(grid.cols / 2), Math.floor(grid.rows / 2)];
  let bestDist = Infinity;
  for (const [gx, gz] of grid.openCells) {
    const d = Math.hypot(gx + 0.5 - wx, gz + 0.5 - wz);
    if (d < bestDist) {
      bestDist = d;
      best = [gx, gz];
    }
  }
  return best;
}

function nearestPerimeterStandPoint(
  grid: DormWalkGrid,
  spot: Pick<InteractiveSpot, 'minX' | 'maxX' | 'minZ' | 'maxZ'>,
  fromWx: number,
  fromWz: number,
): [number, number] {
  const x0 = Math.floor(spot.minX);
  const x1 = Math.ceil(spot.maxX) - 1;
  const z0 = Math.floor(spot.minZ);
  const z1 = Math.ceil(spot.maxZ) - 1;
  const candidates: [number, number][] = [];
  const seen = new Set<number>();

  for (let gz = z0 - 1; gz <= z1 + 1; gz++) {
    for (let gx = x0 - 1; gx <= x1 + 1; gx++) {
      if (gx >= x0 && gx <= x1 && gz >= z0 && gz <= z1) continue;
      if (!isCellWalkable(grid, gx, gz)) continue;
      const key = gz * grid.cols + gx;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push([gx, gz]);
      }
    }
  }

  if (candidates.length === 0) {
    const [gx, gz] = nearestOpenCell(grid, (spot.minX + spot.maxX) / 2, spot.maxZ + 0.5);
    return [gx + 0.5, gz + 0.5];
  }

  // Prefer open cells in front of the furniture, then closest to the chibi.
  candidates.sort((a, b) => {
    const aFront = a[1] > z1 ? 0 : 1.5;
    const bFront = b[1] > z1 ? 0 : 1.5;
    const da = aFront + Math.hypot(a[0] + 0.5 - fromWx, a[1] + 0.5 - fromWz);
    const db = bFront + Math.hypot(b[0] + 0.5 - fromWx, b[1] + 0.5 - fromWz);
    return da - db;
  });
  return [candidates[0][0] + 0.5, candidates[0][1] + 0.5];
}

const BFS_DIRS: readonly [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** 8-way BFS pathfinding on the 34x10 walkability grid without diagonal corner-cutting through blocked tiles. */
export function findWalkPath(
  grid: DormWalkGrid,
  startWx: number,
  startWz: number,
  goalWx: number,
  goalWz: number,
): [number, number][] {
  const [sx, sz] = nearestOpenCell(grid, startWx, startWz);
  const [gx, gz] = nearestOpenCell(grid, goalWx, goalWz);
  if (sx === gx && sz === gz) return [[gx + 0.5, gz + 0.5]];

  const total = grid.cols * grid.rows;
  const startIdx = sz * grid.cols + sx;
  const goalIdx = gz * grid.cols + gx;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;

  let found = false;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === goalIdx) { found = true; break; }
    const cx = cur % grid.cols;
    const cz = (cur - cx) / grid.cols;
    for (const [dx, dz] of BFS_DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!isCellWalkable(grid, nx, nz)) continue;
      if (dx !== 0 && dz !== 0 && (!isCellWalkable(grid, cx + dx, cz) || !isCellWalkable(grid, cx, cz + dz))) {
        continue;
      }
      const nIdx = nz * grid.cols + nx;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!found) return [[gx + 0.5, gz + 0.5]];

  const raw: [number, number][] = [];
  for (let cur = goalIdx; cur !== -1 && cur !== startIdx; cur = parent[cur]) {
    const cx = cur % grid.cols;
    const cz = (cur - cx) / grid.cols;
    raw.push([cx, cz]);
  }
  raw.reverse();

  const simplified: [number, number][] = [];
  let prevX = sx, prevZ = sz;
  for (let i = 0; i < raw.length; i++) {
    const [cx, cz] = raw[i];
    const next = raw[i + 1];
    if (next) {
      const d1x = cx - prevX, d1z = cz - prevZ;
      const d2x = next[0] - cx, d2z = next[1] - cz;
      if (d1x === d2x && d1z === d2z) {
        prevX = cx; prevZ = cz;
        continue;
      }
    }
    simplified.push([cx + 0.5, cz + 0.5]);
    prevX = cx; prevZ = cz;
  }
  return simplified.length > 0 ? simplified : [[gx + 0.5, gz + 0.5]];
}

function initial3DActors(chibis: readonly DormOperatorChibi[], grid: DormWalkGrid): Chibi3DActor[] {
  const count = Math.min(chibis.length, MAX_CHIBIS);
  const corridor = grid.openCells.filter(([gx, gz]) => gx >= 5 && gx <= 28 && gz >= 2 && gz <= 7);
  const pool = corridor.length >= count ? corridor : grid.openCells;
  const chosen: [number, number][] = [];

  if (pool.length > 0) {
    let first = pool[0];
    let firstDist = Infinity;
    for (const cell of pool) {
      const d = Math.hypot(cell[0] - 11, cell[1] - 5);
      if (d < firstDist) { firstDist = d; first = cell; }
    }
    chosen.push(first);
    while (chosen.length < count && chosen.length < pool.length) {
      let best = pool[0];
      let bestMinDist = -1;
      for (const cell of pool) {
        if (chosen.some((c) => c[0] === cell[0] && c[1] === cell[1])) continue;
        const minDist = Math.min(...chosen.map((c) => Math.hypot(cell[0] - c[0], cell[1] - c[1])));
        if (minDist > bestMinDist) { bestMinDist = minDist; best = cell; }
      }
      chosen.push(best);
    }
  }

  return chibis.slice(0, count).map((op, i) => {
    const cell = chosen[i] ?? [10 + i * 3, 5];
    const wx = cell[0] + 0.5;
    const wz = cell[1] + 0.5;
    return {
      name: op.name,
      wx,
      wy: 0,
      wz,
      waypoints: [],
      finalSeat: null,
      flipped: i % 2 === 1,
      moving: false,
      activity: 'idle',
      clip: 'Relax',
      animationSequence: 0,
      reaction: null,
      seatKey: null,
      pendingAction: null,
      pendingSeatKey: null,
    };
  });
}

function pickClip(animations: readonly ChibiAnimation[], action: 'sit' | 'sleep' | 'inspect'): { clip: string; activity: ChibiActivity } {
  const acts = chibiActivities(animations);
  if (action === 'sit' && acts.sit.length > 0) return { clip: acts.sit[0].name, activity: 'sit' };
  if (action === 'sleep' && acts.sleep.length > 0) return { clip: acts.sleep[0].name, activity: 'sleep' };
  return { clip: chibiIdleAnimation(animations) ?? 'Relax', activity: 'idle' };
}

/** A furniture spot's action, as its message names it. */
const ACTION_KEY = { sit: 'dorm.sit', sleep: 'dorm.sleep', inspect: 'dorm.admire' } as const;

export default function Dorm3DStage({ baseUrl, pieces, scene, title, chibis, onUnavailable }: Dorm3DStageProps) {
  const contentUrl = useContentUrl();
  const text = useSiteText(EVENT_TEXT);
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;
  const { clock, observe, stageRef } = useEventMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chibiHostRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const reactionDomRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  const [showChibis, setShowChibis] = useState(true);
  const showChibisRef = useRef(showChibis);
  showChibisRef.current = showChibis;

  const [reducedMotion, setReducedMotion] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [webglError, setWebglError] = useState(false);

  const visibleChibis = useMemo(() => chibis.slice(0, MAX_CHIBIS), [chibis]);
  const walkGrid = useMemo(() => buildWalkGrid(scene), [scene]);
  const spots = useMemo(() => buildInteractiveSpots(scene, pieces), [scene, pieces]);
  const [actors, setActors] = useState<Chibi3DActor[]>(() => initial3DActors(visibleChibis, walkGrid));
  const actorsRef = useRef<Chibi3DActor[]>(actors);
  actorsRef.current = actors;

  const animationsRef = useRef<Record<string, ChibiAnimation[]>>({});
  const timersRef = useRef<Record<string, number>>({});
  const vpRef = useRef<Float32Array>(mat4Identity());
  const sizeRef = useRef({ width: 960, height: 345 });

  useEffect(() => {
    setActors(initial3DActors(visibleChibis, walkGrid));
  }, [visibleChibis, walkGrid]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const clearTimer = useCallback((name: string) => {
    const id = timersRef.current[name];
    if (id !== undefined) {
      clock.clearTimeout(id);
      delete timersRef.current[name];
    }
  }, [clock]);

  useEffect(() => () => {
    for (const id of Object.values(timersRef.current)) clock.clearTimeout(id);
    timersRef.current = {};
  }, [clock]);

  const registerAnimations = useCallback((name: string, values: string[], durations?: Record<string, number>) => {
    animationsRef.current[name] = values.map((animName) => ({
      name: animName,
      duration: durations?.[animName] ?? 1,
    }));
  }, []);

  const commandWalk = useCallback((name: string, goalWx: number, goalWz: number, spot?: InteractiveSpot) => {
    clearTimer(name);
    setActors((prev) => prev.map((a) => {
      if (a.name !== name) return a;
      const [standWx, standWz] = spot
        ? nearestPerimeterStandPoint(walkGrid, spot, a.wx, a.wz)
        : [goalWx, goalWz];
      const finalSeat = spot?.hasAttachPoint
        ? { wx: spot.wx, wy: Math.max(0, spot.wy * 0.62), wz: spot.wz }
        : null;

      if (reducedMotion) {
        const anims = animationsRef.current[name] ?? [];
        const chosen = spot ? pickClip(anims, spot.action) : { clip: chibiIdleAnimation(anims) ?? 'Relax', activity: 'idle' as ChibiActivity };
        const endWx = finalSeat ? finalSeat.wx : standWx;
        const endWy = finalSeat ? finalSeat.wy : 0;
        const endWz = finalSeat ? finalSeat.wz : standWz;
        return {
          ...a,
          wx: endWx, wy: endWy, wz: endWz,
          waypoints: [],
          finalSeat: null,
          flipped: endWx < a.wx ? true : endWx > a.wx ? false : a.flipped,
          moving: false,
          activity: chosen.activity,
          clip: chosen.clip,
          animationSequence: a.animationSequence + 1,
          reaction: spot?.action === 'inspect' ? 'sparkle' : null,
          seatKey: spot?.key ?? null,
          pendingAction: null,
          pendingSeatKey: null,
        };
      }

      const [startGx, startGz] = nearestOpenCell(walkGrid, a.wx, a.wz);
      const startWx = a.seatKey ? startGx + 0.5 : a.wx;
      const startWz = a.seatKey ? startGz + 0.5 : a.wz;
      const waypoints = findWalkPath(walkGrid, startWx, startWz, standWx, standWz);
      const firstWp = waypoints[0] ?? [standWx, standWz];
      const dx = firstWp[0] - startWx;
      return {
        ...a,
        wx: startWx,
        wy: 0,
        wz: startWz,
        waypoints,
        finalSeat,
        flipped: dx < -0.05 ? true : dx > 0.05 ? false : a.flipped,
        moving: true,
        activity: 'walking',
        reaction: null,
        seatKey: null,
        pendingAction: spot?.action ?? null,
        pendingSeatKey: spot?.key ?? null,
      };
    }));
  }, [clearTimer, reducedMotion, walkGrid]);

  // Autonomous roaming & sitting loop on open walkable tiles.
  useEffect(() => {
    if (!showChibis || reducedMotion || visibleChibis.length === 0 || walkGrid.openCells.length === 0) return;
    return clock.repeat(() => {
      const current = actorsRef.current;
      const available = current.filter((a) => !a.moving && a.activity !== 'tap' && a.activity !== 'trust-tap');
      if (available.length === 0) return;
      const chosen = available[Math.floor(Math.random() * available.length)];
      const occupied = new Set(current.map((a) => a.seatKey ?? a.pendingSeatKey).filter(Boolean));
      const seatSpots = spots.filter((s) => s.hasAttachPoint && !occupied.has(s.key));
      if (seatSpots.length > 0 && Math.random() < 0.42) {
        const spot = seatSpots[Math.floor(Math.random() * seatSpots.length)];
        commandWalk(chosen.name, spot.wx, spot.wz, spot);
      } else {
        const [gx, gz] = walkGrid.openCells[Math.floor(Math.random() * walkGrid.openCells.length)];
        commandWalk(chosen.name, gx + 0.5, gz + 0.5);
      }
    }, 4800);
  }, [clock, showChibis, reducedMotion, visibleChibis.length, walkGrid, spots, commandWalk]);

  const handleChibiTap = useCallback((name: string) => {
    clearTimer(name);
    const anims = animationsRef.current[name] ?? [];
    const tap = chooseChibiTap(anims, false, Math.random, true);
    const isTrust = tap ? tap.activity === 'trust-tap' : Math.random() < 0.5;
    setStatusNote(text(isTrust ? 'dorm.trustTap' : 'dorm.tap', { operator: name }));
    setActors((prev) => prev.map((a) => (
      a.name === name
        ? {
          ...a,
          moving: false,
          waypoints: [],
          finalSeat: null,
          activity: tap?.activity ?? (isTrust ? 'trust-tap' : 'tap'),
          clip: tap?.clip ?? a.clip,
          animationSequence: a.animationSequence + 1,
          reaction: isTrust ? 'heart' : 'sparkle',
          pendingAction: null,
          pendingSeatKey: null,
        }
        : a
    )));
    const holdMs = Math.max(1200, Math.min(3400, tap?.duration ?? 1500));
    timersRef.current[name] = clock.setTimeout(() => {
      const idle = chibiIdleAnimation(animationsRef.current[name] ?? []) ?? 'Relax';
      setActors((prev) => prev.map((a) => (
        a.name === name
          ? { ...a, activity: 'idle', clip: idle, animationSequence: a.animationSequence + 1, reaction: null }
          : a
      )));
    }, holdMs);
  }, [clock, clearTimer, text]);

  const hitTestChibi = useCallback((clientX: number, clientY: number): Chibi3DActor | null => {
    if (!showChibisRef.current) return null;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const vp = vpRef.current;
    const w = rect.width;
    const h = rect.height;

    // Sort front-to-back (highest wz first) so foreground chibis win overlapping clicks.
    const sorted = [...actorsRef.current].sort((a, b) => b.wz - a.wz);
    for (const actor of sorted) {
      const pBL = projectPoint(vp, actor.wx - 1.4, actor.wy, actor.wz, w, h);
      const pTR = projectPoint(vp, actor.wx + 1.4, actor.wy + 3.9, actor.wz, w, h);
      if (!pBL || !pTR) continue;
      const minSx = Math.min(pBL.sx, pTR.sx);
      const maxSx = Math.max(pBL.sx, pTR.sx);
      const minSy = Math.min(pBL.sy, pTR.sy);
      const maxSy = Math.max(pBL.sy, pTR.sy);
      if (x >= minSx && x <= maxSx && y >= minSy && y <= maxSy) {
        return actor;
      }
    }
    return null;
  }, []);

  const hitTestSpot = useCallback((clientX: number, clientY: number): InteractiveSpot | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const vp = vpRef.current;
    const w = rect.width;
    const h = rect.height;

    const hits: { spot: InteractiveSpot; score: number }[] = [];
    for (const spot of spots) {
      const corners = [
        [spot.minX, spot.minY, spot.minZ],
        [spot.maxX, spot.minY, spot.minZ],
        [spot.minX, spot.maxY, spot.minZ],
        [spot.maxX, spot.maxY, spot.minZ],
        [spot.minX, spot.minY, spot.maxZ],
        [spot.maxX, spot.minY, spot.maxZ],
        [spot.minX, spot.maxY, spot.maxZ],
        [spot.maxX, spot.maxY, spot.maxZ],
      ];
      let minSx = Infinity, maxSx = -Infinity, minSy = Infinity, maxSy = -Infinity;
      let valid = false;
      for (const [cx, cy, cz] of corners) {
        const p = projectPoint(vp, cx, cy, cz, w, h);
        if (!p) continue;
        valid = true;
        if (p.sx < minSx) minSx = p.sx;
        if (p.sx > maxSx) maxSx = p.sx;
        if (p.sy < minSy) minSy = p.sy;
        if (p.sy > maxSy) maxSy = p.sy;
      }
      if (!valid) continue;
      if (x >= minSx - 8 && x <= maxSx + 8 && y >= minSy - 8 && y <= maxSy + 8) {
        const cx = (minSx + maxSx) / 2;
        const cy = (minSy + maxSy) / 2;
        const dist = Math.hypot(x - cx, y - cy);
        const priority = spot.hasAttachPoint ? 0 : 120;
        hits.push({ spot, score: priority + dist });
      }
    }
    hits.sort((a, b) => a.score - b.score);
    return hits[0]?.spot ?? null;
  }, [spots]);

  // Main pure-WebGL 3D render loop (full 34x10 room + depth-tested 3D chibi billboard quads).
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'default' });
    if (!gl) {
      // Hand the room back to the flat preview, which keeps the same box: rendering
      // nothing took ~490px out of the page above the reader (a browser that refuses
      // WebGL, or one past its context limit).
      setWebglError(true);
      onUnavailableRef.current?.();
      return;
    }

    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    const abort = new AbortController();
    const buffers: WebGLBuffer[] = [];
    const textures = new Map<string, WebGLTexture>();
    const chibiTextures = new Map<string, WebGLTexture>();
    let program: WebGLProgram | null = null;

    interface GpuDraw {
      posBuf: WebGLBuffer;
      uvBuf: WebGLBuffer;
      normBuf: WebGLBuffer;
      idxBuf: WebGLBuffer;
      idxCount: number;
      texture: string | null;
      alphaMode: 0 | 1 | 2 | 4;
      solidColor: [number, number, number, number];
    }

    const availableTextures = new Set(scene.textures);
    const shouldSkipDraw = (draw: DormDrawDesc, isRoom: boolean): boolean => {
      if (isRoom) return false;
      const tex = draw.texture ?? '';
      // Unity volumetric point-light LUT spheres & custom particle shader masks cannot be shaded with plain UVs
      if (/^TX_(?:LightLut|mask_|fire_)|^(?:flow_|fountain_)/i.test(tex)) return true;
      // Skip untextured shadow boxes when the theme has no shadow texture
      if (!draw.texture && /shadow/i.test(draw.name) && !availableTextures.has('TX_Shadow_02.webp')) return true;
      return false;
    };

    const createBuffer = (target: number, data: BufferSource) => {
      const buf = gl.createBuffer()!;
      gl.bindBuffer(target, buf);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      buffers.push(buf);
      return buf;
    };

    const uploadDraw = (draw: DormDrawDesc, bin: ArrayBuffer, isRoom: boolean): GpuDraw => {
      const rawPos = new Float32Array(bin, draw.positions.byteOffset, draw.positions.count);
      const pos = new Float32Array(rawPos.length);
      for (let i = 0; i < rawPos.length; i += 3) {
        pos[i] = rawPos[i];
        pos[i + 1] = rawPos[i + 1];
        pos[i + 2] = -rawPos[i + 2];
      }
      const uvs = new Float32Array(bin, draw.uvs.byteOffset, draw.uvs.count);
      const rawNorm = new Float32Array(bin, draw.normals.byteOffset, draw.normals.count);
      const norm = new Float32Array(rawNorm.length);
      for (let i = 0; i < rawNorm.length; i += 3) {
        norm[i] = rawNorm[i];
        norm[i + 1] = rawNorm[i + 1];
        norm[i + 2] = -rawNorm[i + 2];
      }
      const indices = new Uint16Array(bin, draw.indices.byteOffset, draw.indices.count);

      const posBuf = createBuffer(gl.ARRAY_BUFFER, pos);
      const uvBuf = createBuffer(gl.ARRAY_BUFFER, isRoom && draw.name === 'room'
        ? orientDormWallpaper(pos, norm, uvs) : uvs);
      const normBuf = createBuffer(gl.ARRAY_BUFFER, norm);
      const idxBuf = createBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);

      const isShadow = draw.alphaMode === 'SHADOW' || (!isRoom && /shadow/i.test(draw.name));
      const isLightBeam = !isRoom && !isShadow && (
        /^TX_Light_\d+/i.test(draw.texture ?? '')
        || /_light_\d+$/i.test(draw.name)
      );
      const alphaMode: 0 | 1 | 2 | 4 = isShadow ? 2 : isLightBeam ? 4 : draw.alphaMode === 'CUTOUT' ? 1 : 0;
      const texture = isShadow ? (draw.texture ?? 'TX_Shadow_02.webp') : draw.texture;
      const solidColor: [number, number, number, number] = draw.name === 'frame'
        ? [0.13, 0.15, 0.19, 1]
        : /door/i.test(draw.name)
          ? [0.22, 0.25, 0.30, 1]
          : [0.78, 0.78, 0.80, 1];

      return { posBuf, uvBuf, normBuf, idxBuf, idxCount: indices.length, texture, alphaMode, solidColor };
    };

    const loadTexture = async (filename: string): Promise<void> => {
      try {
        const img = await loadAssetImage(contentUrl(`${baseUrl}/${encodeURIComponent(filename)}`), {
          crossOrigin: 'anonymous',
          signal: abort.signal,
        });
        if (disposed) return;
        const tex = gl.createTexture();
        if (!tex) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        const pot = isPowerOfTwo(img.naturalWidth) && isPowerOfTwo(img.naturalHeight);
        const repeat = filename === 'floor.webp' || filename === 'wallpaper.webp';
        if (pot) {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        } else {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }
        textures.set(filename, tex);
      } catch {
        // Ignore missing/aborted optional textures.
      }
    };

    const syncCanvasSize = () => {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      sizeRef.current = { width: w, height: h };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, pw, ph);
    };
    syncCanvasSize();
    const ro = new ResizeObserver(syncCanvasSize);
    ro.observe(stage);

    // Shared unit vertical billboard quad (X in [-0.5, 0.5], Y in [0, 1], Z = 0) for depth-tested chibis.
    const quadPosBuf = createBuffer(gl.ARRAY_BUFFER, new Float32Array([
      -0.5, 0, 0,
       0.5, 0, 0,
       0.5, 1, 0,
      -0.5, 1, 0,
    ]));
    const quadUvBuf = createBuffer(gl.ARRAY_BUFFER, new Float32Array([
      0, 0,
      1, 0,
      1, 1,
      0, 1,
    ]));
    const quadNormBuf = createBuffer(gl.ARRAY_BUFFER, new Float32Array([
      0, 0, 1,
      0, 0, 1,
      0, 0, 1,
      0, 0, 1,
    ]));
    const quadIdxBuf = createBuffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]));

    (async () => {
      let bin: ArrayBuffer;
      if (scene.binGzipBase64) {
        bin = await decodeGzipBase64(scene.binGzipBase64);
      } else {
        const res = await fetchAsset(contentUrl(`${baseUrl}/scene.bin`), { signal: abort.signal });
        if (!res.ok) throw new Error('scene.bin fetch failed');
        bin = await res.arrayBuffer();
      }
      if (disposed) return;

      program = createProgram(gl);
      gl.useProgram(program);

      const aPosition = gl.getAttribLocation(program, 'aPosition');
      const aUv = gl.getAttribLocation(program, 'aUv');
      const aNormal = gl.getAttribLocation(program, 'aNormal');
      const uViewProj = gl.getUniformLocation(program, 'uViewProj');
      const uModel = gl.getUniformLocation(program, 'uModel');
      const uFlipX = gl.getUniformLocation(program, 'uFlipX');
      const uTexture = gl.getUniformLocation(program, 'uTexture');
      const uHasTexture = gl.getUniformLocation(program, 'uHasTexture');
      const uSolidColor = gl.getUniformLocation(program, 'uSolidColor');
      const uAlphaMode = gl.getUniformLocation(program, 'uAlphaMode');

      const roomGpu = scene.roomDraws.map((d) => uploadDraw(d, bin, true));
      const prefabGpu = new Map<string, GpuDraw[]>();
      for (const [key, pf] of Object.entries(scene.prefabs)) {
        prefabGpu.set(
          key,
          pf.draws.filter((d) => !shouldSkipDraw(d, false)).map((d) => uploadDraw(d, bin, false)),
        );
      }

      const placementEntries = scene.placements.map((p) => ({
        draws: prefabGpu.get(p.furnitureId) ?? [],
        model: mat4Placement(p.x, p.y, -p.z, p.dir ?? 0),
      }));
      const identity = mat4Identity();

      void Promise.all(scene.textures.map((t) => loadTexture(t)));

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);

      const drawMesh = (d: GpuDraw, model: Float32Array) => {
        gl.uniformMatrix4fv(uModel, false, model);
        gl.uniform1f(uFlipX, 0);
        gl.uniform1i(uAlphaMode, d.alphaMode);
        const tex = d.texture ? textures.get(d.texture) : undefined;
        if (tex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(uTexture, 0);
          gl.uniform1i(uHasTexture, 1);
        } else {
          gl.uniform1i(uHasTexture, 0);
          gl.uniform4fv(uSolidColor, d.solidColor);
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, d.posBuf);
        gl.enableVertexAttribArray(aPosition);
        gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, d.uvBuf);
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, d.normBuf);
        gl.enableVertexAttribArray(aNormal);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, d.idxBuf);
        gl.drawElements(gl.TRIANGLES, d.idxCount, gl.UNSIGNED_SHORT, 0);
      };

      const getChibiTexture = (name: string): WebGLTexture | null => {
        let tex = chibiTextures.get(name);
        if (!tex) {
          const created = gl.createTexture();
          if (!created) return null;
          gl.bindTexture(gl.TEXTURE_2D, created);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          chibiTextures.set(name, created);
          tex = created;
        }
        return tex;
      };

      let prevTime = performance.now();
      const render = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
        prevTime = now;

        const { width, height } = sizeRef.current;
        const aspect = width / Math.max(1, height);
        const tanHalfFov = Math.tan((FOV_DEG * Math.PI) / 360);
        const distForWidth = (35.5 / 2) / (tanHalfFov * Math.max(0.1, aspect));
        const distForHeight = (11.4 / 2) / tanHalfFov;
        const camZ = TARGET_Z + Math.max(distForWidth, distForHeight);

        const proj = mat4Perspective(FOV_DEG, aspect, 1.0, 220);
        const view = mat4LookAt(CAM_X, CAM_Y, camZ, CAM_X, TARGET_Y, TARGET_Z, 0, 1, 0);
        const vp = mat4Multiply(proj, view);
        vpRef.current = vp;

        gl.clearColor(0.08, 0.09, 0.12, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program);
        gl.uniformMatrix4fv(uViewProj, false, vp);

        // Pass 1: Opaque room
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        for (const d of roomGpu) drawMesh(d, identity);

        // Pass 2: Opaque furniture
        for (const entry of placementEntries) {
          for (const d of entry.draws) {
            if (d.alphaMode === 0) drawMesh(d, entry.model);
          }
        }

        // Pass 3: Cutout furniture
        for (const entry of placementEntries) {
          for (const d of entry.draws) {
            if (d.alphaMode === 1) drawMesh(d, entry.model);
          }
        }

        // Pass 4: Shadows
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        for (const entry of placementEntries) {
          for (const d of entry.draws) {
            if (d.alphaMode === 2) drawMesh(d, entry.model);
          }
        }

        // Pass 4b: Soft additive light beams (TX_Light_01..04 cones)
        gl.blendFunc(gl.ONE, gl.ONE);
        for (const entry of placementEntries) {
          for (const d of entry.draws) {
            if (d.alphaMode === 4) drawMesh(d, entry.model);
          }
        }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        // Advance walking chibis along BFS waypoints in 3D
        let arrivedAny = false;
        const currentActors = actorsRef.current;
        for (const actor of currentActors) {
          if (actor.moving) {
            if (actor.waypoints.length === 0) {
              arrivedAny = true;
            } else {
              const [wpX, wpZ] = actor.waypoints[0];
              const dx = wpX - actor.wx;
              const dz = wpZ - actor.wz;
              const dist = Math.hypot(dx, dz);
              if (dx < -0.05) actor.flipped = true;
              else if (dx > 0.05) actor.flipped = false;
              const step = WALK_SPEED * dt;
              if (dist <= step + 0.04) {
                actor.wx = wpX;
                actor.wz = wpZ;
                actor.waypoints.shift();
                if (actor.waypoints.length === 0) {
                  if (actor.finalSeat) {
                    actor.wx = actor.finalSeat.wx;
                    actor.wy = actor.finalSeat.wy;
                    actor.wz = actor.finalSeat.wz;
                  }
                  arrivedAny = true;
                }
              } else {
                actor.wx += (dx / dist) * step;
                actor.wz += (dz / dist) * step;
              }
            }
          }
        }

        // Pass 5: Depth-tested 3D Spine Chibi Billboard Quads (sorted back-to-front by wz)
        if (showChibisRef.current && currentActors.length > 0) {
          const sorted = [...currentActors].sort((a, b) => a.wz - b.wz);
          gl.bindBuffer(gl.ARRAY_BUFFER, quadPosBuf);
          gl.enableVertexAttribArray(aPosition);
          gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, quadUvBuf);
          gl.enableVertexAttribArray(aUv);
          gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, quadNormBuf);
          gl.enableVertexAttribArray(aNormal);
          gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quadIdxBuf);
          gl.uniform1i(uAlphaMode, 3);
          gl.uniform1i(uHasTexture, 1);

          for (const actor of sorted) {
            const host = chibiHostRefs.current[actor.name];
            const chibiCanvas = host?.querySelector('canvas');
            if (chibiCanvas && chibiCanvas.width > 0 && chibiCanvas.height > 0) {
              const tex = getChibiTexture(actor.name);
              if (tex) {
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, chibiCanvas);
                gl.uniform1i(uTexture, 0);
                const cssH = parseFloat(chibiCanvas.style.height) || 140;
                const growY = Math.max(1, cssH / 140);
                const quadH = CHIBI_QUAD_SIZE * growY;
                const quadW = quadH * (chibiCanvas.width / chibiCanvas.height);
                const extraHalfY = (quadH - CHIBI_QUAD_SIZE) / 2;
                const model = mat4Billboard(
                  actor.wx,
                  actor.wy - CHIBI_FOOT_OFFSET - extraHalfY,
                  actor.wz,
                  quadW,
                  quadH,
                );
                gl.uniformMatrix4fv(uModel, false, model);
                gl.uniform1f(uFlipX, actor.flipped ? 1 : 0);
                gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
              }
            }

            // Project optional floating heart/sparkle reaction badge cleanly above the chibi's head
            const badge = reactionDomRefs.current[actor.name];
            if (badge) {
              const top = projectPoint(vp, actor.wx, actor.wy + 4.1, actor.wz, width, height);
              if (top) {
                badge.style.visibility = 'visible';
                badge.style.left = `${top.sx.toFixed(1)}px`;
                badge.style.top = `${top.sy.toFixed(1)}px`;
              } else {
                badge.style.visibility = 'hidden';
              }
            }
          }
        }

        gl.depthMask(true);
        gl.disable(gl.BLEND);

        if (arrivedAny) {
          setActors((prev) => prev.map((a) => {
            if (!a.moving || a.waypoints.length > 0) return a;
            const anims = animationsRef.current[a.name] ?? [];
            const chosen = a.pendingAction
              ? pickClip(anims, a.pendingAction)
              : { clip: chibiIdleAnimation(anims) ?? 'Relax', activity: 'idle' as ChibiActivity };
            if (a.pendingAction === 'inspect') {
              timersRef.current[a.name] = clock.setTimeout(() => {
                setActors((cur) => cur.map((x) => (x.name === a.name ? { ...x, reaction: null } : x)));
              }, 1600);
            }
            return {
              ...a,
              wx: a.finalSeat ? a.finalSeat.wx : a.wx,
              wy: a.finalSeat ? a.finalSeat.wy : 0,
              wz: a.finalSeat ? a.finalSeat.wz : a.wz,
              waypoints: [],
              finalSeat: null,
              moving: false,
              activity: chosen.activity,
              clip: chosen.clip,
              animationSequence: a.animationSequence + 1,
              reaction: a.pendingAction === 'inspect' ? 'sparkle' : null,
              seatKey: a.pendingSeatKey,
              pendingAction: null,
              pendingSeatKey: null,
            };
          }));
        }

      };
      unsubscribe = clock.onFrame(render);
    })().catch(() => {
      if (!disposed) {
        setWebglError(true);
        onUnavailableRef.current?.();
      }
    });

    return () => {
      disposed = true;
      abort.abort();
      unsubscribe?.();
      ro.disconnect();
      for (const b of buffers) gl.deleteBuffer(b);
      for (const t of textures.values()) gl.deleteTexture(t);
      for (const t of chibiTextures.values()) gl.deleteTexture(t);
      if (program) gl.deleteProgram(program);
    };
  }, [baseUrl, scene, contentUrl, clock, stageRef]);

  const handleReset = useCallback(() => {
    for (const id of Object.values(timersRef.current)) clock.clearTimeout(id);
    timersRef.current = {};
    setStatusNote(null);
    setActors(initial3DActors(visibleChibis, walkGrid));
  }, [clock, visibleChibis, walkGrid]);

  const handleCanvasMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const chibi = hitTestChibi(e.clientX, e.clientY);
    if (chibi) {
      setHoverLabel(`${chibi.name} (Click to tap)`);
      return;
    }
    const spot = hitTestSpot(e.clientX, e.clientY);
    setHoverLabel(spot ? text('dorm.spot', { spot: spot.name, action: text(ACTION_KEY[spot.action]) }) : null);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!showChibis || actorsRef.current.length === 0) return;
    const chibi = hitTestChibi(e.clientX, e.clientY);
    if (chibi) {
      handleChibiTap(chibi.name);
      return;
    }
    const spot = hitTestSpot(e.clientX, e.clientY);
    if (!spot) return;
    const current = actorsRef.current;
    const pool = current.filter((a) => !a.moving && a.seatKey !== spot.key);
    const candidates = pool.length > 0 ? pool : current;
    const nearest = [...candidates].sort(
      (a, b) => Math.hypot(a.wx - spot.wx, a.wz - spot.wz) - Math.hypot(b.wx - spot.wx, b.wz - spot.wz),
    )[0];
    if (!nearest) return;
    setStatusNote(text('dorm.walk', { operator: nearest.name, spot: spot.name, action: text(ACTION_KEY[spot.action]) }));
    commandWalk(nearest.name, spot.wx, spot.wz, spot);
  };

  if (webglError) return null;

  return (
    <div className="event-dorm-preview">
      <div className="event-dorm-toolbar">
        {/* The resting words are outside the live region, so leaving a spot is not read out. */}
        <span className="hint event-dorm-status">
          <span aria-live="polite">{hoverLabel ?? statusNote}</span>
          {!hoverLabel && !statusNote && text('dorm.preview')}
        </span>
        {visibleChibis.length > 0 && (
          <div className="event-dorm-controls">
            <button
              type="button"
              className="ghost btn-sm"
              aria-pressed={showChibis}
              onClick={() => setShowChibis((v) => !v)}
            >
              {/* Both words, one hidden: the button keeps the wider one's width when pressed. */}
              <span className="event-dorm-toggle">
                <span className={showChibis ? 'is-off' : undefined}>{text('dorm.show')}</span>
                <span className={showChibis ? undefined : 'is-off'}>{text('dorm.hide')}</span>
              </span>
            </button>
            <button type="button" className="ghost btn-sm" disabled={!showChibis} onClick={handleReset}>
              {text('dorm.reset')}
            </button>
          </div>
        )}
      </div>

      <div
        ref={observe}
        className="event-dorm-stage event-dorm-stage-3d"
        role="region"
        aria-label={text('dorm.room3d', { title })}
      >
        <canvas
          ref={canvasRef}
          className={`event-dorm-3d-canvas${hoverLabel ? ' is-hovering-furniture' : ''}`}
          onPointerMove={handleCanvasMove}
          onPointerLeave={() => setHoverLabel(null)}
          onClick={handleCanvasClick}
        />

        {/* Offscreen ChibiCanvas render pool: kept mounted with 140x140 layout box (not display:none)
            so Spine renders at 60fps and Dorm3DStage uploads each canvas into a depth-tested 3D quad. */}
        {showChibis && (
          <div className="event-dorm-chibi-pool" aria-hidden="true">
            {visibleChibis.map((op) => {
              const actor = actors.find((a) => a.name === op.name);
              if (!actor) return null;
              return (
                <div
                  key={op.name}
                  ref={(node) => { chibiHostRefs.current[op.name] = node; }}
                  className="event-dorm-chibi-pool-item"
                >
                  <ChibiCanvas
                    onFrame={clock.onFrame}
                    model={op.model}
                    label={op.name}
                    animation={actor.clip}
                    onAnimationChange={NOOP}
                    onAnimationsChange={(values, durations) => registerAnimations(op.name, values, durations)}
                    paused={false}
                    moving={actor.moving}
                    flipped={false}
                    onPointerDown={NOOP}
                    roaming={true}
                    activity={actor.activity}
                    animationSequence={actor.animationSequence}
                    playWhilePaused={true}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Lightweight floating heart/sparkle reaction badges projected above tapped chibis. */}
        {showChibis && actors.map((actor) => actor.reaction && (
          <span
            key={`${actor.name}-${actor.animationSequence}`}
            ref={(node) => { reactionDomRefs.current[actor.name] = node; }}
            className={`event-dorm-reaction event-dorm-reaction-3d event-dorm-reaction-${actor.reaction}`}
            aria-hidden="true"
          >
            <ReactionIcon kind={actor.reaction} />
          </span>
        ))}
      </div>
    </div>
  );
}
