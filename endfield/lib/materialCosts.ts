import { levelCosts, type BuildData, type LevelCost } from './build';

export type { LevelCost };
const keys = ['level', 'weapon', 'nodes', 'basic', 'battle', 'combo', 'ultimate', 'talent1', 'talent2', 'base1', 'base2'] as const;
export type MaterialKey = typeof keys[number];
type Range = { from: number; to: number };
type OptionalKey = 'base1' | 'base2' | 'talent1' | 'talent2';
export type MaterialRanges = Record<Exclude<MaterialKey, OptionalKey>, Range> & Partial<Record<OptionalKey, Range>>;

export function requiredPromotion(data: BuildData, rank: number) {
  return data.upgrades?.rankCaps.filter(cap => cap < rank).length ?? 0;
}

function costs(data: BuildData, operator: string, weapon: string, key: MaterialKey, from: number, to: number) {
  // Dijiang skills and attribute nodes start locked at 0. Combat skills and levels start at 1.
  const base = key === 'base1' || key === 'base2';
  const talent = key === 'talent1' || key === 'talent2';
  const track = talent ? data.upgrades?.talents?.[operator]?.[key] : undefined;
  const offset = track?.min ?? (key === 'nodes' || base ? 0 : 1);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < offset) return null;
  if (key === 'level') return to <= data.operators[operator]?.levels.length ? levelCosts(data, operator, from, to) : null;
  const u = data.upgrades;
  if (!u) return null;
  const items = new Map<string, number>();
  const add = (id: string, amount: number) => {
    if (amount > 0) items.set(id, (items.get(id) ?? 0) + amount);
  };
  const recipe = (index: number) => {
    const row = u.recipes[index];
    if (!row) return false;
    for (const [id, amount] of Object.entries(row)) add(id, amount);
    return true;
  };
  let exp = 0;
  if (key === 'weapon') {
    const tuning = u.tuning[weapon];
    if (!tuning || to > data.weapons[weapon]?.atk.length || to > u.weaponLevels.length + 1) return null;
    let spent = 0, segment = 0;
    for (let lv = from; lv < to; lv++) {
      if (tuning[lv] !== undefined && !recipe(tuning[lv])) return null;
      const [points, gold] = u.weaponLevels[lv - 1];
      exp += points;
      segment += points;
      add('item_gold', gold);
      // Excess at each tuning cap is refunded in 200 EXP units. Reuse those
      // units before opening another Set. The EXP label remains the raw need.
      // https://endfield.wiki.gg/wiki/Weapon
      if (tuning[lv + 1] !== undefined) {
        spent += Math.ceil(segment / u.refundUnit) * u.refundUnit;
        segment = 0;
      }
    }
    add(u.expItemId, Math.ceil((spent + segment) / u.itemExp));
  } else {
    const ids = talent ? track?.recipes : base ? u.baseSkills?.[operator]?.[key]?.recipes : u.training[operator]?.[key];
    if (!ids || to - offset > ids.length) return null;
    for (let i = from - offset; i < to - offset; i++) if (!recipe(ids[i])) return null;
  }
  return Array.from(items, ([id, amount]): LevelCost => ({
    id, ...data.materials[id], amount, ...(id === u.expItemId ? { exp } : {}),
  }));
}

const creditsFirst = (a: LevelCost, b: LevelCost) => Number(b.id === 'item_gold') - Number(a.id === 'item_gold');

export function materialPlan(data: BuildData, operator: string, weapon: string, ranges: MaterialRanges) {
  const groups: { key: MaterialKey; items: LevelCost[] }[] = [];
  const total = new Map<string, LevelCost>();
  const missing: MaterialKey[] = [];
  for (const key of keys) {
    const range = ranges[key];
    if (!range) continue;
    const { from, to } = range;
    if (to <= from) continue;
    const items = costs(data, operator, weapon, key, from, to);
    if (!items?.length || items.some(item => !item.name || !item.image)) {
      missing.push(key);
      continue;
    }
    items.sort(creditsFirst);
    groups.push({ key, items });
    for (const item of items) {
      const previous = total.get(item.id);
      if (!previous) total.set(item.id, { ...item });
      else {
        previous.amount += item.amount;
        if (item.exp) previous.exp = (previous.exp ?? 0) + item.exp;
      }
    }
  }
  return { groups, total: [...total.values()].sort(creditsFirst), missing };
}
