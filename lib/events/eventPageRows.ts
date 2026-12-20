import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import { operatorHref } from '@/lib/operators/operatorHref';
import { packSkinArtwork, restoreSkinArtwork } from '@/lib/skins/skinArtworkRows';
import type { Skin } from '@/lib/skins/skinTypes';
import type { ChibiModel } from '@/lib/operators/chibi';
import type { ResolvedTicket } from '@/components/events/RewardTriggers';

type Dates = [Skin['release'], number | null, number | null];
type ModelPath = [number, string];
type OutfitId = string | number;
type Choice = ResolvedTicket['operators'][number] | string;
type Chibi = { model: ChibiModel | ModelPath };
type Item = { name: string; iconPath: string | null | 0 };
type ItemGroup = { items: Item[] };
type Summary = { rows: ItemGroup[] };
type PackGroup = { packs: { contents: Item[] }[] };
type Outfit = Omit<Skin, 'release' | 'code' | 'seriesImage' | 'dynamic' | 'alternate'> & {
  release: Skin['release'] | number;
  code: Skin['code'] | number;
  seriesImage: Skin['seriesImage'] | 0;
  dynamic?: Skin['dynamic'] | ModelPath;
  alternate?: Skin['alternate'] | ModelPath;
};

/** Only these fields change on the way to the event reader. The date and
 * asset dictionaries belong to this response, including its release pins. */
interface EventPage {
  skins: Outfit[];
  outfitShops?: { skinIds: OutfitId[]; featuredIds?: OutfitId[] }[];
  tickets?: Record<string, { operators: Choice[] }>;
  dormChibis?: Chibi[];
  returningChibis?: Chibi[];
  rewardStores?: (ItemGroup | PackedPage)[];
  summary?: Summary | PackedPage | null;
  extras?: { packs: (PackGroup | PackedPage)[] };
  __eventDetails?: { version: 1; dates: Dates[]; codes: string[]; roots: string[] };
}

function dictionary<T>() {
  const entries = new Map<string, number>();
  const values: T[] = [];
  return {
    values,
    add(value: T) {
      const key = JSON.stringify(value);
      const known = entries.get(key);
      if (known !== undefined) return known;
      entries.set(key, values.length);
      return values.push(value) - 1;
    },
  };
}

function ticketOperator(name: string) {
  const slug = encodeURIComponent(name);
  return { name, iconPath: `/six-star-icons/${slug}%20-%20Base.webp`, href: operatorHref(name, null) };
}

function chibiModel(path: string): ChibiModel {
  const texture = path.slice(path.lastIndexOf('/') + 1) + '.png';
  return {
    skeleton: path + '.skel', atlas: path + '.atlas',
    textures: { [texture]: path + '.png' }, premultipliedAlpha: false,
  };
}

const seriesIcon = (name: string) => `/skin-series-logos/${name}.webp`;
const materialIcon = (name: string) => `/material-icons/${name}.webp`;

function mapPackItems(group: PackGroup, map: (item: Item) => Item) {
  return { ...group, packs: group.packs.map(pack =>
    Array.isArray(pack?.contents) ? { ...pack, contents: pack.contents.map(map) } : pack) };
}

/** Each inventory preserves its own order, duplicates, absent lists and
 * literal overrides. Short rows may be shared with the Next router cache. */
function mapLists(page: EventPage, map: {
  id: (id: OutfitId) => OutfitId;
  choice: (choice: Choice) => Choice;
  chibi: (row: Chibi) => Chibi;
  items: (group: ItemGroup | PackedPage) => ItemGroup | PackedPage;
  summary: (summary: Summary | PackedPage) => Summary | PackedPage;
  packs: (group: PackGroup | PackedPage) => PackGroup | PackedPage;
}) {
  const result = { ...page };
  if (Array.isArray(page.outfitShops)) result.outfitShops = page.outfitShops.map(shop => shop && ({
    ...shop,
    ...(Array.isArray(shop.skinIds) ? { skinIds: shop.skinIds.map(map.id) } : {}),
    ...(Array.isArray(shop.featuredIds) ? { featuredIds: shop.featuredIds.map(map.id) } : {}),
  }));
  if (page.tickets) result.tickets = Object.fromEntries(Object.entries(page.tickets).map(([key, ticket]) =>
    [key, Array.isArray(ticket?.operators) ? { ...ticket, operators: ticket.operators.map(map.choice) } : ticket]));
  for (const key of ['dormChibis', 'returningChibis'] as const) {
    if (Array.isArray(page[key])) result[key] = page[key].map(map.chibi);
  }
  if (Array.isArray(page.rewardStores)) result.rewardStores = page.rewardStores.map(map.items);
  if (page.summary) result.summary = map.summary(page.summary);
  if (Array.isArray(page.extras?.packs)) result.extras = { ...page.extras, packs: page.extras.packs.map(map.packs) };
  return result;
}

/** Most events feature only a few outfits. Use the existing artwork transport
 * there, reserving extra references for the large Fashion Review catalogues. */
