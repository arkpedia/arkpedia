import { packPageProps } from '@/lib/content/pageRows';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { friendOperatorsFromMap, type FriendOperator } from './friendCatalogue';
import type { CardOutfit } from './portraits';

interface Catalogue<S extends CardOutfit> {
  skins: S[];
  operators?: FriendOperator[];
  __contentTables?: Record<string, unknown> & { 'game-account-map': GameAccountMap };
}

type IndexedCatalogue<S extends CardOutfit> = Required<Omit<Catalogue<S>, 'operators'>> & {
  __operatorClasses: (string | null)[];
};

/** AccountActions also reads the raw response. Keep every table and the release
 * in place, and only omit a roster reproducible from that exact character map. */
function shareOperators<S extends CardOutfit>(props: Catalogue<S>): Catalogue<S> | IndexedCatalogue<S> {
  const { operators, ...rest } = props;
  const { __contentTables } = props;
  const map = __contentTables?.['game-account-map'];
  if (!__contentTables || !map?.chars || !Array.isArray(operators) || !operators.length ||
      !operators.every(row => row && (row.className === null || typeof row.className === 'string'))) return props;
  const classes = operators.map(row => row.className);
  try {
    // Includes order, custom portraits, skill counts, every module and future fields.
    if (JSON.stringify(friendOperatorsFromMap(map, classes)) !== JSON.stringify(operators)) return props;
  } catch {
    // An older map may be unable to supply the catalogue. Its published rows still work.
    return props;
  }
  return { ...rest, __contentTables, __operatorClasses: classes };
}

export function packAccountPage(props: Catalogue<CardOutfit>) {
  return packPageProps(shareOperators(props), ['skins']);
}

export function restoreAccountPage<S extends CardOutfit>(props: Catalogue<S> | IndexedCatalogue<S>): Catalogue<S> {
  if (!('__operatorClasses' in props)) return props;
  const { __operatorClasses, ...rest } = props;
  return { operators: friendOperatorsFromMap(props.__contentTables['game-account-map'], __operatorClasses), ...rest };
}
