import { packPageProps } from '@/lib/content/pageRows';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { packAccountTables, restoreAccountTables, type AccountTables, type PackedAccountTables } from './accountPageTables';
import { friendOperatorsFromMap, type FriendOperator, type FriendSkin } from './friendCatalogue';
import type { CardOutfit } from './portraits';

interface Catalogue<S extends CardOutfit> {
  skins: S[];
  operators?: FriendOperator[];
  __contentTables?: AccountTables;
}

type IndexedCatalogue<S extends CardOutfit> = Required<Omit<Catalogue<S>, 'operators'>> & {
  __operatorClasses: (string | null)[];
};

/** Only omit a roster reproducible from this exact character map. */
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

type Outfit = CardOutfit & Partial<FriendSkin>;
type SkinRow = [character: number, brand: number, number: number, series: number, name: string, image?: string | null];
type Models = Record<number, string | [url: string]>;
interface SkinRows {
  brands: string[];
  series: string[];
  rows: (SkinRow | Outfit)[];
  prefix: string;
  dynamic: Models;
  alternate: Models;
}
interface AccountWire {
  __accountCatalogue: 1;
  __operatorClasses: [names: (string | null)[], indices: number[]];
  __contentTables: PackedAccountTables;
  skins: SkinRows;
}

const rarityWords = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
const illustration = (char: GameAccountMap['chars'][string], name: string) =>
  ['/', rarityWords[char.rarity!], '-star-skins/', char.name, ' - ', name, '.webp'].join('');

function modelUrl(prefix: string, id: string, revision: string, alternate: boolean) {
  return [prefix, id.replace(/[@#]/g, '_'), alternate ? '_sp_dyn/' : '/', revision, '/model.json'].join('');
}

function compactSkins(skins: Outfit[], chars: GameAccountMap['chars']): SkinRows {
  const positions = new Map(Object.keys(chars).map((key, i) => [key, i]));
  const prefix = skins.find(s => s.dynamic?.includes('/models/'))?.dynamic?.match(/^.*?\/models\//)?.[0] ?? '';
  const dynamic: Models = {}, alternate: Models = {};
  const brands: string[] = [], series: string[] = [];
  function index(list: string[], name: string) {
    const i = list.indexOf(name);
    return i === -1 ? list.push(name) - 1 : i;
  }
  const rows = skins.map((skin, i): SkinRow | Outfit => {
    const match = /^([^@]+)@([^#]+)#(\d+)$/.exec(skin.id);
    if (!match || typeof skin.series !== 'string') return skin;
    const [, key, brand, number] = match;
    const char = chars[key], position = positions.get(key);
    if (position === undefined || char.name !== skin.model) return skin;
    const row: SkinRow = [position, index(brands, brand), Number(number), index(series, skin.series), skin.name];
    if (skin.image !== illustration(char, skin.name)) row.push(skin.image);
    for (const field of ['dynamic', 'alternate'] as const) {
      const url = skin[field];
      if (!url) continue;
      const revision = url.split('/').at(-2);
      const entries = field === 'dynamic' ? dynamic : alternate;
      entries[i] = revision && modelUrl(prefix, skin.id, revision, field === 'alternate') === url ? revision : [url];
    }
    return row;
  });
  return { brands, series, rows, prefix, dynamic, alternate };
}

function restoreSkins(data: SkinRows, chars: GameAccountMap['chars']): Outfit[] {
  const keys = Object.keys(chars);
  const model = (id: string, entry: Models[number] | undefined, alternate: boolean) =>
    !entry ? null : Array.isArray(entry) ? entry[0] : modelUrl(data.prefix, id, entry, alternate);
  return data.rows.map((row, i) => {
    if (!Array.isArray(row)) return row;
    const [position, brand, number, series, name, image] = row;
    const key = keys[position], char = chars[key];
    const id = [key, '@', data.brands[brand], '#', number].join('');
    return {
      id, name, model: char.name, series: data.series[series],
      image: image === undefined ? illustration(char, name) : image,
      dynamic: model(id, data.dynamic[i], false), alternate: model(id, data.alternate[i], true),
    };
  });
}

export function packAccountPage(props: Catalogue<CardOutfit>) {
  const shared = shareOperators(props);
  if ('__operatorClasses' in shared && Array.isArray(shared.skins) && shared.skins.length >= 10) {
    try {
      const tables = packAccountTables(shared.__contentTables);
      if (tables) {
        const chars = shared.__contentTables['game-account-map'].chars;
        const skins = compactSkins(shared.skins, chars);
        if (JSON.stringify(restoreSkins(skins, chars)) === JSON.stringify(shared.skins)) {
          const classes = [...new Set(shared.__operatorClasses)];
          const wire: AccountWire = {
            ...shared, __accountCatalogue: 1, skins, __contentTables: tables,
            __operatorClasses: [classes, shared.__operatorClasses.map(c => classes.indexOf(c))],
          };
          return wire;
        }
      }
    } catch { /* Older or unsupported shapes keep the existing row transport. */ }
  }
  return packPageProps(shared, ['skins']);
}

export function restoreAccountPage<S extends CardOutfit>(props: Catalogue<S> | IndexedCatalogue<S> | AccountWire): Catalogue<S> {
  if (!('__operatorClasses' in props)) return props;
  if ('__accountCatalogue' in props) {
    const { __accountCatalogue, __operatorClasses, ...rest } = props;
    const tables = restoreAccountTables(props.__contentTables);
    const map = tables['game-account-map'];
    const [names, indices] = __operatorClasses;
    const operators = friendOperatorsFromMap(map, indices.map(i => names[i]));
    return { operators, ...rest, skins: restoreSkins(props.skins, map.chars) as S[], __contentTables: tables };
  }
  const { __operatorClasses, ...rest } = props;
  return { operators: friendOperatorsFromMap(props.__contentTables['game-account-map'], __operatorClasses), ...rest };
}
