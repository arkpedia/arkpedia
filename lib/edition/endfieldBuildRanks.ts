// The printed ranks are independent of the numeric values used in damage
// calculations. These are transport patterns, checked against the source text.
const scale = [40, 44, 48, 52, 56, 60, 64, 68, 72, 77, 83, 90];
const percentage = (top: number, rank: number) => Math.round(top * scale[rank] / 90);
type Rank = string[] | string | number | [top: number, corrections: number] | { changes: (number | string)[] };

/** A constant, a percentage with exact rounding corrections, or runs of
 * unchanged text. Other lengths and irregular progressions stay literal. */
export function packRank(values: string[]): Rank {
  if (values.length !== scale.length) return values;
  if (values.every(value => value === values[0])) return values[0];
  const top = Number(values.at(-1)!.slice(0, -1));
  if (Number.isSafeInteger(top) && top >= 0 && top < 1_000_000) {
    let corrections = 0;
    for (let i = 0; i < values.length; i++) {
      const value = Number(values[i].slice(0, -1));
      const difference = value - percentage(top, i);
      if (value + '%' !== values[i] || !Number.isInteger(difference) || Math.abs(difference) > 1) {
        corrections = -1;
        break;
      }
      // Each base-three digit is the printed adjustment -1, 0 or +1.
      corrections = corrections * 3 + difference + 1;
    }
    if (corrections >= 0) return corrections === (3 ** scale.length - 1) / 2 ? top : [top, corrections];
  }
  const changes = values.flatMap((value, i) => value === values[i - 1] ? [] : [i, value]);
  return changes.length < values.length ? { changes } : values;
}

export function restoreRank(rank: Rank): string[] {
  if (typeof rank === 'string') return Array<string>(scale.length).fill(rank);
  if (typeof rank === 'number') return scale.map((_, i) => percentage(rank, i) + '%');
  if ('changes' in rank) {
    const values = Array<string>(scale.length);
    for (let i = 0; i < rank.changes.length; i += 2) {
      values.fill(String(rank.changes[i + 1]), Number(rank.changes[i]));
    }
    return values;
  }
  if (typeof rank[0] !== 'number') return rank as string[];
  const top = rank[0];
  let corrections = Number(rank[1]);
  const values = Array<string>(scale.length);
  for (let i = values.length - 1; i >= 0; i--) {
    values[i] = percentage(top, i) + corrections % 3 - 1 + '%';
    corrections = Math.floor(corrections / 3);
  }
  return values;
}

const weaponScale = [10, 12, 14, 16, 18, 20, 22, 24, 28];
export function weaponText(first: string | string[]) {
  if (Array.isArray(first)) return first.slice();
  const digits = first.split('.')[1]?.length ?? 0;
  return weaponScale.map(factor => (Number(first) * factor / 10).toFixed(digits));
}

export function packWeaponText(values: string[]) {
  const first = values[0];
  return values.length === weaponScale.length && /^\d+(?:\.\d{1,10})?$/.test(first)
    && weaponText(first).every((text, i) => text === values[i]) ? first : values;
}

// Common exact fragments of metric names, buffs and weapon descriptions.
// Negative indices point to this operator's skill, talent or display name.
const phrases = [
  "When the wielder's ", 'When the wielder ', 'the wielder gains ', 'the entire team gains ',
  'the wielder', 'the wearer', "3-piece set effect: Wearer's ", 'DMG Dealt +', 'DMG Multiplier',
  'DMG Taken', 'HP treatment', 'Arts Intensity', 'Physical DMG', 'Arts DMG', 'Electric DMG',
  'Nature DMG', 'for every skill', 'battle skill', 'combo skill', 'Battle skill ', 'Combo skill ',
  'Ultimate ', 'Talent ', ' improved: ', 'is increased to ', 'of the original', 'Vulnerability',
  'Infliction', 'Duration (s)', 'Multiplier', 'Stagger', 'Ultimate Energy', 'DMG Bonus', 'Duration',
  'Energy Gain', 'Efficiency', 'Susceptibility', 'Effects of the same name cannot stack.',
  'The two effects apply separately and do not stack with themselves.',
];
type Text = string | (string | number)[];

export function textEncoder() {
  const pattern = new RegExp('(' + phrases.map(phrase => phrase.replace(/[.+()]/g, '\\$&')).join('|') + ')', 'g');
  return (text: string, labels: string[] = []): Text => {
    let tokens: (string | number)[] = [text];
    labels.forEach((label, i) => {
      if (label.length > 3 && text.includes(label)) tokens = tokens.flatMap(token =>
        typeof token === 'number' ? [token] : token.split(label).flatMap((part, j) => j ? [~i, part] : [part]));
    });
    tokens = tokens.flatMap(token => typeof token === 'number' ? [token]
      : token.split(pattern).map((part, i) => i % 2 ? phrases.indexOf(part) : part)).filter(token => token !== '');
    return JSON.stringify(tokens).length < JSON.stringify(text).length ? tokens : text;
  };
}

export function restoreText(text: Text, labels: string[] = []) {
  return typeof text === 'string' ? text
    : text.map(word => typeof word === 'string' ? word : word < 0 ? labels[~word] : phrases[word]).join('');
}
