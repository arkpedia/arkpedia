export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 500;

// Simple equirectangular projection: longitude -180..180 -> x 0..width,
// latitude 90..-90 -> y 0..height.
export function project(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng + 180) / 360) * MAP_WIDTH;
  const y = ((90 - lat) / 180) * MAP_HEIGHT;
  return { x, y };
}

export type EventStatus = 'upcoming' | 'live' | 'ended';

export function eventEndTime(startTime: string, endTime?: string): number {
  return endTime ? Date.parse(endTime) : Date.parse(startTime) + 24 * 60 * 60 * 1000;
}

export function getEventStatus(startTime: string, endTime: string | undefined, now: number): EventStatus {
  const start = Date.parse(startTime);
  const end = eventEndTime(startTime, endTime);
  if (now < start) return 'upcoming';
  if (now >= start && now <= end) return 'live';
  return 'ended';
}

/** The time until `startTime` as whole days and hours, hours and minutes, or minutes: the
 *  short form a pin or a list row shows. Null once it has started. The words are the
 *  page's (COMMON_TEXT countdown.short.*, through useShortCountdown). */
export type CountdownParts = { days: number; hours: number } | { hours: number; minutes: number } | { minutes: number };
export function countdownParts(startTime: string, now: number): CountdownParts | null {
  const diffMs = new Date(startTime).getTime() - now;
  if (diffMs <= 0) return null;

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) return { days, hours };
  if (hours > 0) return { hours, minutes };
  return { minutes };
}

