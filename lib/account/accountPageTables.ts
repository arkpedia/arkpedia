import type { ContentRelease } from '@/lib/content/types';
import type { MaterialCatalogue } from '@/lib/farming/materialCatalogue.mjs';
import type { ImportAliases } from '@/lib/planner/foreignImport';
import type { GameAccountMap } from '@/lib/planner/gameAccount';

export type AccountTables = Record<string, unknown> & {
  'game-account-map': GameAccountMap;
  'material-catalogue'?: MaterialCatalogue;
  'import-aliases'?: ImportAliases;
};

type IdRun = [prefix: string, suffixes: string];
type Labels = [ids: IdRun[], labels: (string | [pattern: number, serial: string])[], patterns?: [string, string][]];
type Character = GameAccountMap['chars'][string];

type MapRows = Omit<GameAccountMap, 'chars' | 'medals' | 'moduleTypes' | 'skillIcons' | 'pools' | 'nameCardStyles'> & {
  chars: {
    ids: string;
    names: string[];
    rarities: string;
    modules: (number | Character['modules'])[];
    nations: number[];
    forms: Record<number, string>;
  };
  medals: Labels;
  moduleTypes: [extraIds: string[], marks: string[]];
  skillIcons: Labels;
  pools?: Labels;
  nameCardStyles: string[][];
};

export type PackedAccountTables = Record<string, unknown> & {
  __accountTables: 1;
  'game-account-map': MapRows;
  'material-catalogue'?: {
    version: 1;
    order: string[];
    groups: { tag: string; names: number[] }[];
    items: [name: number, id: string, tier: number, client?: 'CN'][];
  };
  'import-aliases'?: { [K in keyof ImportAliases]: Record<string, number> };
};

/** Group consecutive game IDs, preserving their exact order. Within e.g. medal_activity_,
 * 10d0_01, 10d0_02 become 10d0_01|_02. Only IDs use separators, never display names. */
