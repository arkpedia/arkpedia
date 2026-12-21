import { applies, board, effectSummary, modifiedStats } from '@/lib/ccb/modifiers';
import type { Contract } from '@/lib/ccb/types';
import type { Difficulty, EnemyStats, Stage, StageBook, StageEnemy, Variant } from './stageTypes';

// The grade rules are the EN roguelike_topic_table entries. The strength columns,
// stacking and low-grade exceptions are documented under Difficulty levels on
// arknights.wiki.gg/wiki/IS2 through /IS6 and 追加条件 and 敌人难度 on each PRTS
// theme page. Strength starts on floor 1. A passage inherits its entry depth.
const fixedEchoes = new Set([
  'enemy_1196_msfyin_2', 'enemy_1198_msfshu_2', 'enemy_1200_msfjin_2',
  'enemy_1202_msfzhi_2', 'enemy_1208_msfji_2', 'enemy_1210_msfden_2',
]);

const triggerNames: Record<string, string> = {
  copper_b: 'Coin effect', copper_r: 'Coin effect', copper_d: 'Coin effect',
  bossrelic: 'Relic', totem1: 'Foldartal', hidden_window: 'Window', hidden_door: 'Door',
  box_1: 'Box 1', box_3: 'Box 3', hard_amiya: 'Alternate phase', normal_amiya: 'Standard phase',
  shadow: 'Shadow', extra: 'Extra wave',
};

// The archive retains all versions. These are the encounter pools for a given
// run, including special nodes that draw from different floors than their depth.
export function minDifficulty(stage: Stage) {
  return /^ro3_b_[4-7]_b$/.test(stage.id) ? 12 : undefined;
}

export function stagesForFloor(book: StageBook, floor: string, depth: number, difficulty: number) {
  return book.stages.filter(stage => {
    if (!stage.floors.includes(floor) || difficulty < (minDifficulty(stage) ?? -1)) return false;
    if (stage.kind !== 'Operation') return true;
    const home = Number(stage.floors[0]);
    if (floor === 'Bosky') return home === depth || (depth === 1 && home === 2) || (depth === 6 && home === 5);
    if (floor === 'Fragment') return home === depth || home === (depth === 6 ? 5 : depth + 1);
    return true;
  });
}

export function hasOpeningBonus(book: StageBook, difficulty: number) {
  return (book.season === 2 && difficulty >= 14) || (book.season === 3 && difficulty >= 18);
}

type Spawn = StageEnemy & { reinforcement?: { level: number; count: number } };

export function hasEmergency(variant: Variant) {
  return !!(variant.emergency || variant.emergencyRender);
}

function unlockLevel(season: number, row: StageEnemy) {
  if (row.gate === 'reforge' && season === 2) return 12;
  if (row.gate === 'extra_enemy' && season === 6) return 18;
}

// The archive sometimes has multiple internal records with the same display
// name. Number them in stage order so comparisons and details stay aligned.
export function entryNumber(stage: Stage, row: StageEnemy) {
  const ids = new Set<string>();
  for (const variant of stage.variants) {
    for (const item of variant.enemies) if (item.name === row.name) ids.add(item.id);
  }
  if (ids.size > 1) return [...ids].indexOf(row.id) + 1;
}

function roster(variant: Variant, season: number, level: number, emergency: boolean) {
  const rows: Spawn[] = [];
  for (const row of variant.enemies) {
    if (row.form && row.form !== (emergency ? 'emergency' : 'normal')) continue;
    let condition = row.condition;
    const unlock = unlockLevel(season, row);
    if (unlock && level < unlock) continue;
    if (!unlock && row.gate) {
      condition = [triggerNames[row.gate] ?? 'Stage trigger', condition].filter(Boolean).join(' · ');
    }
    // If the chosen grade makes a reinforcement certain, fold it into that
    // enemy's ordinary count. Never add optional waves to a guaranteed total.
    const same = !condition && rows.find(r => !r.condition && r.id === row.id);
    const current: Spawn = same || { ...row, condition };
    if (same) same.count += row.count;
    else rows.push(current);
    if (unlock) current.reinforcement = { level: unlock, count: row.count };
  }
  return rows.sort((a, b) => Number(!!a.condition) - Number(!!b.condition));
}

