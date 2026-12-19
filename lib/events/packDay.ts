import { formatShortDate } from '@/lib/i18n/dateFormat';
import { SERVER_TIME } from '@/lib/time/servers.mjs';
/** The day an ISO time falls on in its region's server time, in `locale` (useSiteLocale). */
export function packDay(iso: string, locale: string, { exclusiveEnd = false, region }: { exclusiveEnd?: boolean; region?: string } = {}): string {
  const server = region === 'CN' ? 'cn' : region === 'JP' ? 'jp' : region === 'KR' ? 'kr' : 'en';
  const instant = Date.parse(iso);
  return Number.isFinite(instant)
    ? formatShortDate(instant - (exclusiveEnd ? 1 : 0), locale, { timeZone: SERVER_TIME[server].timeZone })
    : iso;
}
