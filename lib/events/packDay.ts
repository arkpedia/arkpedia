import { SERVER_TIME } from '@/lib/time/servers.mjs';
/** The day an ISO time falls on in its region's server time, in `locale` (useSiteLocale). */
export function packDay(iso: string, locale: string, { exclusiveEnd = false, region }: { exclusiveEnd?: boolean; region?: string } = {}): string {
  const server = region === 'CN' ? 'cn' : region === 'JP' ? 'jp' : region === 'KR' ? 'kr' : 'en';
  return Number.isNaN(Date.parse(iso)) ? iso : new Date(Date.parse(iso) - (exclusiveEnd ? 1 : 0)).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: SERVER_TIME[server].timeZone });
}
