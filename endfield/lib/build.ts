import type { EndfieldSkillKind } from '@/lib/tier-list/endfieldPreview';

// Projected from Endfield tables by the data importer. Percentages are in display points (7 = 7%).
export interface GearStat { index: number; id: string; name: string; percent: boolean; values: number[] }
export interface Gear {
  id: string; name: string; type: string; rarity: number; image: string; level: number;
  def: number; set: string; stats: GearStat[];
}
export interface GearSet { id: string; name: string; description: string; count: number; bonuses: Record<string, number> }
export interface BuildEffect { name: string; description: string }
interface AttributeBonus { id: number; value: number; type: number }
export interface BuildOperator {
  primary: string; secondary: string; weaponType: string;
  // Level 1 at index 0. Columns: HP, ATK, Strength, Agility, Intellect, Will.
  levels: number[][];
  potentials: (BuildEffect & { attrs: AttributeBonus[] })[];
  nodes?: AttributeBonus[][];
  // Promotion costs keyed by level cap, then by item id.
  promotions: Record<string, Record<string, number>>;
}
export interface BuildWeapon {
  type: string;
  atk: number[];
  skills: { name: string; tag: string; descriptions: string[]; values: number[] }[];
}
interface UpgradeTrack {
  name: string; ranks: string[]; image: string; promotions: number[]; recipes: number[];
}
export interface BuildData {
  gear: Gear[];
  sets: GearSet[];
  operators: Record<string, BuildOperator>;
  weapons: Record<string, BuildWeapon>;
  essences: { id: string; name: string; slot: number }[]; // tagId, slot 0/1/2
  upgrades?: {
    // Recipe indices are scoped to one snapshot. Never persist them in a loadout.
    recipes: Record<string, number>[];
    training: Record<string, Record<'nodes' | 'basic' | 'battle' | 'combo' | 'ultimate', number[]>>;
    baseSkills?: Record<string, Record<'base1' | 'base2', UpgradeTrack>>;
    talents?: Record<string, Record<'talent1' | 'talent2', UpgradeTrack & { min: number }>>;
    rankCaps: number[];
    weaponLevels: [exp: number, gold: number][];
    tuning: Record<string, Record<string, number>>;
    expItemId: string; itemExp: number; refundUnit: number;
  };
  materials: Record<string, { name: string; image: string }>;
  costs: Record<string, number>[]; // index 0 = Lv 1 to 2 by item id, split EXP into two item ids
}

// Each rank carries just its values. The importer verifies that metric names and order stay fixed.
export interface BuildSkill {
  id: string; name: string; kind: EndfieldSkillKind; icon: boolean;
  metrics: string[]; ranks: string[][];
}
export function skillRank(skill: BuildSkill, level: number) {
  const row = skill.ranks[level - 1] ?? [];
  return { stats: row.map((value, i) => ({ name: skill.metrics[i], value })) };
}

export interface Build {
  operator: string; level: number; potential: number; nodes: number;
  skillRanks: number[]; // Basic, battle, combo, ultimate
  weapon: string; weaponLevel: number; weaponPotential: number;
  gear: { id: string; artifice: number[] }[];
  essence: { id: string; etching: number }[];
}

export function createBuild(operator: string): Build {
  return {
    operator, level: 90, potential: 0, nodes: 0, skillRanks: [1, 1, 1, 1],
    weapon: '', weaponLevel: 90, weaponPotential: 0,
    gear: Array.from({ length: 4 }, () => ({ id: '', artifice: [0, 0, 0] })),
    essence: Array.from({ length: 3 }, () => ({ id: '', etching: 1 })),
  };
}

export const gearSlots = ['Armor', 'Gloves', 'Kit', 'Kit'] as const;
const bounded = (n: number, max: number, min = 0) => Number.isFinite(n) ? Math.max(min, Math.min(Math.floor(n), max)) : min;
export const promotionStage = (level: number) => [20, 40, 60, 80].filter(cap => level > cap).length;

// WeaponBreakThroughTemplateTable and WeaponTalentTemplateTable, through tuning stage 4.
// At the cap itself the item is assumed not yet tuned to the next stage.
const standardRanks = [
  [[1, 3], [1, 3]], [[2, 5], [1, 4]], [[2, 6], [2, 6]], [[3, 8], [2, 7]], [[3, 9], [3, 9]],
];
const threeStarRanks = [[1, 3], [2, 5], [3, 6], [4, 8], [5, 9]];

