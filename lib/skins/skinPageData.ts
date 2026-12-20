import type { PlannedSkin } from '@/lib/pulls/skins';
import { regionalSkinWindows, withLightRegionalTable, type RegionalSchedules } from '@/lib/time/regional';
import type { SkinWindow } from './skinAvailability';
import type { Skin } from './skinTypes';

interface SkinTables {
  __contentTables?: { 'regional-schedules'?: RegionalSchedules };
}

interface GalleryData extends SkinTables {
  skins: Skin[];
  availabilityWindows: SkinWindow[];
}

/** Every server starts from the catalogue reconciled with Global's notices.
 * Resolve those additions and corrections once and send the result, including
 * the gallery's inventory links. Other servers still apply their own windows. */
export function galleryPageData<P extends GalleryData>(props: P): P {
  const official = props.__contentTables?.['regional-schedules']?.servers.en?.skinWindows ?? [];
  const rewards = [...props.availabilityWindows, ...official].filter(window => window.kind === 'reward');
  const light = withLightRegionalTable({
    ...props,
    skins: props.skins.map(skin => skin.seriesImage ? { ...skin, seriesImage: null } : skin),
  }, {
    events: rewards.map(window => window.event),
    skinReleases: rewards.flatMap(window => window.skinIds),
  });
  const table = light.__contentTables?.['regional-schedules'];
  const global = table?.servers.en;
  const availabilityWindows = regionalSkinWindows(light.availabilityWindows, global, 'en');
  if (!table || !global) return { ...light, availabilityWindows };
  const { skinWindows: _sales, ...rest } = global;
  return {
    ...light,
    availabilityWindows,
    __contentTables: { ...light.__contentTables, 'regional-schedules': { ...table, servers: { ...table.servers, en: rest } } },
  };
}

/** Both planners already have their catalogue in release order. Their shop
 * lookups use the sale's own source and every inventory ID, while only the
 * gallery dialog shows the inventory reference and acquisition details. */
export function plannerSkinPageData<P extends SkinTables & ({ catalogue: PlannedSkin[] } | { skinCatalogue: PlannedSkin[] })>(props: P): P {
  const skin = ({ releaseDate: _date, ...item }: PlannedSkin) => item;
  const page = 'catalogue' in props
    ? { ...props, catalogue: props.catalogue.map(skin) }
    : { ...props, skinCatalogue: props.skinCatalogue.map(skin) };
  const tables = props.__contentTables;
  const table = tables?.['regional-schedules'];
  if (!table) return page;
  const servers = Object.fromEntries(Object.entries(table.servers).map(([key, schedule]) => {
    if (!schedule) return [key, schedule];
    const skinWindows = schedule.skinWindows?.map(({ inventorySource: _inventory, details: _details, ...sale }) => sale);
    return [key, { ...schedule, sources: {}, ...(skinWindows ? { skinWindows } : {}) }];
  }));
  return { ...page, __contentTables: { ...tables, 'regional-schedules': { ...table, servers } } };
}
