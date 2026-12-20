import type { BuildSkill } from '@/endfield/lib/build';
import type { OperatorBuildProps } from '@/endfield/lib/pageData';
import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import { packGear, restoreGear } from './endfieldBuildGear';
import { buildTables, dictionary, packBuildData } from './endfieldBuildPage';
import { packRank, packWeaponText, restoreRank, restoreText, textEncoder, weaponText } from './endfieldBuildRanks';
import { packUpgrades, restoreUpgrades } from './endfieldBuildUpgrades';

type Page = Omit<OperatorBuildProps, 'data'> & { data: ReturnType<typeof packBuildData> };
type Operator = OperatorBuildProps['operators'][number];
const buildImage = (folder: 'operators' | 'weapons', stem: string) => `/endfield/${folder}/${stem}.webp`;
const operatorImage = (name: string) => buildImage('operators', encodeURIComponent(name));
const weaponImage = (id: string) => buildImage('weapons', id);

function labels(op: Operator | undefined, talents?: Record<string, { name: string }>) {
  return op ? [...op.skills.map(skill => skill.name), ...Object.values(talents ?? {}).map(track => track.name), op.name] : [];
}

/** Keep the source order when the picker filters an operator or a weapon. */
function extraKeys(rows: { id: string }[], keys: string[]) {
  return rows.length === keys.length && keys.every((id, i) => rows[i].id === id) ? null : keys;
}

function referencePage(page: OperatorBuildProps, data: ReturnType<typeof buildTables>) {
  const { equipment, gear } = packGear(page.data);
  const { tracks, upgrades, materials } = packUpgrades(page.data, page.data.upgrades!);
  const text = textEncoder();
  const metrics = dictionary<string>(), suffixes = dictionary<string>(), ranks = dictionary<string[]>();
  const printed = dictionary<string>(), columns = dictionary<string[]>(), values = dictionary<number[]>();
  const operators = new Map(page.operators.map(op => [op.id, op]));
  const operatorIds = Object.keys(data.operators), weaponIds = Object.keys(data.weapons);

  return {
    ...page,
    operators: page.operators.map(op => ({
      ...op, image: op.name.isWellFormed() && op.image === operatorImage(op.name) ? 0 : op.image,
      skills: op.skills.map(skill => ({
        ...skill, id: skill.id.startsWith(op.id + '_') ? suffixes.index(skill.id.slice(op.id.length)) : skill.id,
        metrics: skill.metrics.map(metrics.index),
        ranks: skill.metrics.length && skill.ranks.length && skill.ranks.every(row => row.length === skill.metrics.length)
          ? skill.metrics.map((_, i) => ranks.index(skill.ranks.map(row => row[i]))) : skill.ranks,
      })),
    })),
    weapons: page.weapons.map(row => ({ ...row, image: row.image === weaponImage(row.id) ? 0 : row.image })),
    data: {
      ...data, gear, materials, upgrades,
      operators: operatorIds.map(id => {
        const op = data.operators[id];
        const names = labels(operators.get(id), data.upgrades?.talents?.[id]);
        return { ...op, potentials: op.potentials.map(row => ({ ...row, description: text(row.description, names) })) };
      }),
      weapons: Object.values(data.weapons),
      sets: data.sets.map(row => ({ ...row, description: text(row.description) })),
      weaponSkills: data.weaponSkills.map(row => ({
        ...row, values: values.index(row.values),
        descriptions: {
          ...row.descriptions,
          columns: row.descriptions.columns.map(part => Array.isArray(part) ? ~columns.index(part) : printed.index(part)),
        },
      })),
    },
    __buildRows: {
      version: 1 as const, equipment, tracks,
      operatorIds: extraKeys(page.operators, operatorIds), weaponIds: extraKeys(page.weapons, weaponIds),
      suffixes: suffixes.values, metrics: metrics.values.map(name => text(name)), ranks: ranks.values.map(packRank),
      values: values.values, printed: printed.values.map(value => text(value)), columns: columns.values.map(packWeaponText),
    },
  };
}
type References = ReturnType<typeof referencePage>;
type Wire = Omit<References, 'data'> & { data: References['data'] | PackedPage };