// Keep the trigger in the identity. For example Duck Lord can appear both via
// a coin effect and via a random draw. These are separate opportunities.
export function spawnKey(row: Spawn) {
  return JSON.stringify([row.id, row.condition, row.condition && row.gate]);
}

export function compareVariants(stage: Stage, season: number, difficulty: number, emergency: boolean) {
  const indexed = (variant: Variant) => new Map(roster(variant, season, difficulty, emergency && hasEmergency(variant))
    .map(row => [spawnKey(row), row]));
  const original = indexed(stage.variants[0]);
  return stage.variants.slice(1).map(variant => {
    const other = indexed(variant);
    const keys = new Set([...other.keys(), ...original.keys()]);
    const changes = [];
    for (const key of keys) {
      const before = original.get(key)?.count ?? 0;
      const after = other.get(key)?.count ?? 0;
      if (before !== after) changes.push({ enemy: other.get(key) ?? original.get(key)!, before, after });
    }
    changes.sort((a, b) => Number(!!a.enemy.condition) - Number(!!b.enemy.condition));
    return { variant, changes };
  });
}

function strength(season: number, tier: Difficulty, depth: number, stage: Stage) {
  const level = tier.level;
  // Newer books carry a grade's own multipliers; IS5 and IS6 predate that.
  const legacyHp = (season === 5 ? [0.8, 0.85, 0.9][level] : season === 6 ? [0.8, 0.9][level] : 1) ?? 1;
  const startHp = tier.hpScale ?? legacyHp;
  const startAtk = tier.atkScale ?? (season === 6 ? legacyHp : 1);
  const remnant = stage.kind === 'Turmoil' && level < 7;
  const hp = (1 + tier.hpPerFloor / 100) ** depth * startHp * (remnant ? 0.5 : 1);
  const atk = (1 + tier.atkPerFloor / 100) ** depth * startAtk * (remnant ? 0.75 : 1);
  const factors = [];
  if (startHp !== 1) factors.push(`${tier.name} · HP ×${startHp}` + (startAtk === 1 ? '' : ` · ATK ×${startAtk}`));
  if (remnant) factors.push('Remnant · HP ×0.5 · ATK ×0.75');
  if (tier.hpPerFloor || tier.atkPerFloor) {
    const growth = tier.hpPerFloor === tier.atkPerFloor ? `HP and ATK +${tier.hpPerFloor}%`
      : `HP +${tier.hpPerFloor}% · ATK +${tier.atkPerFloor}%`;
    factors.push(`Each floor · ${growth}` + (depth === 1 ? '' : ` (compounded over ${depth} floors)`));
  }
  return { hp, atk, factors };
}

type GradeChange = Partial<Record<'hp' | 'atk' | 'def' | 'res' | 'aspd' | 'move_speed' | 'taken', number>>;

