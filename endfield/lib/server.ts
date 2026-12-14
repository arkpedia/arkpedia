import { formatCountdown } from '@/lib/schedule/opsSchedules';
import { DAY_MS, HOUR_MS } from '@/lib/time/servers.mjs';

// Gryphline's global servers keep these offsets year round. Daily refresh is 04:00
// on each server. Event opening and closing times can differ.
// https://endfield.gryphline.com/en-us/news/4493
export const servers = {
  americas: { name: 'Americas / Europe', offset: -5 },
  asia: { name: 'Asia', offset: 8 },
} as const;
export type Server = keyof typeof servers;
export const resetHour = 4;
export const resetTime = String(resetHour).padStart(2, '0') + ':00';

export function serverZone(server: Server) {
  const { offset } = servers[server];
  return `UTC${offset < 0 ? '−' : '+'}${Math.abs(offset)}`;
}

export function serverTime(now: number, server: Server) {
  const offset = servers[server].offset * HOUR_MS;
  const calendar = new Date(now + offset);
  const clock = calendar.toISOString().slice(11, 16);
  const boundary = calendar.setUTCHours(resetHour, 0, 0, 0) - offset;
  const reset = boundary > now ? boundary : boundary + DAY_MS;
  return { clock, reset, remaining: formatCountdown(reset - now) };
}

// Let the device apply daylight saving for the instant of the next reset.
export function localReset(reset: number, timeZone?: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  }).format(reset);
}