export function weaponRanks(weapon: BuildWeapon, build: Build) {
  const stage = promotionStage(build.weaponLevel);
  const potential = bounded(build.weaponPotential, 5);
  return weapon.skills.map(({ tag }, index) => {
    // On 3-star weapons slot two is absent, the last skill is still the passive.
    const passive = index === weapon.skills.length - 1;
    const [base, cap] = passive ? [1 + potential, 4 + potential] :
      weapon.skills.length === 2 ? threeStarRanks[stage] : standardRanks[stage][index];
    const line = build.essence[passive ? 2 : index];
    const extra = line?.id === tag && tag ? bounded(line.etching, passive ? 3 : 6) : 0;
    return Math.min(cap, base + extra);
  });
}

export interface LevelCost { id: string; name: string; image: string; amount: number; exp?: number }
export function levelCosts(data: BuildData, operator: string, from: number, to: number): LevelCost[] {
  const op = data.operators[operator];
  if (!op) return [];
  const totals = new Map<string, number>();
  const add = (items: Record<string, number>) => {
    for (const [id, count] of Object.entries(items)) if (count > 0) totals.set(id, (totals.get(id) ?? 0) + count);
  };
  const target = bounded(to, op.levels.length, 1);
  const records = new Map<string, number>();
  // EXP overflow is lost on hitting a promotion cap. Record equivalents must be
  // rounded up per segment even when both segments draw from the same pool.
  // https://endfield.wiki.gg/wiki/Operator
  let remaining = 0;
  for (let level = bounded(from, target, 1); level < target; level++) {
    const cost = data.costs[level - 1];
    add(cost);
    const expId = Object.keys(cost).find(id => id.startsWith('item_expcard_'));
    if (expId) {
      remaining += cost[expId];
      if (op.promotions[level + 1] || level + 1 === target) {
        records.set(expId, (records.get(expId) ?? 0) + Math.ceil(remaining / 10_000));
        remaining = 0;
      }
    }
    if (op.promotions[level]) add(op.promotions[level]);
  }
  return Array.from(totals, ([id, points]) => ({
    id, ...data.materials[id],
    amount: records.get(id) ?? points, ...(records.has(id) ? { exp: points } : {}),
  }));
}

const attributes = ['Strength', 'Agility', 'Intellect', 'Will'];
const critical = 'Critical Rate';
const intensity = 'Arts Intensity';
const ultimate = 'Ultimate Gain Efficiency';
const treatment = 'Treatment Bonus';
const arts = ['Heat', 'Electric', 'Cryo', 'Nature'].map(element => element + ' DMG Bonus');
const skills = ['Battle Skill', 'Combo Skill', 'Ultimate'].map(skill => skill + ' DMG Bonus');
const physical = 'Physical DMG Bonus';
const basic = 'Basic Attack DMG Bonus';
const nonPercent = new Set(['ATK', 'HP', 'DEF', ...attributes, intensity]);
const gearBonuses: Record<string, string[]> = {
  UltimateSpGainScalar: [ultimate], PhysicalAndSpellInflictionEnhance: [intensity],
  PhysicalDamageIncrease: [physical], CriticalRate: [critical], HealOutputIncrease: [treatment],
  DamageToBrokenUnitIncrease: ['DMG vs. Staggered Bonus'], NormalSkillDamageIncrease: [skills[0]],
  ComboSkillDamageIncrease: [skills[1]], UltimateSkillDamageIncrease: [skills[2]],
  FireAndNaturalDamageIncrease: [arts[0], arts[3]], CrystAndPulseDamageIncrease: [arts[1], arts[2]],
  SpellDamageIncrease: arts, AllSkillDamageIncrease: skills, NormalAttackDamageIncrease: [basic],
};
const attributeNames: Record<number, string> = {
  1: 'HP', 3: 'DEF', 9: critical, 17: basic, 29: treatment, 32: skills[0], 39: 'Strength',
  40: 'Agility', 41: 'Intellect', 42: 'Will', 50: physical, 52: arts[1], 53: arts[2], 54: arts[3], 87: intensity,
};
const statTags: Record<string, string[]> = {
  attr_str: ['Strength'], attr_agi: ['Agility'], attr_wisd: ['Intellect'], attr_will: ['Will'],
  attr_atk: ['ATK%'], attr_hp: ['HP%'], attr_usp: [ultimate], attr_physpell: [intensity],
  attr_crirate: [critical], attr_heal: [treatment], attr_firedam: [arts[0]], attr_pulsedam: [arts[1]],
  attr_icedam: [arts[2]], attr_naturaldam: [arts[3]], attr_phydam: [physical], attr_magicdam: arts,
};

