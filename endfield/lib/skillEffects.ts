import type { BuildResult } from './build';
import { number } from './gear';
import type { Rank } from './records';

export type SkillEffect = {
  label: string;
  value: string;
  amount?: number;
  sources: string[];
  formula: string;
  kind: 'damage' | 'healing' | 'buff' | 'rank';
};
type Hit = 'normal' | 'critical' | 'average';
type Boost = [potential: number, factor: number];
type Metric = Rank['stats'][number];

const attack = 'NormalAttack', battle = 'NormalSkill', combo = 'ComboSkill', ultimate = 'UltimateSkill';
const types: Record<string, string> = { [attack]: 'Basic Attack', [battle]: 'Battle Skill', [combo]: 'Combo Skill', [ultimate]: 'Ultimate' };

// Direct multipliers in operator potential descriptions. Stat nodes have already been
// applied in calculateBuild. Never include a trigger like "against enemies below 50%".
const multipliers: Record<string, Partial<Record<string, Boost>>> = {
  endminm: { [ultimate]: [4, 1.2] }, endminf: { [ultimate]: [4, 1.2] },
  chen: { [battle]: [3, 1.1], [combo]: [3, 1.1], [ultimate]: [3, 1.1] },
  aglina: { [combo]: [5, 1.3] }, ardelia: { [combo]: [5, 1.2] },
  lastrite: { [battle]: [5, 1.2], [combo]: [3, 1.15], [ultimate]: [3, 1.15] },
  tangtang: { [battle]: [3, 1.1], [combo]: [1, 1.2], [ultimate]: [5, 1.15] },
  wulfa: { [battle]: [1, 1.15], [combo]: [1, 1.15], [ultimate]: [5, 1.1] },
  zhuangfy: { [battle]: [1, 1.15] }, mifu: { [battle]: [5, 1.1] },
  lizhiyan: { [combo]: [1, 1.3] }, camille: { [combo]: [3, 1.3] },
  typhoea: { [ultimate]: [5, 1.2] },
  liino: { [battle]: [5, 1.2], [combo]: [3, 1.4], [ultimate]: [5, 1.2] },
  jsspsi: { [combo]: [5, 1.15], [ultimate]: [3, 1.2] },
  mimino: { [ultimate]: [5, 1.1] }, sweetpie: { [combo]: [5, 1.2], [ultimate]: [3, 1.2] },
};
function hitBoost(op: string, kind: string, name: string): Boost | undefined {
  if (op === 'sweetpie' && name.includes('Hot Edgy Naives')) return [3, 1.2];
  if (op === 'mimino' && name.startsWith('Enhanced Portable Defender')) return [3, 1.25];
  if (op === 'laevat' && kind === battle && name.includes('Additional ATK')) return [1, 1.2];
  if (op === 'laevat' && kind === ultimate && name.includes('Enhanced BATK')) return [5, 1.2];
  if (op === 'lizhiyan' && name.includes('INT · Gloompurge Arcana')) return [5, 1.3];
  if (op === 'purrche' && kind === combo && name.includes('Bomb:')) return [3, 1.2];
  if (op === 'purrche' && name.includes("Ambassador's Special:")) return [5, 1.2];
  return multipliers[op]?.[kind];
}

// Type per hit, from the rank descriptions. E.g. Kay's regular attacks deal
// Physical DMG while her other attacks use Nature. Several skills mix types.
function hitElement(op: string, kind: string, name: string, element: string) {
  if (kind === attack && ['ikut', 'azrila', 'avywen', 'aurora', 'karin', 'whiten', 'deepfin', 'minghe', 'sweetpie'].includes(op)) return 'Physical';
  if (kind === combo && ['ikut', 'azrila', 'karin', 'whiten', 'deepfin'].includes(op)) return 'Physical';
  if (kind === battle) {
    if (op === 'deepfin' || (op === 'ikut' && name.startsWith('SEQ')) || (op === 'minghe' && name.startsWith('Base'))) return 'Physical';
    if (op === 'wulfa' && name.startsWith('SEQ 2')) return 'Heat';
    if (op === 'purrche') return 'Nature';
  }
  if (kind === ultimate && op === 'whiten') return 'Physical';
  if (kind === ultimate && op === 'wulfa') return 'Heat';
  return element;
}

