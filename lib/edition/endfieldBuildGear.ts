import type { BuildData, Gear, GearStat } from '@/endfield/lib/build';
import { dictionary } from './endfieldBuildPage';

type SetKey = number | string | [idStem: string, set: string];
type Piece = [tier: string, set: SetKey, part: number, level: number, def: number];
const image = (id: string) => `/endfield/gear/${id}.webp`;

/** A group of related gear shares the ID prefix and basic stats. Some
 * IDs use a different set name, and individual items may have no set. */
export function packGear({ gear, sets }: BuildData) {
  const pieces = dictionary<Piece>();
  const parts = dictionary<[type: string, part: string]>();
  const stats = dictionary<[id: string, index: number, name: string, percent: boolean]>();
  const rolls = dictionary<number[]>();
  const setIds = new Map(sets.map((set, i) => [set.id, i]));
  const rows = gear.map(row => {
    const setIndex = setIds.get(row.set);
    const prefix = setIndex === undefined ? '' : sets[setIndex].name;
    const name = prefix && row.name.startsWith(prefix) ? [row.name.slice(prefix.length)] : row.name;
    const lines = row.stats.map(stat => [
      stats.index([stat.id, stat.index, stat.name, stat.percent]), rolls.index(stat.values),
    ]);
    const base = { ...row, name, image: row.image === image(row.id) ? 0 : row.image, stats: lines };
    const match = /^item_equip_t(\d+)_(.+)_(body|hand|edc)_(\d\d)$/.exec(row.id);
    if (!match) return base;
    const [, tier, stem, part, serial] = match;
    const key: SetKey = stem === row.set && setIndex !== undefined ? setIndex : row.set ? [stem, row.set] : stem;
    const piece = pieces.index([tier, key, parts.index([row.type, part]), row.level, row.def]);
    // The last two decimal digits identify the piece within its group.
    return { ...base, id: piece * 100 + Number(serial), type: 0, set: 0, level: 0, def: 0 };
  });
  // A stat and a roll sequence are two independent indices. Use the actual
  // number of roll sequences rather than assuming a limit for future gear.
  return {
    gear: rows.map(row => ({ ...row, stats: row.stats.map(([stat, roll]) => stat * rolls.values.length + roll) })),
    equipment: { pieces: pieces.values, parts: parts.values, stats: stats.values, rolls: rolls.values },
  };
}

type PackedGear = ReturnType<typeof packGear>;

export function restoreGear(rows: PackedGear['gear'], sets: { id: string; name: string }[], table: PackedGear['equipment']): Gear[] {
  const { pieces, parts, stats, rolls } = table;
  const names = new Map(sets.map(set => [set.id, set.name]));
  function line(index: number): GearStat {
    const [id, position, name, percent] = stats[Math.floor(index / rolls.length)];
    return { id, index: position, name, percent, values: rolls[index % rolls.length].slice() };
  }
  return rows.map(row => {
    let { id, type, set, level, def } = row;
    if (typeof id === 'number') {
      const [tier, key, part, required, defense] = pieces[Math.floor(id / 100)];
      const [slot, suffix] = parts[part];
      set = typeof key === 'number' ? sets[key].id : Array.isArray(key) ? key[1] : '';
      const stem = typeof key === 'number' ? set : Array.isArray(key) ? key[0] : key;
      id = `item_equip_t${tier}_${stem}_${suffix}_${String(id % 100).padStart(2, '0')}`;
      type = slot;
      level = required;
      def = defense;
    }
    return {
      ...row, id, type, set, level, def,
      image: row.image === 0 ? image(id) : row.image,
      name: Array.isArray(row.name) ? names.get(String(set))! + row.name[0] : row.name,
      stats: row.stats.map(line),
    } as Gear;
  });
}
