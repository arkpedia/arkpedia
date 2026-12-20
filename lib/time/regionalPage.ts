import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { RegionalSchedule, RegionalSchedules } from './regional';

// withContentPage attaches these after the page builder has returned.
interface Tables {
  'regional-schedules'?: RegionalSchedules;
  headhunting_banners?: HeadhuntingBanner[];
}

function tablesOf(props: object) {
  return (props as { __contentTables?: Tables }).__contentTables;
}

/** Never align rows across servers. A local inventory, event, banner or reward
 * can be absent on Global, have different dates, or be in a different order. */
export function mapRegionalSchedules<P extends object>(
  props: P, transform: (schedule: RegionalSchedule) => RegionalSchedule | PackedPage,
): P {
  const tables = tablesOf(props);
  const table = tables?.['regional-schedules'];
  if (!table?.servers) return props;
  let changed = false;
  const servers = Object.fromEntries(Object.entries(table.servers).map(([server, schedule]) => {
    const next = schedule && transform(schedule);
    if (next !== schedule) changed = true;
    return [server, next];
  }));
  return changed ? { ...props, __contentTables: { ...tables, 'regional-schedules': { ...table, servers } } } : props;
}

export function packRegionalPage<P extends object>(props: P): P {
  const page = mapRegionalSchedules(props, schedule =>
    packPageProps(schedule, ['events', 'banners', 'skinWindows', 'skinReleases', 'rewardWindows']));
  const tables = tablesOf(page);
  if (!tables?.headhunting_banners) return page;
  return { ...page, __contentTables: packPageProps(tables, ['headhunting_banners']) };
}

export function restoreRegionalPage<P extends object>(props: P): P {
  const tables = tablesOf(props);
  const page = tables && '__rowFields' in tables ? { ...props, __contentTables: unpackPageProps(tables) } : props;
  return mapRegionalSchedules(page, schedule => unpackPageProps(schedule));
}
