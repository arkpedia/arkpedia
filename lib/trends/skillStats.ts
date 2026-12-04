/**
 * What a skill does to its own operator's stats, read from the skill description the DPS
 * Calculator's roster already carries for every rank (Profile.skills[].archive.descriptions).
 *
 * A bonus counts when the description states it as a signed number for the operator using the
 * skill: "ATK +200%", "+150% ATK", "Max HP +5000", "increases this unit's DEF by +300%".
 * A bonus given to a whole group the operator belongs to ("All Vanguard Operators'" for a
 * Vanguard) counts. Bonuses that build up, stack or arrive from a later activation count at their
 * stated maximum, and the change says what it assumes.
 * Left out, because they are not the operator's own stat while the skill is active:
 *   - bonuses granted to allies in a place (nearby, within range), a chosen ally, summons or
 *     devices, and penalties applied to enemies;
 *   - stacking bonuses whose description states no maximum;
 *   - bonuses that depend on chance, a random pick, a condition ("if", "when attacking") or the
 *     enemy being attacked;
 *   - damage multipliers ("ATK increases to 110%", "deals 320% ATK"), which are not stat changes.
 */
export const SKILL_STATS = ['hp', 'atk', 'def', 'res', 'block'] as const;
export type SkillStat = typeof SKILL_STATS[number];
export interface StatChange {
  percent: number;
  flat: number;
  /** What the figure assumes beyond the skill being active: "max stacks", "later activation", "doubled". */
  assumes?: string[];
}
export type SkillStatChanges = Partial<Record<SkillStat, StatChange>>;

const statNames: Record<string, SkillStat | undefined> = {
  'max hp': 'hp', atk: 'atk', def: 'def', res: 'res', block: 'block', 'block count': 'block', 'blocked enemies': 'block',
};
// Movement Speed, ASPD and DP cost are read only to follow whose bonuses a list continues.
const STAT = '(?:Max HP|ATK|DEF|RES|Block count|Blocked enemies|Block|Movement Speed|ASPD|Attack Speed|DP Cost)';
const NUMBER = '([+-]\\d+(?:\\.\\d+)?)(%?)';
// "ATK and DEF +120%", "ATK & DEF +80%", "DEF by +300%", "ATK gradually increases up to +280%",
// "the Max HP and DEF of self and that unit by +80%", and "ATK becomes +140%" (which replaces).
const FORWARD = `\\b(${STAT}(?:(?:,| and|, and| &) ${STAT})*)(?: of ([^,;]{1,80}?)(?: by)? | (?:gradually )?(?:increases?|is increased) (?:by|to|up to) | by | (becomes) |\\s*)${NUMBER}(?![\\d.])`;
// "+150% ATK", "+1 Block".
const REVERSE = `${NUMBER} (${STAT})\\b`;
const OTHERS = '(?:all(?:y|ies)|allied|friendly|teammates?|operators?|units?|enem(?:y|ies)|targets?|their|them|they|'
  + 'summons?|slumberfoot|drones?|devices?|reinforcements?|clones?|puppets?|substitutes?|traps?|turrets?|mechs?)';
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The recipient named just before the number: "the target's DEF", "allied Operators gain DEF".
const GOVERNED = new RegExp(`\\b${OTHERS}(?:'s|s'|')?(?:\\s+(?!gains\\b|has\\b)[\\w'-]+){0,6}\\s+$`, 'i');
const GOVERNED_SUBJECT = new RegExp(`\\b${OTHERS}\\b[^,]*,\\s*gaining\\s+$`, 'i');
const LEAD_IN = new RegExp(`(?:^|,)\\s*for (?:all (?:other |nearby )?(?:[\\w\\[\\]-]+ )?|other |nearby )${OTHERS}\\b`, 'i');
const CONTINUES = /^(?:\s*\([^)]*\))?\s*(?:,|, and|, or|and|or)?\s*$/i;