function compactLabels(source: Record<string, string>, pattern: RegExp, numbered = false): Labels {
  const runs: [string, string[]][] = [];
  const patterns: [string, string][] = [];
  const labels: Labels[1] = [];
  let previous = '';
  for (const [key, label] of Object.entries(source)) {
    const prefix = pattern.exec(key)?.[0] ?? '';
    if (runs.at(-1)?.[0] !== prefix) {
      runs.push([prefix, []]);
      previous = '';
    }
    const suffix = key.slice(prefix.length);
    if (suffix.startsWith('_') || suffix.includes('|')) throw new Error('Unsupported account ID');
    const stem = suffix.slice(0, Math.max(0, suffix.lastIndexOf('_')));
    runs.at(-1)![1].push(stem && stem === previous ? suffix.slice(stem.length) : suffix);
    previous = stem;

    const match = numbered && /^(.*#)(\d+)(.*)$/.exec(label);
    if (!match) labels.push(label);
    else {
      const [, before, serial, after] = match;
      let index = patterns.findIndex(([a, b]) => a === before && b === after);
      if (index < 0) index = patterns.push([before, after]) - 1;
      labels.push([index, serial]);
    }
  }
  const ids: IdRun[] = runs.map(([prefix, suffixes]) => [prefix, suffixes.join('|')]);
  return patterns.length ? [ids, labels, patterns] : [ids, labels];
}

function restoreLabels([runs, labels, patterns]: Labels) {
  const result: Record<string, string> = {};
  let i = 0;
  for (const [prefix, text] of runs) {
    let stem = '';
    for (const suffix of text.split('|')) {
      if (!suffix.startsWith('_')) stem = suffix.slice(0, Math.max(0, suffix.lastIndexOf('_')));
      const key = prefix + (suffix.startsWith('_') ? stem + suffix : suffix);
      if (key === '__proto__') throw new Error('Invalid account ID');
      const label = labels[i++];
      if (typeof label === 'string') result[key] = label;
      else {
        const [before, after] = patterns![label[0]];
        result[key] = before + label[1] + after;
      }
    }
  }
  return result;
}

const moduleId = (id: string, index: number) =>
  ['uniequip_00', index + 2, '_', id.slice(id.lastIndexOf('_') + 1)].join('');

function compactMap(map: GameAccountMap): MapRows {
  const { chars, medals, moduleTypes, skillIcons, pools, nameCardStyles, ...other } = map;
  const ids = Object.keys(chars);
  const list = Object.values(chars);
  const knownModules = new Set(list.flatMap(c => Object.keys(c.modules)));
  const marks = moduleTypes!;
  return {
    ...other,
    chars: {
      ids: ids.map(id => id.slice('char_'.length)).join('|'),
      names: list.map(c => c.name),
      rarities: list.map(c => c.rarity).join(''),
      // Irregular equipment IDs or ordering retain the game's original map.
      modules: list.map((c, i) => {
        const entries = Object.entries(c.modules);
        return entries.every(([key, value], j) => value === j && key === moduleId(ids[i], j)) ? entries.length : c.modules;
      }),
      nations: list.map(c => c.global ? map.nations!.indexOf(c.nation ?? '') : -2),
      forms: Object.fromEntries(list.flatMap((c, i) => c.formOf ? [[i, c.formOf]] : [])),
    },
    medals: compactLabels(medals!, /^medal_[^_]+_/),
    moduleTypes: [Object.keys(marks).filter(key => !knownModules.has(key)), Object.values(marks)],
    skillIcons: compactLabels(skillIcons!, /^[^_]+_/),
    ...(pools && { pools: compactLabels(pools, /^.*?_EN_/, true) }),
    nameCardStyles: Object.values(nameCardStyles!).map(style => Object.values(style)),
  };
}

function restoreMap(data: MapRows): GameAccountMap {
  const { ids, names, rarities, modules, nations, forms } = data.chars;
  const chars: GameAccountMap['chars'] = {};
  const [extra, marks] = data.moduleTypes;
  const equipment = extra.slice();
  const keys = ids.split('|');
  for (let i = 0; i < keys.length; i++) {
    const id = 'char_' + keys[i];
    const source = modules[i];
    const items: Character['modules'] = typeof source === 'number' ? {} : source;
    if (typeof source === 'number') {
      for (let j = 0; j < source; j++) {
        const key = moduleId(id, j);
        items[key] = j;
        equipment.push(key);
      }
    } else equipment.push(...Object.keys(items));
    const char: Character = { name: names[i], rarity: Number(rarities[i]), modules: items };
    // -2 is absent from Global, -1 is Global without a nation.
    if (nations[i] !== -2) char.global = true;
    if (nations[i] >= 0) char.nation = data.nations![nations[i]];
    if (forms[i]) char.formOf = forms[i];
    chars[id] = char;
  }
  const cardIds = Object.keys(data.nameCards!);
  const nameCardStyles = Object.fromEntries(data.nameCardStyles.map(([theme, themeText, panel, panelText, panelIcon], i) =>
    [cardIds[i], { theme, themeText, panel, panelText, panelIcon }]));
  return {
    ...data, chars, nameCardStyles,
    medals: restoreLabels(data.medals),
    moduleTypes: Object.fromEntries(equipment.sort().map((key, i) => [key, marks[i]])),
    skillIcons: restoreLabels(data.skillIcons),
    ...(data.pools && { pools: restoreLabels(data.pools) }),
  } as GameAccountMap;
}

function remap<T, U>(rows: Record<string, T>, value: (v: T) => U) {
  return Object.fromEntries(Object.entries(rows).map(([id, v]) => [id, value(v)]));
}

/** Used by the page and by the Import dialog's raw /account.json request. */
export function restoreAccountTables(input: PackedAccountTables): AccountTables {
  const { __accountTables, ...tables } = input;
  const result: AccountTables = { ...tables, 'game-account-map': restoreMap(tables['game-account-map']) } as AccountTables;
  const catalogue = tables['material-catalogue'], aliases = tables['import-aliases'];
  if (catalogue && aliases) {
    const name = (index: number) => catalogue.order[index];
    result['material-catalogue'] = {
      ...catalogue,
      groups: catalogue.groups.map(g => ({ ...g, names: g.names.map(name) })),
      items: Object.fromEntries(catalogue.items.map(([i, itemId, tier, client = 'EN' as const]) => [name(i), { itemId, tier, client }])),
    };
    result['import-aliases'] = { byItemId: remap(aliases.byItemId, name), byArkgraph: remap(aliases.byArkgraph, name) };
  }
  return result;
}

/** Verify against the finalized tables, including key order and any future fields. An older
 * or differently compiled map must remain usable even if its labels or indices don't fit. */
export function packAccountTables(source: AccountTables): PackedAccountTables | undefined {
  const map = source['game-account-map'];
  if (!map.medals || !map.moduleTypes || !map.skillIcons || !map.nameCards || !map.nameCardStyles || !map.nations) return;
  const { 'material-catalogue': catalogue, 'import-aliases': aliases, ...tables } = source;
  if (!!catalogue !== !!aliases) return;
  const compact = compactMap(map);
  // Overwrite keys in place so a round trip preserves the source's property order.
  const packed: PackedAccountTables = {
    ...tables, __accountTables: 1, 'game-account-map': { ...map, ...compact } as MapRows,
  };
  if (catalogue && aliases) {
    const positions = new Map(catalogue.order.map((name, i) => [name, i]));
    const index = (name: string) => positions.get(name)!;
    packed['material-catalogue'] = {
      ...catalogue, groups: catalogue.groups.map(g => ({ ...g, names: g.names.map(index) })),
      items: Object.entries(catalogue.items).map(([name, { itemId, tier, client }]) =>
        client === 'CN' ? [index(name), itemId, tier, client] : [index(name), itemId, tier]),
    };
    packed['import-aliases'] = { byItemId: remap(aliases.byItemId, index), byArkgraph: remap(aliases.byArkgraph, index) };
  }
  const ordered = { ...source, ...packed } as PackedAccountTables;
  if (JSON.stringify(restoreAccountTables(ordered)) === JSON.stringify(source)) return ordered;
}

export function readAccountImport(page?: { __contentTables?: Record<string, unknown>; __contentRelease?: ContentRelease }) {
  const input = page?.__contentTables;
  if (!input || !['game-account-map', 'import-aliases', 'material-catalogue'].every(key => input[key] != null)) return null;
  if ('__accountTables' in input && input.__accountTables !== 1) return null;
  const tables = input.__accountTables === 1 ? restoreAccountTables(input as PackedAccountTables) : input;
  return { tables, release: page?.__contentRelease ?? null };
}