// Only the unconditional opening clause of a named passive is eligible. A modifier
// after "When", "While", a skill trigger etc. stays in the skill details.
const passiveStats: Record<string, string[]> = {
  'physical dmg': [physical], 'nature dmg': [arts[3]], 'heat dmg': [arts[0]], 'electric dmg': [arts[1]],
  'cryo dmg': [arts[2]], 'arts dmg': arts, 'skill dmg': skills, 'battle skill dmg': [skills[0]],
  'combo skill dmg': [skills[1]], 'ultimate dmg': [skills[2]], 'critical rate': [critical],
  'arts intensity': [intensity], 'max hp': ['HP%'], 'treatment efficiency': [treatment],
  'ultimate gain efficiency': [ultimate], 'shield applied': ['Shield Applied'],
};

class Bonuses {
  private values: Record<string, number> = {};
  private incoming = 1;
  constructor(private op: BuildOperator) {}

  private add(names: string[], amount: number) {
    for (const name of names) this.values[name] = (this.values[name] ?? 0) + amount;
  }

  attribute({ id, value, type }: AttributeBonus) {
    const name = attributeNames[id];
    if (!name) return;
    if (type === 6) this.add([name + '%'], value * 100);
    else if (type === 5) this.add([name], nonPercent.has(name) ? value : value * 100);
  }

  gear(piece: Gear, artifice: number[]) {
    this.add(['DEF'], piece.def);
    const names: Record<string, string> = {
      Str: 'Strength', Agi: 'Agility', Wisd: 'Intellect', Will: 'Will',
      Main: this.op.primary, Sub: this.op.secondary, MaxHp: 'HP', Atk: 'ATK',
    };
    piece.stats.forEach(({ id, name, values, percent }, index) => {
      const value = values[bounded(artifice[index], values.length - 1)];
      if (id === 'AllDamageTakenScalar') this.incoming *= 1 - value / 100;
      else if (names[id]) this.add([names[id] + (percent ? '%' : '')], value);
      else this.add(gearBonuses[id] ?? [name], value);
    });
  }

  weapon(tag: string, description: string, raw: number) {
    if (tag === 'attr_main') return this.add([this.op.primary], raw);
    const match = /^([A-Za-z ]+?)\s*\+[\d.]+(%?)/.exec(description);
    const name = match?.[1].toLowerCase().replace(/ dealt$/, '');
    let names = statTags[tag];
    if (name && !names) {
      if (name === 'main attribute') names = [this.op.primary + '%'];
      else if (name === 'secondary attribute') names = [this.op.secondary + '%'];
      else if (name === 'atk') names = [match?.[2] ? 'ATK%' : 'ATK'];
      else names = passiveStats[name];
    }
    if (names) this.add(names, nonPercent.has(names[0]) ? raw : raw * 100);
  }

  set({ id, bonuses: b }: GearSet) {
    // A set may also have a triggered effect with the very same key (ATK on crit, e.g.).
    // Whitelist the permanent part of each set, never every number on the blackboard.
    switch (id) {
      case 'suit_agi01': return this.add(['Agility'], b.agi_up);
      case 'suit_str01': return this.add(['Strength'], b.str_up);
      case 'suit_will01': return this.add(['Will'], b.will_up);
      case 'suit_wisd01': return this.add(['Intellect'], b.wisd_up);
      case 'suit_atb01': case 'suit_combo_cd01':
        return this.add(['Combo Skill Cooldown Reduction'], (1 - b.comboskill_cooldown) * 100);
      case 'suit_burst01': return this.add(skills, b.skill_dmg_up * 100);
      case 'suit_atk01': return this.add(skills, b.dmg_up * 100);
      case 'suit_atk02': case 'suit_attri01': case 'suit_crush_fracture': case 'suit_expend_spell01': case 'suit_poise01':
        return this.add(['ATK%'], b.atk_up * 100);
      case 'suit_generaltype':
        this.incoming *= b.dmg_taken_down;
        this.add(['All DMG Bonus'], b.dmg_up * 100);
        return this.add([ultimate], b.ultimate_gain_up * 100);
      case 'suit_spellburst': return this.add(arts, b.spell_dmg_up * 100);
      case 'suit_usp01': return this.add([ultimate], b.ultimate_gain_up * 100);
      case 'suit_criti01': return this.add([critical], b.crit_up * 100);
      case 'suit_phy01': return this.add(['Stagger Efficiency Bonus'], b.poise_up * 100);
      case 'suit_fire_natr01': case 'suit_pulse_cryst01': return this.add([intensity], b.phy_spell_up);
      case 'suit_heal01': return this.add([treatment], b.heal_up * 100);
      case 'suit_stragi01': case 'suit_wisdwill01': case 'suit_usp02': return this.add(['HP'], b.hp_up);
    }
  }