function damageLabel(name: string, element: string) {
  if (name.endsWith('· DMG Multiplier')) return name.includes('INT') ? 'INT · ' + element + ' DMG' : 'WILL · ' + element + ' DMG';
  if (name === 'DMG Multiplier') return element + ' DMG';
  if (name === 'Bonus DMG Multiplier per Hot Edgy Naives') return 'Extra per stack (max 3)';
  if (name === 'Multiplier Increase per Stack Consumed or Absorbed') return 'Extra per stack';
  return name.replace(/^Array Arcana: /, '').replace(/ DMG Multiplier| Multiplier/g, '')
    .replace(/^DMG Multiplier/, 'DMG').replace(/^BATK SEQ /, 'Hit ').replace(/^SEQ /, 'Hit ')
    .replace('Bonus per Status Level of Electrification Consumed', 'Extra per Electrification level')
    .replace('During Ultimate: ', 'During ultimate · ').replace(/:$/, '');
}

const scalar = (stat?: Metric) => stat && /^\d+(?:\.\d+)?%?$/.test(stat.value) ? parseFloat(stat.value) : NaN;
const factor = (boost?: Boost) => boost ? ' × ' + boost[1] + ' (P' + boost[0] + ')' : '';
const bonusFactor = (amount: number) => amount ? ' × (1 + ' + number(amount) + '%)' : '';

