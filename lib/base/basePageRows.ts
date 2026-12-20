import { unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import { readColumn, readIndices, readStrings, readText } from '@/lib/content/plannerColumns';
import type { PackedBaseRows, PackedBaseSkill } from './basePageRows.server';

function readSkill(group: PackedBaseSkill, buffs: string[]) {
  const names: string[] = [];
  for (const value of group.name) {
    names.push(typeof value === 'number' ? names[value]
      : typeof value === 'string' ? value : value[0] + 'Replaces' + names[names.length - 1]);
  }
  const eliteLevel = readColumn(group.eliteLevel);
  const expand = (column: typeof group.level) => {
    const lookup = readIndices(column.indices);
    return { ...column, indices: eliteLevel.indices.map(i => lookup[i]) };
  };
  return {
    ...group, name: names, eliteLevel,
    facility: readColumn(group.facility), slot: readColumn(group.slot),
    phase: expand(group.phase), level: expand(group.level),
    buffId: readStrings(group.buffId).map(value => {
      if (value.startsWith('!')) return value.slice(1);
      const id = parseInt(value, 36);
      return [buffs[Math.floor(id / 1000)], '[', String(id % 1000).padStart(3, '0'), ']'].join('');
    }),
  };
}

export function restoreBaseColumns(wire: PackedBaseRows): PackedPage {
  const { __baseRows: text, ...page } = wire;
  const references = readIndices(text.references), prefixes = readIndices(text.prefixes), suffixes = readIndices(text.suffixes);
  const descriptions = readStrings(text.middles);
  for (let i = 1; i < descriptions.length; i++) {
    descriptions[i] = readText(descriptions[references[i]], prefixes[i], suffixes[i], descriptions[i]);
  }
  const { operators, __contentTables: tables } = page;
  const [staff, ...otherStaff] = operators.groups;
  const { baseSkills: skills } = staff;
  const [plain, withKeywords, ...otherSkills] = skills.items.groups;
  const split = plain.description.dictionary;
  const { keywords } = withKeywords;
  const [first, ...others] = keywords.items.groups;
  const indices = first.definition.indices;
  const name = indices.map(i => first.name[i]);
  const words = {
    ...first, name, term: indices.map(i => first.term[i]),
    text: readStrings(first.text).map((word, i) => word || name[i]),
  };
  const groups = [
    { ...readSkill(plain, text.buffs), description: { ...plain.description, dictionary: descriptions.slice(0, split) } },
    {
      ...readSkill(withKeywords, text.buffs), description: descriptions.slice(split),
      keywords: { ...keywords, items: { ...keywords.items, groups: [words, ...others] } },
    },
    ...otherSkills,
  ];
  const roster = {
    ...staff, rarity: readColumn(staff.rarity), faction: readColumn(staff.faction),
    class: readColumn(staff.class), branch: readColumn(staff.branch),
    baseSkills: {
      ...skills, lengths: readIndices(skills.lengths),
      items: { ...skills.items, order: readIndices(skills.items.order), groups },
    },
  };
  const members = Object.fromEntries(Object.entries(tables['base-group-rosters']).map(([key, values]) =>
    [key, values.map(value => typeof value === 'number' ? staff.name[value] : value)]));
  return {
    ...page,
    operators: { ...operators, order: readIndices(operators.order), groups: [roster, ...otherStaff] },
    __contentTables: { ...tables, 'base-group-rosters': members },
    __rowFields: ['operators'],
  };
}

/** Only this route can unpack its extra columns. Ordinary and previous wires
 * have already passed through the shared row reader. */
export function restoreBasePage<P extends object>(page: P | PackedBaseRows): P {
  return '__baseRows' in page ? unpackPageProps<P>(restoreBaseColumns(page)) : page;
}
