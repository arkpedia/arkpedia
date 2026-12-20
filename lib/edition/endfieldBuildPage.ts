import type { BuildData, BuildWeapon } from '@/endfield/lib/build';
import { packPageProps, unpackPageProps } from '@/lib/content/pageRows';

export function byId<T, U>(rows: Record<string, T>, transform: (row: T, id: string) => U): Record<string, U> {
  return Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, transform(row, id)]));
}

/** Exact matches within this one page, including the complete precision of each stat. */
export function dictionary<T>() {
  const values: T[] = [];
  const indices = new Map<string, number>();
  function index(value: T) {
    const key = JSON.stringify(value);
    const existing = indices.get(key);
    if (existing !== undefined) return existing;
    indices.set(key, values.length);
    return values.push(value) - 1;
  }
  return { values, index };
}

/** Keep shared text once across ranks. Printed numbers can differ from the calculation values. */
function rankText(descriptions: string[]) {
  const rows = descriptions.map(text => text.split(/(\d+(?:\.\d+)?)/));
  const first = rows[0] ?? [];
  const columns = rows.every(row => row.length === first.length)
    ? first.map((part, i) => rows.every(row => row[i] === part) ? part : rows.map(row => row[i]))
    : [descriptions];
  return { count: rows.length, columns };
}

type Progression = [numerator: number, denominator: number, offset: number, steps: number];
type GrowthCurve = { base: number; step: number; scale: number; bits: string | Progression };

/** Most rounded growth curves are a straight line plus a periodic extra unit.
 * At step i, the cumulative extras must equal floor((i * n + offset) / d).
 * The last point bounds n to at most two candidates per denominator. Each
 * remaining point narrows the allowed offset until it fits or is impossible.
 * Bound the search for new level caps. Unusual sequences keep every bit. */
function progression(bits: string): Progression | string {
  const count = bits.length;
  if (count > 120) return bits;
  const totals = [0];
  for (let i = 0; i < count; i++) totals.push(totals[i] + Number(bits[i]));
  const total = totals[count];
  for (let d = 1; d <= count; d++) {
    const first = Math.max(0, Math.floor((total - 1) * d / count) + 1);
    for (let n = first; n <= d && n * count < (total + 1) * d; n++) {
      let low = 0, high = d;
      for (let i = 1; i <= count && low < high; i++) {
        const offset = totals[i] * d - i * n;
        low = Math.max(low, offset);
        high = Math.min(high, offset + d);
      }
      if (low < high) return [n, d, low, count];
    }
  }
  return bits;
}

function expandCurve(curve: GrowthCurve | number[]): number[] {
  if (Array.isArray(curve)) return curve;
  const { base, step, scale, bits } = curve;
  if (Array.isArray(bits)) {
    const [n, d, offset, count] = bits;
    const levels = Array<number>(count + 1);
    for (let i = 0; i <= count; i++) levels[i] = (base + step * i + Math.floor((i * n + offset) / d)) / scale;
    return levels;
  }
  let value = base;
  const levels = [value / scale];
  for (let i = 0; i < bits.length; i++) {
    value += step + (bits[i] === '1' ? 1 : 0);
    levels.push(value / scale);
  }
  return levels;
}

/** Rounded growth usually advances by one of two adjacent integer steps. Store
 * which one occurred at each level, only if the reader reproduces every value. */
function packCurve(levels: number[], compact: boolean): GrowthCurve | number[] {
  if (levels.length < 20) return levels;
  const scale = levels.every(Number.isInteger) ? 1 : 1_000_000;
  const integers = levels.map(n => Math.round(n * scale));
  if (!integers.every(Number.isSafeInteger)) return levels;

  let step = Infinity;
  const deltas: number[] = [];
  for (let i = 1; i < integers.length; i++) {
    const delta = integers[i] - integers[i - 1];
    if (!Number.isSafeInteger(delta)) return levels;
    step = Math.min(step, delta);
    deltas.push(delta);
  }
  if (deltas.some(n => n > step + 1)) return levels;
  const bits = deltas.map(n => n - step).join('');
  const curve = { base: integers[0], step, scale, bits: compact ? progression(bits) : bits };
  if (JSON.stringify(curve).length >= JSON.stringify(levels).length) return levels;
  return expandCurve(curve).every((n, i) => Object.is(n, levels[i])) ? curve : levels;
}

export function buildTables(data: BuildData, compact = false) {
  const curves = dictionary<number[]>();
  const skills = dictionary<BuildWeapon['skills'][number]>();
  const operators = byId(data.operators, op => ({
    ...op,
    levels: op.levels[0].map((_, i) => curves.index(op.levels.map(row => row[i]))),
  }));
  const weapons = byId(data.weapons, weapon => ({
    ...weapon, atk: curves.index(weapon.atk), skills: weapon.skills.map(skills.index),
  }));
  const weaponSkills = skills.values.map(skill => ({ ...skill, descriptions: rankText(skill.descriptions) }));
  return { ...data, operators, weapons, curves: curves.values.map(levels => packCurve(levels, compact)), weaponSkills };
}

export function packBuildData(data: BuildData) {
  // Only transpose rectangular level tables. Leave an incomplete release as supplied.
  for (const { levels } of Object.values(data.operators)) {
    if (!levels[0]?.length || levels.some(row => row.length !== levels[0].length)) return data;
  }
  return packPageProps(buildTables(data), ['operators', 'weapons', 'weaponSkills', 'gear', 'sets', 'costs']);
}

export function unpackBuildData(packed: ReturnType<typeof packBuildData>): BuildData {
  const data = unpackPageProps<BuildData | ReturnType<typeof buildTables>>(packed);
  if (!('curves' in data)) return data;
  const { curves: packedCurves, weaponSkills, ...rest } = data;
  const curves = packedCurves.map(expandCurve);
  const operators = byId(rest.operators, op => ({
    ...op,
    levels: curves[op.levels[0]].map((_, i) => op.levels.map(index => curves[index][i])),
  }));
  const weapons = byId(rest.weapons, weapon => ({
    ...weapon,
    atk: curves[weapon.atk].slice(),
    skills: weapon.skills.map(index => {
      const skill = weaponSkills[index];
      const { count, columns } = skill.descriptions;
      const descriptions = Array.from({ length: count }, (_, i) =>
        columns.map(part => typeof part === 'string' ? part : part[i]).join(''));
      return { ...skill, descriptions, values: skill.values.slice() };
    }),
  }));
  return { ...rest, operators, weapons };
}
