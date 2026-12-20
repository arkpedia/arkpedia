import { eventMusic, type PageMusicTable } from '@/lib/music/pageMusic';
import type { SkinCollection } from '@/lib/pulls/skinCollections';
import { regionalScheduleSlice, type RegionalSchedules } from '@/lib/time/regional';

interface EventPage {
  name: string;
  bannerName: string | null;
  outfitShops?: SkinCollection[];
  __contentTables?: { 'regional-schedules'?: RegionalSchedules; 'page-music'?: PageMusicTable };
}

/** Finalize just this event's tables. Keep each window's own timingSource, status and
 * artwork for the regional views. Only the importer's source-file index is unused. */
export function withRegionalSlice<T extends EventPage>(props: T, sales?: RegionalSchedules): T {
  if (!props.__contentTables) return props;
  const tables = { ...props.__contentTables };
  const music = tables['page-music'];
  if (music) {
    const lobby = eventMusic(props.name, music);
    tables['page-music'] = lobby ? [lobby] : [];
  }
  const table = tables['regional-schedules'];
  if (table?.servers) {
    const regional = regionalScheduleSlice(table, {
      events: [props.name], banners: props.bannerName ? [props.bannerName] : [],
      shops: props.outfitShops ?? [], sales,
    });
    const servers = Object.fromEntries(Object.entries(regional.servers).map(([key, server]) =>
      [key, server && { ...server, sources: {} }]));
    tables['regional-schedules'] = { ...regional, servers };
  }
  return { ...props, __contentTables: tables };
}