// Direct outgoing values at the current sheet stats. No defense, reaction,
// enemy-tier or temporary team multipliers. The individual rank lines are
// independent, not a rotation total. Keep rank-only data for unsupported effects.
// https://endfield.wiki.gg/wiki/Damage_calculation • https://endfield.wiki.gg/wiki/Attribute
export function calculateSkillEffects(
  skillId: string, rank: Pick<Rank, 'stats'>, result: BuildResult, element: string, mode: Hit = 'normal',
): SkillEffect[] {
  const [, , op, kind] = skillId.split('_');
  const sheet = new Map(result.stats.map(stat => [stat.name, stat.value]));
  const stat = (name: string) => sheet.get(name) ?? 0;
  const potential = result.effects.length;
  const active = (boost?: Boost) => boost && potential >= boost[0] ? boost : undefined;
  const out: SkillEffect[] = [];
  const raw = rank.stats.map(({ name, value }) => ({ label: name, value, sources: [], formula: '', kind: 'rank' as const }));
  if (!types[kind] || !sheet.has('ATK')) return raw;
  const metric = (key: string) => scalar(rank.stats.find(s => s.name === key));
  const will = stat('Will'), int = stat('Intellect');
  const arcana = will > int ? 'WILL' : 'INT';
  const arcanaStats = ['Intellect', 'Will'];
  const key = (s: string) => s.replace(/^Array Arcana: (INT|WILL) · /, '');
  const add = (kind: SkillEffect['kind'], label: string, value: number, sources: string[], formula: string, unit = '') => {
    if (Number.isFinite(value)) out.push({ kind, label, amount: value, value: number(value) + unit, sources, formula });
  };

  function damage(name: string, ratio: number) {
    const type = hitElement(op, kind, name, element);
    const basic = (kind === ultimate && /BATK|Enhanced Final Strike/.test(name)) || /ABATK|Aerial Final Strike/.test(name);
    const skill = types[basic ? attack : kind];
    const boost = active(hitBoost(op, kind, name));
    const bonuses = ['All DMG Bonus', type + ' DMG Bonus', skill + ' DMG Bonus'].filter(s => stat(s));
    const sources = ['ATK', ...bonuses];
    if (name.startsWith('Array Arcana:')) sources.push(...arcanaStats);
    // Damage type, eligible skill type and all-damage bonuses stack additively.
    const modifier = bonuses.reduce((sum, key) => sum + stat(key), 0);
    const dot = /Over Time|Waterspout/.test(name);
    let value = stat('ATK') * ratio / 100 * (boost?.[1] ?? 1) * (1 + modifier / 100);
    let formula = type + ' · ' + number(stat('ATK')) + ' ATK × ' + ratio + '%' + factor(boost) + bonusFactor(modifier);
    if (mode !== 'normal' && !dot) {
      const average = mode === 'average';
      const rateBonus = op === 'pelica' && kind === ultimate && potential >= 5 ? 30 : 0;
      const rate = Math.min(100, stat('Critical Rate') + rateBonus);
      const rossi = op === 'wulfa' && kind === ultimate;
      const extra = rossi && potential >= 5 ? 30 : 0;
      const crit = stat('Critical DMG') + (rossi ? metric('Critical DMG Boost') : 0) + extra;
      if (average) sources.push('Critical Rate');
      sources.push('Critical DMG');
      value *= 1 + crit / 100 * (average ? rate / 100 : 1);
      formula += ' × (1 + ' + (average ? number(rate) + '%' + (rateBonus ? ' (P5)' : '') + ' × ' : '') + number(crit) + '%)' + (rossi ? ' incl. ultimate' + (extra ? ' + P5' : '') : '');
    }
    add('damage', damageLabel(name, type), Math.round(value), sources, formula);
    if (op === 'liino' && name === 'DMG Multiplier per Beat') {
      add('damage', 'Full stance end', Math.round(value * 3), sources, formula + ' × 3');
    }
    if (op === 'zhuangfy' && name.includes('Thunder Strike DMG')) {
      add('damage', name.startsWith('During') ? 'During ultimate · Final strike' : 'Final strike', Math.round(value * 6), sources, formula + ' × 6');
    }
  }

  function treatment(name: string, base: number, next: Metric) {
    // Pair adjacent lines. Liino's initial treatment and each beat use the
    // same coefficient label with different values in the same rank.
    const attr = next.name.endsWith('Will') ? 'Will' : 'Agility';
    const scale = scalar(next);
    const boost = active(op === 'liino' && kind === combo ? [3, 1.4] : name.startsWith('Yummy Dessert') ? [3, 1.2] : undefined);
    const bonus = stat('Treatment Bonus');
    const label = name.includes('1st') ? 'Initial treatment' : name.includes('Over Time') ? 'Treatment per tick'
      : op === 'sweetpie' ? 'Picnic snack' : name.replace('Base ', '');
    const value = (base + stat(attr) * scale) * (boost?.[1] ?? 1) * (1 + bonus / 100);
    const formula = '(' + base + ' + ' + number(stat(attr)) + ' ' + attr + ' × ' + scale + ')' + factor(boost) + bonusFactor(bonus);
    const sources = bonus ? [attr, 'Treatment Bonus'] : [attr];
    add('healing', label, value, sources, formula + ' · Before target bonuses');
    if (op === 'liino' && name === 'Base Treatment per Beat') {
      add('healing', 'Full stance end', value * 3, sources, formula + ' × 3 · Before target bonuses');
    }
    if (op === 'azrila' && potential >= 3) add('healing', 'Second teammate', value / 2, sources, formula + ' × 50% (P3)');
  }

  function shield(name: string, base: number) {
    const hp = name === 'Shield Conversion Ratio (HP)';
    const attr = hp ? 'HP' : 'DEF';
    const scale = hp ? base / 100 : metric('Shield Increase per Defense');
    const boost = hp ? active([5, 1.2]) : undefined;
    const bonus = stat('Shield Applied');
    const formula = '(' + (hp ? '' : base + ' + ') + number(stat(attr)) + ' ' + attr + ' × ' + (hp ? base + '%' : scale) + ')';
    add('buff', 'Shield', ((hp ? 0 : base) + stat(attr) * scale) * (boost?.[1] ?? 1) * (1 + bonus / 100),
      bonus ? [attr, 'Shield Applied'] : [attr], formula + factor(boost) + bonusFactor(bonus));
  }

  rank.stats.forEach((line, index) => {
    const { name, value } = line;
    const n = scalar(line);
    const next = rank.stats[index + 1];
    if (!Number.isFinite(n)) return;
    if (name.startsWith('Array Arcana:') && !name.startsWith('Array Arcana: ' + arcana)) return;
    // Mi Fu's World Splitter uses Crush scaling. Nature Burst, Crush, Fixed
    // DMG and percentages of recorded damage are not direct hits.
    if (value.endsWith('%') && !name.includes('World Splitter') &&
      (/DMG Multiplier|ATK Multiplier|BATK SEQ \d Multiplier|DMG Over Time| DMG$/.test(name) ||
      name === 'Slash Multiplier' || name === 'Multiplier Increase per Stack Consumed or Absorbed')) {
      damage(name, n);
    } else if (name.includes('Base Treatment') && next && /Treatment.*Increase per (Will|Agility)$/.test(next.name)) {
      treatment(name, n, next);
    } else if (name === 'Shield Conversion Ratio (HP)' || name === 'Base Shield') {
      shield(name, n);
    } else if (name === 'Amp Increase per Intellect' || name === 'Amp Increase per Will' || name === 'Susceptibility Increase per Will') {
      const susceptibility = name.startsWith('Susceptibility');
      const intellect = name.endsWith('Intellect');
      const attr = intellect ? 'Intellect' : 'Will';
      const cap = metric(susceptibility ? 'Max Susceptibility from Will' : intellect ? 'MAX Amp from INT' : 'MAX Amp from Will');
      const boost = active([5, susceptibility || intellect ? 1.1 : 1.2]);
      const scaled = Math.min(stat(attr) * n, cap);
      const formula = 'min(' + number(stat(attr)) + ' ' + attr + ' × ' + n + '%, ' + cap + '%)';
      const names = susceptibility ? ['Physical Susceptibility'] : intellect ? ['Cryo Amp', 'Nature Amp'] : ['Electric & Nature Amp'];
      for (const label of names) {
        const base = susceptibility || intellect ? metric('Base ' + label) : 0;
        add('buff', label, (base + scaled) * (boost?.[1] ?? 1), [attr],
          (base ? '(' + base + '% + ' + formula + ')' : formula) + factor(boost), '%');
      }
    } else if (op === 'lizhiyan' && key(name) === 'Base Susceptibility') {
      const cap = metric('Array Arcana: WILL · Max Bonus Susceptibility from Will');
      const max = metric('Array Arcana: WILL · Will for MAX Bonus Susceptibility');
      const extra = potential >= 1 ? 6 : 0;
      add('buff', 'WILL · Nature & Cryo susceptibility', n + cap * Math.min(1, will / max) + extra, arcanaStats,
        n + '% + ' + cap + '% × min(1, ' + number(will) + ' Will / ' + max + ')' + (extra ? ' + 6% (P1)' : ''), '%');
    } else if (kind === combo && n > 0 && /^(?:Base |SEQ \d )?Ultimate Energy Gain/.test(name) &&
      sheet.has('Ultimate Gain Efficiency') && stat('Ultimate Gain Efficiency') !== 100) {
      // The sheet includes the initial 100%. Bonus energy from triggers has separate rules.
      const efficiency = stat('Ultimate Gain Efficiency');
      add('buff', name, n * efficiency / 100, ['Ultimate Gain Efficiency'], value + ' × ' + number(efficiency) + '%');
    } else if (name.endsWith('Stagger') && (stat('Stagger Efficiency Bonus') || (op === 'mifu' && kind === ultimate && potential >= 5))) {
      const bonus = stat('Stagger Efficiency Bonus');
      const extra = op === 'mifu' && kind === ultimate && potential >= 5 ? 5 : 0;
      add('buff', name, (n + extra) * (1 + bonus / 100), bonus ? ['Stagger Efficiency Bonus'] : [],
        (extra ? '(' + n + ' + 5 (P5))' : value) + bonusFactor(bonus));
    } else if (name.endsWith('SP Recovery') && kind === combo && ['sweetpie', 'camille', 'pograni'].includes(op)) {
      const boost = active(op === 'sweetpie' ? [5, 1.3] : op === 'camille' ? [3, 1.15] : [5, 1.2]);
      if (boost) add('buff', name, n * boost[1], [], value + factor(boost));
    } else if (value.endsWith('%') && /(?:^| )(?:Amp|Susceptibility|Protection|Weakness|ATK Boost)(?:$| \(| Multiplier$| Effect$)/.test(name) &&
      !['Base Cryo Amp', 'Base Nature Amp', 'Base Physical Susceptibility'].includes(name)) {
      const boost = active(op === 'antal' && kind === ultimate ? [1, 1.1] : op === 'jsspsi' && kind === ultimate ? [3, 1.2] :
        op === 'mimino' && name === 'Enhanced Portable Defender Protection' ? [3, 1.25] :
        op === 'purrche' && kind === ultimate && name === 'Susceptibility' ? [5, 1.2] : undefined);
      const extra = active(op === 'liino' && name === 'ATK Boost' ? [1, 6] :
        op === 'ardelia' && name === 'Susceptibility' ? [1, 8] :
        op === 'seraph' && name === 'Arts Amp' ? [1, 5] :
        (op === 'lifeng' || op === 'mifu') && name === 'Physical Susceptibility' ? [1, 5] :
        op === 'camille' && (name === 'Weakness' || name === 'Heat Susceptibility') ? [1, 5] :
        op === 'tangtang' && name.startsWith('Arts Susceptibility') ? [3, 5] : undefined);
      const label = name.startsWith('Array Arcana:') ? 'INT · Nature & Cryo susceptibility' : name.replace(' Multiplier', '');
      add('buff', label, n * (boost?.[1] ?? 1) + (extra?.[1] ?? 0), op === 'lizhiyan' ? arcanaStats : [],
        value + factor(boost) + (extra ? ' + ' + extra[1] + '% (P' + extra[0] + ')' : ''), '%');
    }
  });
  return [...out, ...raw];
}