// Bonuses under these conditions are never guaranteed, so they do not count.
const HARD_BEFORE = /\b(?:random|chance|against|consumes \d+ DP to gain)\b|\bif\b|\bwhen (?:attacking|attacked|blocking|hit|there|an?\b|the target)/i;
const HARD_AFTER = /^\s*(?:for|of) the next (?:hit|attack)/i;
// Bonuses from the second activation on count as they are: the skill at its strongest.
const LATER = /\b(?:starting from|second (?:activation|use))\b/i;
// Bonuses gained per stack, hit or kill count at their stated maximum, and not at all without one.
const STACK_BEFORE = /\b(?:for every|for each|each time|every time|every \w+(?: \w+){0,6}? (?:grants?|gives?)|whenever|additional|extra|stacking|per (?:enemy|stack|kill|ally|second))\b|\bafter (?:killing|defeating|every)|\bdefeated\b/i;
const STACK_AFTER = /^\s*(?:(?:after|on|upon|per|for) (?:every|each)|every time|each time)\b|^,\s*stack(?:s|ing)\b|^[^,;]*?(?:(?<!not )\bstack(?:s|ing)?\b|\(up to \d+ times\)|\bup to a max(?:imum)?\b|\bmax \d+ stacks\b|\bper stack\b)/i;
const CAP_AFTER = /\bup to (\d+) (?:times|stacks)\b|\bstack(?:s|ing)? (?:up to )?(\d+) times\b|\bmax(?:imum)? (?:of )?(\d+) stacks\b/i;
const CAP_VALUE = /\bup to a max(?:imum)? of (\d+(?:\.\d+)?)%/i;
const CAP_BEFORE = /\b(\d+) (?:stacks|charges) of a\b/i;
// "ATK +25% every time the HP of the target falls by 20%": four falls before the target is gone.
const CAP_HP_STEPS = /^\s*every time the HP of the target falls by (\d+)%/i;
// "its bonuses are twice the base amount", "effect doubles when over 80% HP".
const DOUBLED = /\bbonuses are (?:twice|double) the base amount\b|\beffect doubles\b/i;
// A group the caster belongs to, named right before the number: "All Vanguard Operators' ATK".
// A group with a place ("within range", "nearby", "in the Deployment Waiting Zone") is not one.
const WHOLE_GROUP = /\b[Aa]ll (?:(?:deployed|allied|friendly|ally) )?(?:([A-Z][a-z]+)(?: and ([A-Z][a-z]+))? )?(?:Operators|operators|allies|units)(?:'|’)?\s*(?:gain |have |receive )?$/;

export interface ParsedBonus {
  stat: SkillStat;
  value: number;
  percent: boolean;
  /** Why the bonus does not count, or undefined when it does. */
  excluded?: 'others' | 'conditional' | 'uncapped';
  /** What a counted bonus assumes: "max stacks" or "later activation". */
  assumes?: string;
  /** "ATK becomes +140%": the skill's stronger mode replaces the bonus stated before it. */
  replaces?: true;
}

/** Every signed stat number in one rank's description, with the ones that do not count marked. */
export function parseSkillBonuses(description: string, operator: string, operatorClass?: string | null): ParsedBonus[] {
  // "Amiya (Guard)" and "Reed the Flame Shadow" are named by their first name in skill text.
  const names = [operator, operator.split(/\s+the\s+/i)[0], operator.replace(/\s*\(.*\)$/, '')].map(escape).join('|');
  const SELF = `(?:this unit|self|herself|himself|itself|${names})`;
  const self = new RegExp(`(?:^|[^\\w])${SELF}(?![\\w])`, 'i');
  // "Ling and her summons gain": the operator named first still receives the bonus.
  const selfWords = new RegExp(`\\b${SELF}(?![\\w])`, 'gi');
  const joint = new RegExp(`(?:^|[^\\w])${SELF}(?:'s)? and [^,]*$`, 'i');
  const summon = new RegExp(`\\b(?!${SELF}\\b)[A-Z][\\w']* gains?\\s+$`);
  // "Cherry-3 stops attacking, gains Block +1": a sentence about a named summon, not the operator.
  const summonSentence = /^\s*(?!I\b|Immediately\b|Gradually\b|Instantly\b|Continuously\b|Then\b|Also\b|Afterwards\b|Now\b)[A-Z][\w'’-]* (?:stops|gains|becomes|attacks|deals|loses|recovers|wakes)\b/;
  const scan = new RegExp(`${FORWARD}|${REVERSE}`, 'gi');
  const bonuses: ParsedBonus[] = [];
  const text = description.replace(/<[^>]+>/g, '');
  for (const paragraph of text.split(/\n|\s\/\/\s/)) {
    let randomList = false;
    let lastOthers = false;
    for (const sentence of paragraph.split(/;|(?<=[a-z0-9%)])\.\s+/)) {
      const leadIn = sentence.match(LEAD_IN);
      const leadEnd = leadIn ? leadIn.index! + leadIn[0].length : Infinity;
      const continuesOthers: boolean = lastOthers && /^\s*(?:these|the above) effects\b/i.test(sentence);
      let previous: { end: number; others: boolean } | undefined;
      for (const match of sentence.matchAll(scan)) {
        const [list, recipient, amount, sign] = match[1] !== undefined
          ? [match[1], match[2], match[4], match[5]] : [match[8], undefined, match[6], match[7]];
        const replaces = match[3] !== undefined;
        const before = sentence.slice(0, match.index);
        const clause = before.slice(before.lastIndexOf(',') + 1);
        // "this unit's DEF" names the operator, not a unit it supports.
        const named = clause.replace(selfWords, 'I');
        const after = sentence.slice(match.index + match[0].length);
        const granted = /\bgrants?\b/i.test(before) && !self.test(before.slice(before.search(/\bgrants?\b/i)))
          && !/^[^,;]*\bto (?:this unit|self)\b/i.test(after)
          // "every attack grants ATK +15%" and "a buff that grants DEF +20% per stack" are the operator's own stacks.
          && !/\b(?:every \w+(?: \w+){0,6}?|buff that) grants?\s+$/i.test(before);
        const group = named.match(WHOLE_GROUP);
        const inGroup = !!group && (!group[1] || !!operatorClass && [group[1], group[2]].includes(operatorClass));
        // "of self and that unit" is the operator's; "of the target attacked by Waai Fu" is not.
        const others: boolean = recipient !== undefined ? !/^\s*(?:all )?I\b/.test(recipient.replace(selfWords, 'I'))
          : previous && CONTINUES.test(sentence.slice(previous.end, match.index)) ? previous.others
            : continuesOthers || match.index >= leadEnd ? true
              : joint.test(clause) || inGroup ? false
                : granted || /\binflict(?:s|ing)?\s+$|(?<!\bto )\b(?:have|gain)\s+$/i.test(clause)
                  || GOVERNED.test(named) || summon.test(clause)
                  // "All Tentacles' ATK and DEF +60%": a summon named in the possessive.
                  || /[\w\]]+(?:'s|s')\s+$/.test(named) && !/\bI's\s+$/.test(named)
                  // "the Slumberfoot wakes up, gaining ATK +55%"
                  || /\bgaining\s+$/i.test(clause) && GOVERNED_SUBJECT.test(before.replace(selfWords, 'I'))
                  || /^\s*(?:and )?gain(?:s|ing)\s+$/i.test(clause) && before.includes(',') && !self.test(before)
                    && summonSentence.test(before.replace(selfWords, 'I'));
        previous = { end: match.index + match[0].length, others };
        lastOthers = others;
        let value = Number(amount);
        let assumes: string | undefined;
        let excluded: ParsedBonus['excluded'] = others ? 'others'
          : randomList || HARD_BEFORE.test(before) || HARD_AFTER.test(after) ? 'conditional' : undefined;
        if (!excluded && (STACK_BEFORE.test(before) || STACK_AFTER.test(after))) {
          const cap = after.match(CAP_AFTER) ?? before.match(CAP_BEFORE) ?? after.match(CAP_HP_STEPS);
          const most = after.match(CAP_VALUE);
          const later = /\bper stack\b/i.test(after) ? text.slice(text.indexOf(sentence)).match(CAP_AFTER) : null;
          const count = cap ?? later;
          if (most) value = Math.sign(value) * Number(most[1]);
          else if (count === cap && cap && CAP_HP_STEPS.test(after)) value *= Math.ceil(100 / Number(cap[1])) - 1;
          else if (count) value *= Number(count.slice(1).find(Boolean));
          else excluded = 'uncapped';
          assumes = 'max stacks';
        } else if (!excluded && LATER.test(before)) assumes = 'later activation';
        for (const name of list.split(/,? and |, | & /)) {
          const stat = statNames[name.trim().toLowerCase()];
          if (stat) bonuses.push({ stat, value, percent: sign === '%', ...(excluded && { excluded }),
            ...(!excluded && assumes && { assumes }), ...(replaces && { replaces }) });
        }
      }
      randomList ||= /\bat random:|\bone of the following\b/i.test(sentence);
    }
  }
  return bonuses;
}