// Only RES and ASPD use flat points here. Damage taken scales incoming damage,
// independently of DEF and RES. Record the source as we apply it so inherited
// grades, rank restrictions and replacements are visible for this enemy.
function gradeStats(row: StageEnemy, book: StageBook, tier: Difficulty, scale: ReturnType<typeof strength>,
  emergencyOrBoss: boolean, opening: boolean, applied: Set<string>, factors: string[]) {
  const { season } = book;
  const d = tier.level;
  const result = { ...row.base };
  const id = row.id.split('#')[0];
  const boss = row.rank === 'Boss', elite = row.rank === 'Elite', strong = boss || elite;
  function adjust(source: number | string, changes: GradeChange, scope = '') {
    const parts = [];
    for (const stat of Object.keys(changes) as (keyof GradeChange)[]) {
      const n = changes[stat]!;
      const flat = stat === 'res' || stat === 'aspd';
      if (n === (flat ? 0 : 1)) continue;
      if (stat === 'taken') {
        result.physicalTaken *= n;
        result.artsTaken *= n;
      } else {
        if (result[stat] == null) continue;
        if (flat) result[stat] += n;
        else result[stat] *= n;
      }
      const label = stat === 'taken' ? 'Physical and Arts damage taken' : stat === 'move_speed' ? 'Speed' : stat.toUpperCase();
      const delta = flat ? n : Math.round((n - 1) * 100);
      parts.push(`${label} ${delta > 0 ? '+' : '−'}${Math.abs(delta)}${flat ? '' : '%'}`);
    }
    if (!parts.length) return;
    const name = typeof source === 'string' ? source
      : book.difficulties.find(item => item.level === source)?.name ?? `Difficulty ${source}`;
    const line = [name, scope, ...parts].filter(Boolean).join(' · ');
    applied.add(line);
    factors.push(line);
  }
  if ((season === 5 && fixedEchoes.has(id)) || (season === 6 && id === 'enemy_10062_cjblon')) {
    if (scale.factors.length) {
      const exception = `${row.name} ignores floor strength.`;
      applied.add(exception);
      factors.push(exception);
    }
  } else {
    if (result.hp != null) result.hp *= scale.hp;
    if (result.atk != null) result.atk *= scale.atk;
    factors.push(...scale.factors);
    for (const factor of scale.factors) applied.add(factor);
  }

  const strongOnly = 'Elite and Leader';
  if (strong && opening) adjust('First 20s after spawn', { atk: 1.3, taken: .5 }, strongOnly);
  if (season === 2) {
    if (d >= 5 && strong) adjust(5, { hp: 1.2 }, strongOnly);
    if (d >= 10 && emergencyOrBoss) adjust(10, { hp: 1.15, atk: 1.15 }, 'Emergency or Dreadful Foe');
  }
  if (season === 3) {
    if (d >= 3) adjust(3, { res: 10 });
    if (d >= 5 && boss) adjust(5, { atk: 1.15, def: 1.15 }, 'Leader');
    if (d >= 7) adjust(7, { move_speed: 1.15 });
    if (d >= 9) adjust(9, { aspd: 15 });
    if (d >= 11 && strong) adjust(11, { hp: 1.2 }, strongOnly);
    if (d >= 12) adjust(12, { res: 10 });
    if (d >= 15 && strong) adjust(15, { atk: 1.2, def: 1.2, hp: 1.2 }, strongOnly);
  }
  if (season === 4) {
    // Braving Nature adds matching percentage tiers before multiplying.
    const bonus = (threshold: number, amount: number) => d >= threshold ? amount : 0;
    adjust(d, {
      hp: 1 + bonus(5, .05) + bonus(14, .05) + bonus(15, .1),
      atk: 1 + bonus(5, .05) + bonus(10, .1) + bonus(15, .1) + (elite ? bonus(4, .1) : 0),
      def: 1 + bonus(7, .1) + bonus(14, .05) + bonus(15, .1),
      taken: 1 - bonus(8, .05) - (boss ? bonus(11, .05) : 0) - (strong ? bonus(13, .05) : 0),
    }, row.rank);
  }
  if (season === 5) {
    // The EN rule calls Spike of Lament "Spike of Weeping". The other
    // target is trap_760_skztzs (Spines of Epoch), not Mark of Epoch.
    const spike = id === 'enemy_2073_skzrck' && d >= 3;
    const theresis = id === 'enemy_2081_skztxs';
    const sarcophagus = id === 'enemy_2083_skzhg';
    const special = (d >= 14 && theresis ? .5 : 0) + (d >= 15 && sarcophagus ? 1 : 0);
    if (spike && d >= 4 && strong) {
      // Same-stat grade bonuses add before multiplying by floor strength.
      adjust('Facing Souls 3 (+20%) + Facing Souls 4 (+20%)', { hp: 1.4 }, row.name);
    } else if (spike) adjust(3, { hp: 1.2 }, row.name);
    else if (special) adjust(d, { hp: 1 + (strong ? .2 : 0) + special }, row.name);
    else if (d >= 4 && strong) adjust(4, { hp: 1.2 }, strongOnly);
    if (d >= 7 && strong) adjust(7, { atk: 1.1 }, strongOnly);
    if (d >= 10 && strong) adjust(10, { taken: .9 }, strongOnly);
  }
  if (season === 6) {
    const talisman = id === 'enemy_2101_dyspll' || id === 'enemy_2121_dyspl2';
    if (d >= 4) adjust(4, { hp: talisman ? 1.5 : 1.4 }, talisman ? row.name : '');
    if (d >= 14 && boss) adjust(14, { taken: .8 }, 'Leader');
    else if (d >= 5) adjust(5, { taken: .9 }, d >= 14 ? 'Non-Leaders' : '');
    if (d >= 8 && strong) adjust(8, { def: 1.2, hp: 1.2 }, strongOnly);
    if (d >= 11) adjust(11, { atk: 1.2 });
    if (d >= 14 && id.startsWith('enemy_2119_dyshhj')) adjust(14, { atk: 1.5 }, row.name);
    if (d >= 16) {
      adjust(16, { aspd: 20 });
      if (id === 'enemy_2123_dyjsww') adjust(16, { hp: 2 }, row.name);
      if (id === 'enemy_2124_dyjsfg') adjust(16, { atk: 2 }, row.name);
    }
    if (d >= 17 && boss) adjust(17, { atk: 1.2 }, 'Leader');
    if (d >= 17 && ['enemy_2130_dyswrd', 'enemy_2131_dyfire'].includes(id)) adjust(17, { atk: 2 }, row.name);
  }
  return result;
}

