import type { StatisticsOperator } from '@/components/community/statisticsModel';
import { packPageProps } from '@/lib/content/pageRows';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { artPath } from '@/lib/tier-list/catalogue';

type StatisticsProps = { operators: StatisticsOperator[] };
type OperatorWire = Omit<StatisticsOperator, 'skillIcons'> & { skillIcons?: StatisticsOperator['skillIcons'] | string };
type StatisticsWire = { operators: OperatorWire[]; __rankingArt: true };
const illustration = (op: OperatorWire) => artPath(op.name, op.rarity, 'Elite 2');
const skillPrefix = (name: string) => `/skill-icons/${encodeURIComponent(name)}%20-%20`;

/** Empty icon/art fields and string skill lists are reserved only in this
 * transport. Keep older payloads containing those literal values untouched. */
function canShorten(op: StatisticsOperator) {
  if (!op || !op.icon || typeof op.icon !== 'string') return false;
  if (op.art != null && (!op.art || typeof op.art !== 'string')) return false;
  return op.skillIcons == null || Array.isArray(op.skillIcons);
}

/** Joined filenames are unambiguous for URL-encoded paths. Keep mixed or
 * custom lists intact, including any unpublished skill slots. */
function encodeSkills(name: string, icons: (string | null)[]) {
  const prefix = skillPrefix(name);
  const filenames: string[] = [];
  for (const icon of icons) {
    if (typeof icon !== 'string' || !icon.startsWith(prefix) || !icon.endsWith('.webp') || icon.includes('|')) return icons;
    filenames.push(icon.slice(prefix.length, -5));
  }
  return filenames.join('|');
}

export function encodeStatisticsProps(props: StatisticsProps) {
  if (!Array.isArray(props.operators) || !props.operators.every(canShorten)) return props;
  const operators = props.operators.map(op => {
    if (typeof op.name !== 'string' || !op.name.isWellFormed()) return op;
    const row: OperatorWire = { ...op };
    if (op.icon === getOperatorIconPath(op)) row.icon = '';
    if (op.art === illustration(op)) row.art = '';
    if (op.skillIcons?.length) row.skillIcons = encodeSkills(op.name, op.skillIcons);
    return row;
  });
  const wire: StatisticsWire = { ...props, operators, __rankingArt: true };
  const packed = packPageProps(wire, ['operators']);
  return '__rowFields' in packed ? packed : props;
}

export function restoreStatisticsProps(props: StatisticsProps | StatisticsWire): StatisticsProps {
  if (!('__rankingArt' in props)) return props;
  const { __rankingArt, ...page } = props;
  // The row decoder just created these objects. Nested arrays may still be shared.
  for (const op of page.operators) {
    if (op.icon === '') op.icon = getOperatorIconPath(op);
    if (op.art === '') op.art = illustration(op);
    if (typeof op.skillIcons === 'string') {
      const prefix = skillPrefix(op.name);
      op.skillIcons = op.skillIcons.split('|').map(name => [prefix, name, '.webp'].join(''));
    }
  }
  return page as StatisticsProps;
}