/** Prepare only immutable game data. Unknown schema and field-order changes
 * keep the previous transport. No fit, phrase or ID can change what is shown. */
export function packOperatorBuild(page: OperatorBuildProps) {
  const { data } = page;
  const fallback = () => packPageProps({ ...page, data: packBuildData(data) }, ['operators', 'weapons']);
  if (!data.upgrades?.baseSkills || !data.upgrades.talents || '__buildRows' in page
    || Object.values(data.operators).some(op => !op.levels[0]?.length || op.levels.some(row => row.length !== op.levels[0].length))) {
    return fallback();
  }
  try {
    const source = buildTables(data, true);
    const rows = referencePage(page, source);
    const tables = packPageProps(rows.data, ['operators', 'weapons', 'gear', 'sets', 'costs', 'weaponSkills', 'essences', 'curves']);
    const wire = packPageProps({ ...rows, data: tables }, ['operators', 'weapons']);
    const restored = restoreOperatorBuild(unpackPageProps<Wire>(wire));
    // Compare with the simulator's own input. Each shared curve has already
    // been checked level by level, so there's no need to expand it twice.
    if (JSON.stringify(restored) === JSON.stringify({ ...page, data: source })) return wire;
  } catch {
    // A future release can introduce another representation of a nested table.
  }
  return fallback();
}

/** Keep the existing view's inner curve expansion and its old page shape.
 * Short arrays, literal records and the page cache must remain reusable. */
export function restoreOperatorBuild(input: Page | Wire): Page {
  if (!('__buildRows' in input) || input.__buildRows?.version !== 1) return input as Page;
  const { __buildRows: refs, ...page } = input;
  const data = unpackPageProps<References['data']>(page.data);
  const ranks = refs.ranks.map(restoreRank), metrics = refs.metrics.map(name => restoreText(name));
  const printed = refs.printed.map(value => restoreText(value));
  const operators = page.operators.map(op => ({
    ...op, image: op.image === 0 ? operatorImage(op.name) : op.image,
    skills: op.skills.map((skill): BuildSkill => {
      const columns = typeof skill.ranks[0] === 'number' ? (skill.ranks as number[]).map(i => ranks[i]) : null;
      return {
        ...skill, id: typeof skill.id === 'number' ? op.id + refs.suffixes[skill.id] : skill.id,
        metrics: skill.metrics.map(i => metrics[i]),
        ranks: columns ? columns[0].map((_, i) => columns.map(row => row[i])) : skill.ranks as string[][],
      };
    }),
  })) as Operator[];
  const weapons = page.weapons.map(row => ({ ...row, image: row.image === 0 ? weaponImage(row.id) : row.image }));
  const operatorIds = refs.operatorIds ?? operators.map(op => op.id);
  const weaponIds = refs.weaponIds ?? weapons.map(row => row.id);
  const { upgrades, materials } = restoreUpgrades(data, refs.tracks, operatorIds, weaponIds);
  const roster = new Map(operators.map(op => [op.id, op]));
  const tables = {
    ...data, upgrades, materials,
    gear: restoreGear(data.gear, data.sets, refs.equipment),
    sets: data.sets.map(row => ({ ...row, description: restoreText(row.description) })),
    operators: Object.fromEntries(data.operators.map((op, i) => {
      const id = operatorIds[i], names = labels(roster.get(id), upgrades.talents?.[id]);
      return [id, { ...op, potentials: op.potentials.map(row => ({ ...row, description: restoreText(row.description, names) })) }];
    })),
    weapons: Object.fromEntries(data.weapons.map((row, i) => [weaponIds[i], row])),
    weaponSkills: data.weaponSkills.map(row => ({
      ...row, values: refs.values[row.values],
      descriptions: {
        ...row.descriptions,
        columns: row.descriptions.columns.map(i => i < 0 ? weaponText(refs.columns[~i]) : printed[i]),
      },
    })),
  };
  return { ...page, data: tables, operators, weapons } as Page;
}