function runStats(stats: EnemyStats, row: StageEnemy, contracts: Contract[], factors: string[]): EnemyStats {
  const subject = { side: 'enemy', id: row.id.split('#')[0] } as const;
  // MASS_LEVEL has no lower bound (PRTS 数值范围, ID 23). Keep it outside
  // the shared sheet helper, which clamps ordinary combat values to zero.
  let weight = stats.weight ?? null;
  const scoped = contracts.map(contract => ({
    ...contract, effects: contract.effects.filter(({ selector }) => !Array.isArray(selector.enemyRanks)
      || selector.enemyRanks.includes(row.rank.toUpperCase())),
  }));
  for (const contract of scoped) {
    for (const effect of contract.effects) {
      if (!applies(effect, subject)) continue;
      if (effect.key === 'enemy_weight_add') {
        const delta = board(effect).value;
        if (weight == null || typeof delta !== 'number') continue;
        weight += delta;
      }
      const summary = effectSummary(effect, { [subject.id]: row.name });
      if (summary) factors.push(contract.name + ' · ' + summary.split(': ').at(-1));
    }
  }
  // Compute the interval once, after applying all ASPD sources (including runes).
  const { move_speed, attack_interval, hp, atk, def, res, physicalTaken, artsTaken } = stats;
  const result = modifiedStats({ hp, atk, def, res, physicalTaken, artsTaken, aspd: stats.aspd, moveSpeed: move_speed }, scoped, subject);
  // PRTS 数值范围, IDs 0, 3 and 6. A stationary spawn stays stationary.
  if (result.hp != null && result.hp < 1) {
    result.hp = 1;
    factors.push('Minimum HP · 1');
  }
  if (result.res != null && result.res > 100) {
    result.res = 100;
    factors.push('Maximum RES · 100');
  }
  if (move_speed && result.moveSpeed != null && result.moveSpeed < .1) {
    result.moveSpeed = .1;
    factors.push('Minimum speed · 0.1');
  }
  const aspd = result.aspd === null ? null : Math.min(600, Math.max(10, result.aspd));
  return {
    hp: result.hp, atk: result.atk, def: result.def, res: result.res, move_speed: result.moveSpeed, weight, aspd,
    physicalTaken: result.physicalTaken ?? 100, artsTaken: result.artsTaken ?? 100,
    attack_interval: attack_interval != null && aspd ? attack_interval * (row.base.aspd ?? 100) / aspd : attack_interval,
  };
}

