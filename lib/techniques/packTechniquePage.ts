import { packPageProps, unpackPageProps } from '../content/pageRows';
import { getOperatorIconPath } from '../operators/operatorIcon';
import { getSkillIconPath } from '../operators/operatorIconPaths';
import { packQuotePhrases } from './packQuotePhrases';
import { FIRST_LONG_CODE, SHORT_CODES } from './quotePhrases';
import {
  restoreTechniquePage, techniqueSources,
  type GroupHeader, type OperatorRow, type TechniqueHeaders, type TechniquePage,
} from './techniquePage';

function directory<T>() {
  const items: T[] = [];
  const ids = new Map<T, number>();
  return {
    items,
    id(value: T) {
      const known = ids.get(value);
      if (known !== undefined) return known;
      ids.set(value, items.length);
      return items.push(value) - 1;
    },
  };
}

/** Exclude separators, surrogates and escape-sensitive characters. */
function code(id: number) {
  if (id < 0 || id + FIRST_LONG_CODE >= 0x2000) throw new RangeError('Technique index out of range');
  return SHORT_CODES[id] ?? String.fromCharCode(id + FIRST_LONG_CODE);
}

function packDirectory({ groups }: TechniquePage): TechniqueHeaders | undefined {
  const operators: OperatorRow[] = [];
  const names = directory<string>();
  const branches = directory<string | null>();
  const labels = directory<string>();
  const keywords = directory<string | null>();
  const quotes = directory<string>();
  const sources = directory<number | string>();
  const portraits: Record<number, string> = {};
  const icons: Record<number, string | null> = {};
  let entries = '', counts = '', source = '', label = '', quote = '', first = '', last = '';
  const headers: GroupHeader[] = [];

  for (const group of groups) {
    headers.push({ ...group, entries: group.entries.length });
    for (const entry of group.entries) {
      const { operatorName: name, rarity, badges } = entry;
      const op = names.id(name);
      if (op === operators.length) {
        operators.push([name, rarity, branches.id(entry.branchName)]);
        if (entry.operatorIconPath !== getOperatorIconPath({ name, rarity })) portraits[op] = entry.operatorIconPath;
      }
      entries += code(op * 4 + (entry.viaBranch ? 2 : 0) + (entry.hasM3MainPriority ? 1 : 0));
      counts += code(badges.length);
      for (const badge of badges) {
        const origin = badge.talentLabel ?? badge.skillNumber;
        if (origin === undefined || !badge.sourceText) return;
        const icon = typeof origin === 'number' ? getSkillIconPath(name, badge.label) : null;
        if (badge.skillIconPath !== icon) icons[source.length] = badge.skillIconPath;
        source += code(sources.id(origin));
        label += code(labels.id(badge.label));
        quote += code(quotes.id(badge.sourceText));
        first += code(keywords.id(badge.matchedKeyword));
        last += code(keywords.id(badge.matchedKeywordEnd) * 2 + (badge.highlightSeparately ? 1 : 0));
      }
    }
  }
  const phrases = packQuotePhrases(quotes.items);
  if (!phrases) return;
  return {
    groups: headers,
    __techniqueRows: {
      operators, portraits, branches: branches.items, entries, counts,
      sources: sources.items, labels: labels.items, keywords: keywords.items, quotes: phrases,
      icons, source, label, quote, first, last,
    },
  };
}

/** Test the real consumer on each finalized response, including warm cache hits.
 * Never lose new badge columns, a literal path or the pre-open source filter. */
function matches(original: string, serialized: string) {
  const headers = unpackPageProps<TechniqueHeaders>(JSON.parse(serialized));
  const restored = restoreTechniquePage(headers);
  for (const group of restored.groups) for (const entry of group.entries) {
    const preview = techniqueSources(entry);
    const badges = entry.badges;
    if (preview.length !== badges.length || preview.some((item, i) => item.talentLabel !== badges[i].talentLabel)) return false;
  }
  return JSON.stringify(restored) === original;
}

export function packTechniquePage<P extends TechniquePage>(page: P) {
  const fallback = packPageProps(page, ['groups'], {
    indexText: ['sourceText', 'operatorIconPath', 'skillIconPath', 'operatorName', 'label'],
  });
  try {
    const rows = packDirectory(page);
    if (rows) {
      const wire = packPageProps<TechniqueHeaders>({ ...page, ...rows }, ['groups']);
      const serialized = JSON.stringify(wire);
      if (Buffer.byteLength(serialized) < Buffer.byteLength(JSON.stringify(fallback))
        && matches(JSON.stringify(page), serialized)) return wire;
    }
  } catch {
    // An unfamiliar release can always use the original lossless transport.
  }
  return fallback;
}
