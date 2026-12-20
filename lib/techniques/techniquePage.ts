import { getBranchIconPath } from '../operators/classBranchIcons';
import { getOperatorIconPath } from '../operators/operatorIcon';
import { getSkillIconPath } from '../operators/operatorIconPaths';
import type { TechniqueBadge, TechniqueEntry, TechniqueGroup } from './buildTechniqueGroups';
import { FIRST_LONG_CODE, SHORT_CODES, quoteReader, type QuotePhrases } from './quotePhrases';

export interface TechniquePage {
  groups: TechniqueGroup[];
}

export type GroupHeader = Omit<TechniqueGroup, 'entries'> & { entries: number };
export type OperatorRow = [name: string, rarity: number | null, branch: number];

/** Groups keep their headings and entry counts. In traversal order, each entry
 * references one operator and a run of badges. Indices are one UTF-16 unit. */
export interface TechniqueRows {
  operators: OperatorRow[];
  portraits: Record<number, string>;
  branches: (string | null)[];
  entries: string;
  counts: string;
  sources: (string | number)[];
  labels: string[];
  keywords: (string | null)[];
  quotes: QuotePhrases;
  icons: Record<number, string | null>;
  source: string;
  label: string;
  quote: string;
  first: string;
  last: string;
}

export interface TechniqueHeaders {
  groups: GroupHeader[];
  __techniqueRows: TechniqueRows;
}

const shortIds = new Uint8Array(FIRST_LONG_CODE);
for (let i = 0; i < SHORT_CODES.length; i++) shortIds[SHORT_CODES.charCodeAt(i)] = i;
function index(column: string, row: number) {
  const code = column.charCodeAt(row);
  return code < FIRST_LONG_CODE ? shortIds[code] : code - FIRST_LONG_CODE;
}

type Source = Pick<TechniqueBadge, 'talentLabel'>;
// Keep the ordinary entry shape (including for earlier content releases). Each
// entry owns a lazy badge list, but the directory filter only needs its sources.
interface Sources {
  labels: Source[];
  start: number;
  read: ReturnType<typeof badgeReader>;
  badges?: TechniqueBadge[];
}

const previews = new WeakMap<TechniqueEntry, Sources>();
export function techniqueSources(entry: TechniqueEntry): readonly Source[] {
  return previews.get(entry)?.labels ?? entry.badges;
}

// Share one getter across the directory, avoiding a closure per entry. It is
// enumerable so ordinary consumers see the same data as a complete release.
const badgeList = {
  enumerable: true,
  get(this: TechniqueEntry) {
    const info = previews.get(this)!;
    if (!info.badges) {
      const list = new Array<TechniqueBadge>(info.labels.length);
      for (let i = 0; i < list.length; i++) list[i] = info.read(this.operatorName, info.start + i);
      info.labels = list;
      info.badges = list;
    }
    return info.badges;
  },
};

function badgeReader(rows: TechniqueRows) {
  const quote = quoteReader(rows.quotes);
  return (name: string, row: number): TechniqueBadge => {
    const source = rows.sources[index(rows.source, row)];
    const label = rows.labels[index(rows.label, row)];
    const end = index(rows.last, row);
    return {
      label,
      ...(typeof source === 'number' ? { skillNumber: source } : {}),
      skillIconPath: Object.hasOwn(rows.icons, row) ? rows.icons[row]
        : typeof source === 'number' ? getSkillIconPath(name, label) : null,
      talentLabel: typeof source === 'number' ? null : source,
      sourceText: quote(index(rows.quote, row)),
      matchedKeyword: rows.keywords[index(rows.first, row)],
      matchedKeywordEnd: rows.keywords[end >> 1],
      highlightSeparately: Boolean(end & 1),
    };
  };
}

/** Called by the page after the shared header columns have been unpacked. */
export function restoreTechniquePage<P extends TechniquePage>(page: P | TechniqueHeaders): P | TechniquePage {
  if (!('__techniqueRows' in page)) return page;
  const { __techniqueRows: rows, ...rest } = page;
  const portraits = rows.operators.map(([name, rarity], i) =>
    rows.portraits[i] ?? getOperatorIconPath({ name, rarity }));
  const branchIcons = rows.branches.map(getBranchIconPath);
  const read = badgeReader(rows);
  const sources = rows.sources.map(value => ({ talentLabel: typeof value === 'number' ? null : value }));
  let cursor = 0;
  let badge = 0;

  function nextEntry(): TechniqueEntry {
    const flags = index(rows.entries, cursor);
    const count = index(rows.counts, cursor++);
    const operator = flags >> 2;
    const [operatorName, rarity, branch] = rows.operators[operator];
    const start = badge;
    const labels = new Array<Source>(count);
    for (let i = 0; i < count; i++) labels[i] = sources[index(rows.source, badge++)];
    const entry = Object.defineProperty({
      operatorName,
      operatorIconPath: portraits[operator],
      branchIconPath: branchIcons[branch],
      branchName: rows.branches[branch],
      viaBranch: Boolean(flags & 2),
      rarity,
    }, 'badges', badgeList) as TechniqueEntry;
    entry.hasM3MainPriority = Boolean(flags & 1);
    previews.set(entry, { labels, start, read });
    return entry;
  }

  const groups = page.groups.map(group => ({ ...group, entries: Array.from({ length: group.entries }, nextEntry) }));
  return { ...rest, groups };
}
