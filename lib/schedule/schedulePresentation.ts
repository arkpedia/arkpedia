import { serverBannerPresentation, serverEventPresentation } from '@/lib/events/serverPresentation';
import type { OfficialNames } from '@/lib/i18n/useOfficialMaterial';
import type { RegionalSchedule } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';

interface PresentationSource {
  schedule: RegionalSchedule | undefined;
  globalSchedule: RegionalSchedule | undefined;
  server: GameServer;
  official: OfficialNames;
  now: number;
  announcedEvents?: ReadonlyMap<string, string>;
}

/** The event list, calendar and drawer use the same title and poster. Announced
 * events may use their regional art early, while banners wait for opening. */
export function schedulePresentation({ schedule, globalSchedule, server, official, now, announcedEvents }: PresentationSource) {
  return (row: { name: string; bannerName?: string; poster: string | null }) => {
    const banner = row.bannerName;
    const window = banner ? schedule?.banners?.[banner] : schedule?.events?.[row.name];
    const announced = !banner && window?.status === 'announced';
    const visible = window && (announced || Date.parse(window.startAt) <= now) ? window : undefined;
    const own = banner
      ? serverBannerPresentation(visible, globalSchedule?.banners?.[banner], server, banner)
      : serverEventPresentation(visible, server);
    const localized = banner ? official.banner(banner) : official.event(row.name);
    return {
      name: own.name ?? localized?.name ?? announcedEvents?.get(row.name),
      art: banner && server !== 'en' ? own.art : own.art ?? (server === 'en' && visible && row.poster ? undefined : localized?.art),
      lang: own.name ? own.lang : !localized?.name && announcedEvents?.has(row.name) ? 'en' : official.lang,
    };
  };
}
