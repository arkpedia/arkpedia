import type { BuildData } from '@/endfield/lib/build';
import { byId, dictionary } from './endfieldBuildPage';

type Upgrades = NonNullable<BuildData['upgrades']>;
type Track = NonNullable<Upgrades['baseSkills']>[string]['base1'] & { min?: number };
type Layout = [ranks: string[], promotions: number[], recipes: number[], min?: number];
type Skill = [key: number, name: string, image: number, layout: number];
type Recipe = (number | string)[];
const materialImage = (id: string) => `/endfield/materials/${id}.webp`;
const talentImage = (operator: string, key: string) =>
  `/endfield/talent/icon_talent_${operator.split('_').at(-1)}_0${key.at(-1)}.webp`;

/** Upgrade tables keep their own order. Refer to an operator or weapon
 * only by a known ID, preserving records outside the current picker. */
function indexed<T, U>(ids: string[], rows: Record<string, T>, map: (value: T, key: string) => U) {
  return Object.entries(rows).map(([key, row]): [string | number, U] => {
    const index = ids.indexOf(key);
    return [index < 0 ? key : index, map(row, key)];
  });
}

function named<T, U>(ids: string[], rows: [string | number, T][], map: (value: T, key: string) => U) {
  return Object.fromEntries(rows.map(([key, row]) => {
    const id = typeof key === 'number' ? ids[key] : key;
    return [id, map(row, id)];
  }));
}

export function packUpgrades(data: BuildData, upgrades: Upgrades) {
  const operators = Object.keys(data.operators), weapons = Object.keys(data.weapons);
  const materials = Object.keys(data.materials);
  const tuning = dictionary<Record<string, number>>();
  const training = dictionary<Record<string, number>>();
  const sequences = dictionary<number[]>();
  const keys = dictionary<string>(), images = dictionary<string>(), layouts = dictionary<Layout>();
  const tracks = (rows: Record<string, Record<string, Track>>) => indexed(operators, rows, (skills, id) =>
    Object.entries(skills).map(([key, track]): Skill => {
      const layout: Layout = [track.ranks, track.promotions, track.recipes];
      if (track.min !== undefined) layout[3] = track.min;
      const image = track.image === talentImage(id, key) ? -1 : images.index(track.image);
      return [keys.index(key), track.name, image, layouts.index(layout)];
    }));
  return {
    materials: byId(data.materials, (item, id) => item.image === materialImage(id) ? item.name : item),
    upgrades: {
      ...upgrades,
      recipes: upgrades.recipes.map(row => Object.entries(row).flatMap(([id, count]): Recipe => {
        const i = materials.indexOf(id);
        return [i < 0 ? id : i, count];
      })),
      training: indexed(operators, upgrades.training, skills => training.index(byId(skills, sequences.index))),
      tuning: indexed(weapons, upgrades.tuning, tuning.index),
      baseSkills: tracks(upgrades.baseSkills!),
      talents: tracks(upgrades.talents!),
    },
    tracks: {
      keys: keys.values, images: images.values, layouts: layouts.values,
      training: training.values, sequences: sequences.values, tuning: tuning.values,
    },
  };
}
type Packed = ReturnType<typeof packUpgrades>;

export function restoreUpgrades(
  data: Omit<Packed, 'tracks'>, table: Packed['tracks'], operators: string[], weapons: string[],
) {
  const { upgrades } = data;
  const materials = Object.keys(data.materials);
  const tracks = (rows: Packed['upgrades']['talents']) => named(operators, rows, (skills, id) =>
    Object.fromEntries(skills.map(([k, name, art, layout]) => {
      const key = table.keys[k], image = art < 0 ? talentImage(id, key) : table.images[art];
      const [ranks, promotions, recipes, min] = table.layouts[layout];
      return [key, {
        name, ...(min !== undefined ? { min } : {}), ranks: ranks.slice(), image,
        promotions: promotions.slice(), recipes: recipes.slice(),
      }];
    })));
  return {
    materials: byId(data.materials, (item, id) => typeof item === 'string' ? { name: item, image: materialImage(id) } : item),
    upgrades: {
      ...upgrades,
      recipes: upgrades.recipes.map(row => {
        const entries = [];
        for (let i = 0; i < row.length; i += 2) {
          const key = row[i];
          entries.push([typeof key === 'number' ? materials[key] : key, row[i + 1]]);
        }
        return Object.fromEntries(entries);
      }),
      training: named(operators, upgrades.training, i => byId(table.training[i], j => table.sequences[j].slice())),
      tuning: named(weapons, upgrades.tuning, i => ({ ...table.tuning[i] })),
      baseSkills: tracks(upgrades.baseSkills),
      talents: tracks(upgrades.talents),
    } as Upgrades,
  };
}