export function enemyStats(book: StageBook, stage: Stage, variant: Variant, difficulty: number,
  floor: number, emergency: boolean, contracts: Contract[] = [], opening = false) {
  const { season } = book;
  const tier = book.difficulties.find(item => item.level === difficulty) ?? book.difficulties[0];
  const level = tier.level, depth = Math.min(7, Math.max(1, Math.trunc(floor) || 1));
  const hard = emergency && hasEmergency(variant);
  const rules = (variant.runes ?? []).filter(rule => rule.mode === 'all' || rule.mode === (hard ? 'emergency' : 'normal'));
  const applied = new Set<string>();
  const notes: string[] = [];
  const scale = strength(season, tier, depth, stage);
  if (level < (minDifficulty(stage) ?? -1)) notes.push('This Dreadful Foe is only available at Braving Nature 12 or higher.');
  const duringOpening = opening && hasOpeningBonus(book, level);
  if (!duringOpening && hasOpeningBonus(book, level)) {
    notes.push('The first 20 seconds of Elite and Leader bonuses are excluded from steady stats.');
  }
  if (season === 5 && level >= 14) notes.push('Mark of Epoch damage reduction depends on enemy position.');
  if (season === 6 && level >= 13) notes.push('Statuegeist, Xia and boss skills depend on the encounter and are not simulated.');
  if (hard) notes.push('Emergency skills, tile and deployment changes are shown by the stage condition only.');
  const enemies = roster(variant, season, level, hard).map(row => {
    const factors: string[] = [];
    const modified = gradeStats(row, book, tier, scale, hard || stage.kind === 'Dreadful Foe', duringOpening, applied, factors);
    for (const rune of rules) {
      if (rune.targets && !rune.targets.includes(row.id) && !rune.targets.includes(row.id.split('#')[0])) continue;
      const target = rune.targets ? row.name : 'All enemies';
      const parts = [];
      for (const stat of Object.keys(rune.values) as (keyof EnemyStats)[]) {
        const n = rune.values[stat]!;
        if (modified[stat] == null || n === (rune.type === 'mul' ? 1 : 0)) continue;
        if (rune.type === 'mul') modified[stat] *= n;
        else modified[stat] += n;
        const label = stat === 'move_speed' ? 'Speed' : stat === 'weight' ? 'Weight' : stat.toUpperCase();
        parts.push(`${label} ${rune.type === 'mul' ? '×' : n >= 0 ? '+' : ''}${n}`);
      }
      if (parts.length) {
        const source = rune.mode === 'emergency' ? 'Emergency' : rune.mode === 'normal' ? 'Normal' : 'Stage';
        const line = [source, ...parts].join(' · ');
        applied.add(target + ' · ' + line);
        factors.push(line);
      }
    }
    return { ...row, modified: runStats(modified, row, contracts, factors), factors };
  });
  if (enemies.some(e => e.condition)) notes.push('Possible counts are per option or trigger. Random choices may exclude one another.');
  const upcoming = variant.enemies
    .filter(row => !row.form || row.form === (hard ? 'emergency' : 'normal'))
    .map(row => unlockLevel(season, row)).find(unlock => unlock && unlock > level);
  return { enemies, applied: Array.from(applied), notes, upcoming };
}