export function packEventPage(page: EventPage) {
  const fallback = () => packSkinArtwork(page, 'skins', ['skins']);
  if (!Array.isArray(page.skins) || page.skins.length < 100 || '__eventDetails' in page
    || (page.tickets && (typeof page.tickets !== 'object' || Array.isArray(page.tickets)))
    || (Array.isArray(page.outfitShops) && page.outfitShops.some(shop => !shop || typeof shop !== 'object' || Array.isArray(shop)))
    || page.skins.some(row => typeof row?.name !== 'string' || typeof row.image === 'number' || typeof row.release === 'number'
      || typeof row.code === 'number' || typeof row.seriesImage === 'number' || Array.isArray(row.dynamic) || Array.isArray(row.alternate))) {
    return fallback();
  }

  const dates = dictionary<Dates>(), codes = dictionary<string>(), roots = dictionary<string>();
  const ids = new Map<string, number>();
  const modelPath = (url: string): ModelPath | string => {
    const index = url.indexOf('/models/');
    if (index < 0) return url;
    const cut = index + '/models/'.length;
    return [roots.add(url.slice(0, cut)), url.slice(cut)];
  };
  const skins = page.skins.map((row, index) => {
    const skin = { ...row };
    if (typeof row.model === 'string') ids.set(`${row.model} / ${row.name}`, index);
    if ((typeof row.release === 'string' || row.release === null) && row.cnReleaseAt !== undefined && row.globalReleaseAt !== undefined) {
      skin.release = dates.add([row.release, row.cnReleaseAt, row.globalReleaseAt]);
      skin.cnReleaseAt = skin.globalReleaseAt = 0;
    }
    if (typeof row.code === 'string' && row.code.endsWith('/' + row.name)) {
      skin.code = codes.add(row.code.slice(0, row.code.length - row.name.length));
    }
    if (typeof row.series === 'string' && row.seriesImage === seriesIcon(row.series)) skin.seriesImage = 0;
    for (const key of ['dynamic', 'alternate'] as const) {
      if (typeof row[key] === 'string') skin[key] = modelPath(row[key]);
    }
    return skin;
  });

  let valid = true;
  const item = (row: Item): Item => {
    if (row?.iconPath === 0) valid = false;
    return typeof row?.name === 'string' && row.iconPath === materialIcon(row.name) ? { ...row, iconPath: 0 } : row;
  };
  const mapped = mapLists({ ...page, skins }, {
    id(id) {
      if (typeof id === 'number') { valid = false; return id; }
      return ids.get(id) ?? id;
    },
    choice(op) {
      if (typeof op === 'string') { valid = false; return op; }
      return typeof op?.name === 'string' && op.name.isWellFormed()
        && JSON.stringify(op) === JSON.stringify(ticketOperator(op.name)) ? op.name : op;
    },
    chibi(row) {
      if (Array.isArray(row?.model)) { valid = false; return row; }
      const url = row?.model?.skeleton;
      if (typeof url !== 'string' || !url.includes('/models/')) return row;
      const path = url.slice(0, -'.skel'.length);
      if (JSON.stringify(row.model) !== JSON.stringify(chibiModel(path))) return row;
      const ref = modelPath(path);
      return Array.isArray(ref) ? { ...row, model: ref } : row;
    },
    items(group) {
      if (!Array.isArray(group?.items) || '__rowFields' in group) { valid = false; return group; }
      return packPageProps({ ...group, items: group.items.map(item) }, ['items']);
    },
    summary(summary) {
      if (!Array.isArray(summary.rows) || '__rowFields' in summary || summary.rows.some(row => !Array.isArray(row?.items))) {
        valid = false;
        return summary;
      }
      const rows = summary.rows.map(group => ({ ...group, items: group.items.map(item) }));
      return packPageProps({ ...summary, rows }, ['rows']);
    },
    packs(group) {
      if (!Array.isArray(group?.packs) || '__rowFields' in group) { valid = false; return group; }
      return packPageProps(mapPackItems(group, item), ['packs']);
    },
  });
  if (!valid) return fallback();
  const __eventDetails = { version: 1 as const, dates: dates.values, codes: codes.values, roots: roots.values };
  const packed = packSkinArtwork({ ...mapped, __eventDetails }, 'skins', ['skins']);
  return '__rowFields' in packed && packed.__rowFields.includes('skins') ? packed : fallback();
}

export function restoreEventPage(page: EventPage) {
  const props = restoreSkinArtwork(page);
  if (props.__eventDetails?.version !== 1) return props;
  const { __eventDetails: { dates, codes, roots }, ...rest } = props;
  const modelPath = ([index, suffix]: ModelPath) => roots[index] + suffix;
  const item = (row: Item) => row?.iconPath === 0 ? { ...row, iconPath: materialIcon(row.name) } : row;
  const items = (group: ItemGroup) => ({ ...group, items: group.items.map(item) });
  // Marked outfits are fresh rows from the shared column reader. Other
  // nested records are copied by mapLists before their fields are changed.
  for (const skin of rest.skins) {
    if (typeof skin.release === 'number') [skin.release, skin.cnReleaseAt, skin.globalReleaseAt] = dates[skin.release];
    if (typeof skin.code === 'number') skin.code = codes[skin.code] + skin.name;
    if (skin.seriesImage === 0) skin.seriesImage = seriesIcon(skin.series);
    for (const key of ['dynamic', 'alternate'] as const) {
      if (Array.isArray(skin[key])) skin[key] = modelPath(skin[key]);
    }
  }
  return mapLists(rest, {
    id: id => typeof id === 'number' ? `${rest.skins[id].model} / ${rest.skins[id].name}` : id,
    choice: op => typeof op === 'string' ? ticketOperator(op) : op,
    chibi: row => Array.isArray(row?.model) ? { ...row, model: chibiModel(modelPath(row.model)) } : row,
    items: raw => items(unpackPageProps<ItemGroup>(raw)),
    summary(raw) {
      const summary = unpackPageProps<Summary>(raw);
      return { ...summary, rows: summary.rows.map(items) };
    },
    packs: raw => mapPackItems(unpackPageProps<PackGroup>(raw), item),
  });
}