  // BattleConst, CharacterTable and AttributeMetaTable. Retain fractional attributes
  // until presentation. https://endfield.wiki.gg/wiki/Attribute
  totals(level: number, weaponAtk: number) {
    const [hp, atk, ...base] = this.op.levels[level - 1];
    const val = (name: string) => this.values[name] ?? 0;
    const multiplier = (name: string) => 1 + val(name + '%') / 100;
    const attrs = Object.fromEntries(attributes.map((name, i) => [name, (base[i] + val(name)) * multiplier(name)]));
    const attributeAtk = 1 + attrs[this.op.primary] * .005 + attrs[this.op.secondary] * .002;
    const resistance = (n: number) => Math.min(90, 100 - 100 / (1 + n * .001));
    const stats: Record<string, number> = {
      ATK: ((atk + weaponAtk) * multiplier('ATK') + val('ATK')) * attributeAtk,
      HP: (hp + attrs.Strength * 5) * multiplier('HP') + val('HP'),
      DEF: val('DEF'), [critical]: 5 + val(critical), 'Critical DMG': 50,
      [intensity]: val(intensity), [ultimate]: 100 + val(ultimate), ...attrs,
      'Physical Resistance': resistance(attrs.Agility), 'Arts Resistance': resistance(attrs.Intellect),
      'Treatment Received Bonus': attrs.Will * .1, 'Final DMG Reduction': 100 - 100 * this.incoming / (1 + val('DEF') / 100),
    };
    for (const [name, value] of Object.entries(this.values)) {
      if (!(name in stats) && !name.endsWith('%')) stats[name] = value;
    }
    return stats;
  }
}

export interface BuildResult {
  stats: { name: string; value: number; base: number; percent: boolean }[];
  sets: (BuildEffect & { id: string; count: number; required: number })[];
  effects: BuildEffect[];
  skills: (BuildEffect & { rank: number })[];
}

export function calculateBuild(data: BuildData, build: Build): BuildResult {
  const result: BuildResult = { stats: [], sets: [], effects: [], skills: [] };
  const op = data.operators[build.operator];
  if (!op) return result;
  const level = bounded(build.level, op.levels.length, 1);
  const bonus = new Bonuses(op);
  const base = bonus.totals(level, 0);
  for (const node of op.nodes?.slice(0, bounded(build.nodes, promotionStage(level))) ?? []) {
    for (const attr of node) bonus.attribute(attr);
  }
  for (const potential of op.potentials.slice(0, bounded(build.potential, 5))) {
    result.effects.push({ name: potential.name, description: potential.description });
    for (const attr of potential.attrs) bonus.attribute(attr);
  }

  const counts = new Map<string, number>();
  gearSlots.forEach((type, index) => {
    const slot = build.gear[index];
    if (!slot?.id) return;
    const piece = data.gear.find(item => item.id === slot.id);
    if (!piece || piece.type !== type || piece.level > level) return;
    bonus.gear(piece, slot.artifice);
    if (piece.set) counts.set(piece.set, (counts.get(piece.set) ?? 0) + 1);
  });
  for (const set of data.sets) {
    const count = counts.get(set.id);
    if (!count) continue;
    result.sets.push({ id: set.id, name: set.name, description: set.description, count, required: set.count });
    if (count >= set.count) bonus.set(set);
  }

  const weapon = data.weapons[build.weapon];
  let weaponAtk = 0;
  if (weapon?.type === op.weaponType) {
    weaponAtk = weapon.atk[bounded(build.weaponLevel, weapon.atk.length, 1) - 1];
    const ranks = weaponRanks(weapon, build);
    weapon.skills.forEach((skill, i) => {
      const rank = ranks[i];
      const description = skill.descriptions[rank - 1];
      bonus.weapon(skill.tag, description, skill.values[rank - 1]);
      result.skills.push({ name: skill.name, rank, description });
    });
  }
  result.stats = Object.entries(bonus.totals(level, weaponAtk)).map(([name, value]) => ({
    name, value, base: base[name] ?? 0, percent: !nonPercent.has(name),
  }));
  return result;
}
