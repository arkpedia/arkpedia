import type { BuildData, BuildWeapon } from '@/endfield/lib/build';
import { packPageProps, unpackPageProps } from '@/lib/content/pageRows';

function byId<T, U>(rows: Record<string, T>, transform: (row: T) => U): Record<string, U> {
  return Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, transform(row)]));
}

/** Exact matches within this one page, including the complete precision of each stat. */
function dictionary<T>() {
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

function buildTables(data: BuildData) {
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
  return { ...data, operators, weapons, curves: curves.values, weaponSkills };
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
  const { curves, weaponSkills, ...rest } = data;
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