export function skillStatChanges(description: string | undefined, operator: string, operatorClass?: string | null): SkillStatChanges {
  if (!description) return {};
  const changes: SkillStatChanges = {};
  const assume = (change: StatChange, note: string) => {
    if (!change.assumes?.includes(note)) change.assumes = [...change.assumes ?? [], note];
  };
  for (const bonus of parseSkillBonuses(description, operator, operatorClass)) {
    // Block is counted in whole enemies; a percentage there is not a stat the roster shows.
    if (bonus.excluded || bonus.percent && bonus.stat === 'block') continue;
    const change = changes[bonus.stat] ??= { percent: 0, flat: 0 };
    if (!bonus.percent) change.flat = (bonus.replaces ? 0 : change.flat) + bonus.value;
    else change.percent = Math.round(((bonus.replaces ? 0 : change.percent) + bonus.value / 100) * 1e6) / 1e6;
    if (bonus.assumes) assume(change, bonus.assumes);
  }
  // The stronger state doubles the skill's stat bonuses. Block count is not a bonus that doubles.
  if (DOUBLED.test(description)) {
    for (const stat of SKILL_STATS) {
      const change = changes[stat];
      if (!change || stat === 'block') continue;
      change.percent *= 2;
      change.flat *= 2;
      assume(change, 'doubled');
    }
  }
  return changes;
}

/** The game adds flat bonuses to the base value before applying percentage bonuses. */
export function applyStatChange(base: number, change?: StatChange) {
  // Rounded to the cent so 783 × 1.9 reads 1487.7, not 1487.6999999999998.
  return change ? Math.round((base + change.flat) * (1 + change.percent) * 100) / 100 : base;
}
