import type { PackedPage } from '@/lib/content/pageRows';
import type { Indexed } from '@/lib/content/plannerColumns';
import {
  checkedPlannerRows, firstOccurrences, packColumn, packIndices, packStrings, textReferences,
} from '@/lib/content/plannerColumns.server';
import { restoreBaseColumns } from './basePageRows';

interface Skill {
  name: string[];
  buffId: string[];
  facility: Indexed;
  eliteLevel: Indexed;
  slot: Indexed;
  phase: Indexed;
  level: Indexed;
}

interface Keywords {
  items: { groups: [{ text: string[]; name: string[]; term: string[]; definition: Indexed }, ...unknown[]] };
}

interface Staff {
  name: string[];
  rarity: Indexed;
  faction: Indexed;
  class: Indexed;
  branch: Indexed;
  baseSkills: {
    lengths: number[];
    items: {
      order: number[];
      groups: [
        Skill & { description: Indexed<string> },
        Skill & { description: string[]; keywords: Keywords },
        ...unknown[],
      ];
    };
  };
}

interface BaseColumns extends PackedPage {
  operators: { order: number[]; groups: [Staff, ...unknown[]] };
  __contentTables: { 'base-group-rosters': Record<string, string[]> };
}

// Phase and level recur with the elite-level label. Likewise a keyword's
// definition normally identifies its term and name. The wire check verifies both.
function byDictionary<T>(column: Indexed, values: T[]) {
  const lookup = new Array<T>(column.dictionary.length);
  column.indices.forEach((index, i) => { lookup[index] = values[i]; });
  return lookup;
}

function packKeywords(keywords: Keywords) {
  const [first, ...others] = keywords.items.groups;
  const words = {
    ...first,
    text: packStrings(first.text.map((word, i) => word === first.name[i] ? '' : word)),
    name: byDictionary(first.definition, first.name),
    term: byDictionary(first.definition, first.term),
  };
  return { ...keywords, items: { ...keywords.items, groups: [words, ...others] as const } };
}

const buffPattern = /^(.+)\[(\d{3})\]$/;

function buffPrefixes(ids: string[]) {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const prefix = buffPattern.exec(id)?.[1];
    if (prefix) counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  const frequent = [...counts].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
  return new Map(frequent.map(([key], i) => [key, i]));
}

function packSkill(group: Skill, prefixes: Map<string, number>) {
  const name = firstOccurrences(group.name);
  const names = name.map((value, i): string | number | [string] => {
    if (!i || typeof value === 'number') return value;
    const previous = 'Replaces' + group.name[i - 1];
    return value.endsWith(previous) ? [value.slice(0, -previous.length)] : value;
  });
  const buffs = group.buffId.map(value => {
    const match = buffPattern.exec(value);
    const prefix = match && prefixes.get(match[1]);
    return match && prefix != null ? (prefix * 1000 + Number(match[2])).toString(36) : '!' + value;
  });
  return {
    ...group,
    name: names,
    facility: packColumn(group.facility),
    eliteLevel: packColumn(group.eliteLevel),
    slot: packColumn(group.slot),
    phase: packColumn({ ...group.phase, indices: byDictionary(group.eliteLevel, group.phase.indices) }),
    level: packColumn({ ...group.level, indices: byDictionary(group.eliteLevel, group.level.indices) }),
    buffId: packStrings(buffs),
  };
}

/** The two large skill groups share description text. A sparse group with an
 * extra icon, raw name or older slot layout keeps its existing columns. */
function packBaseColumns(page: PackedPage) {
  const { __rowFields, ...props } = page as BaseColumns;
  const { operators, __contentTables: tables } = props;
  const [staff, ...otherStaff] = operators.groups;
  const { baseSkills: skills } = staff;
  const [plain, withKeywords, ...otherSkills] = skills.items.groups;
  const prefixes = buffPrefixes(plain.buffId.concat(withKeywords.buffId));
  const descriptions = plain.description.dictionary;
  const rows = textReferences(descriptions.concat(withKeywords.description));
  const groups = [
    { ...packSkill(plain, prefixes), description: { ...plain.description, dictionary: descriptions.length } },
    { ...packSkill(withKeywords, prefixes), description: 0, keywords: packKeywords(withKeywords.keywords) },
    ...otherSkills,
  ] as const;
  const roster = {
    ...staff,
    rarity: packColumn(staff.rarity),
    faction: packColumn(staff.faction),
    class: packColumn(staff.class),
    branch: packColumn(staff.branch),
    baseSkills: {
      ...skills, lengths: packIndices(skills.lengths),
      items: { ...skills.items, order: packIndices(skills.items.order), groups },
    },
  };
  const names = new Map(staff.name.map((name, i) => [name, i]));
  const members = Object.fromEntries(Object.entries(tables['base-group-rosters']).map(([key, values]) =>
    [key, values.map(name => names.get(name) ?? name)]));
  return {
    ...props,
    operators: { ...operators, order: packIndices(operators.order), groups: [roster, ...otherStaff] as const },
    __contentTables: { ...tables, 'base-group-rosters': members },
    __baseRows: {
      references: packIndices(rows.map(row => row[0])),
      prefixes: packIndices(rows.map(row => row[1])),
      suffixes: packIndices(rows.map(row => row[2])),
      middles: packStrings(rows.map(row => row[3])),
      buffs: [...prefixes.keys()],
    },
  };
}

export type PackedBaseSkill = ReturnType<typeof packSkill>;
export type PackedBaseRows = ReturnType<typeof packBaseColumns>;

export function packBaseRows<P extends object>(page: P) {
  return checkedPlannerRows(page, 'operators', packBaseColumns, restoreBaseColumns);
}
