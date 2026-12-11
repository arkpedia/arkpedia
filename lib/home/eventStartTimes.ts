import type { GameEvent } from '@/lib/home/frontPageContent';
import { dateFormat } from '@/lib/i18n/dateFormat';
import { parseGameRangeDays } from '@/lib/schedule/gameWindow';
import { parseInstant, SERVER_TIME, serverInstant, type GameServer } from '@/lib/time/servers.mjs';
import { eventReleaseTiming, preferRegionalWindow, sourcedTiming, type ReleaseTiming, type TimingEvidence } from '@/lib/time/releaseTiming';
import type { BroadcastRegion, OfficialBroadcast } from './officialBroadcasts';

/** Whose schedule a start time is: a game server's event or an official broadcast. */
export type StartSchedule =
  | { kind: 'event'; server: GameServer }
  | { kind: 'broadcast'; game: OfficialBroadcast['game']; region: BroadcastRegion };

export interface EventStartCard {
  title: string;
  /** The event's record name, for its official name in the reader's language; none for a broadcast. */
  event?: string;
  artwork: string | null;
  instant: number;
  schedule: StartSchedule;
  timing: ReleaseTiming;
}

/** The dialog's words in the reader's language (components/schedule/eventStartWords.ts). */
export interface StartWords {
  locale: string;
  schedule: (schedule: StartSchedule) => string;
  timing: (timing: ReleaseTiming) => string;
  /** A 12-hour clock's time with its half of the day. */
  half: (time: string, half: 'am' | 'pm') => string;
  place: (zone: StartZone) => string;
  caption: (parts: { schedule: string; start: string; date: string; time: string }) => string;
}

export type ClockFormat = '12h' | '24h';

type LaunchEvent = Pick<GameEvent, 'name' | 'poster' | 'note' | 'releaseTiming'> & TimingEvidence;

export function gameEventStartCard(event: LaunchEvent & { start: Date }, server: GameServer, regionalWindow?: TimingEvidence): EventStartCard {
  const regional = regionalWindow && preferRegionalWindow(event, regionalWindow, server) ? parseInstant(regionalWindow.startAt) : null;
  const exact = regional ?? parseInstant(event.startAt);
  const timing = regional && regionalWindow ? sourcedTiming(regionalWindow) : event.releaseTiming ?? eventReleaseTiming(event, false);
  return {
    title: event.name.replace(/^\[[^\]]+\]\s*/, ''),
    event: event.name,
    artwork: event.poster,
    instant: (exact ?? event.start).getTime(),
    schedule: { kind: 'event', server: regional ? server : 'en' },
    timing: !exact && timing === 'confirmed' ? 'estimated' : timing,
  };
}

/** Older detail pages can carry just a release day or range. Use the normal
 *  Global opening hour in that case and keep it marked as an estimate. */
export function archiveEventStartCard(event: LaunchEvent & { dateRange: string }, server: GameServer, window?: TimingEvidence): EventStartCard | null {
  const instant = parseInstant(window?.startAt) ?? parseInstant(event.startAt);
  if (instant) return gameEventStartCard({ ...event, start: instant }, server, window);
  const days = parseGameRangeDays(event.dateRange) ?? parseGameRangeDays(`${event.dateRange}–${event.dateRange}`);
  if (!days) return null;
  const { year, month, day } = days.start;
  const start = new Date(serverInstant(year, month, day, SERVER_TIME.en.eventOpenHour, 'en'));
  return gameEventStartCard({ ...event, start }, 'en');
}

export function broadcastStartCard(broadcast: OfficialBroadcast): EventStartCard {
  return {
    title: broadcast.title,
    artwork: broadcast.thumbnail,
    instant: Date.parse(broadcast.startsAt),
    schedule: { kind: 'broadcast', game: broadcast.game, region: broadcast.region },
    timing: 'confirmed',
  };
}

/** Each location keeps its own IANA zone, which is also its message (SCHEDULE_TEXT `place.<zone>`).
 *  Places share a row only when their clocks agree on the event's date, including during DST
 *  transitions. */
export const START_ZONES = [
  'Pacific/Honolulu', 'America/Los_Angeles', 'America/Phoenix', 'America/Mexico_City',
  'America/Chicago', 'America/Bogota', 'America/Lima', 'America/Guayaquil', 'America/Toronto',
  'America/New_York', 'America/Caracas', 'America/Santiago', 'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires', 'America/Asuncion', 'America/Montevideo', 'Europe/London',
  'Europe/Dublin', 'Europe/Lisbon', 'Africa/Casablanca', 'Europe/Berlin', 'Europe/Vienna',
  'Europe/Paris', 'Europe/Amsterdam', 'Europe/Stockholm', 'Europe/Budapest', 'Europe/Rome',
  'Europe/Madrid', 'Europe/Oslo', 'Europe/Belgrade', 'Europe/Brussels', 'Europe/Copenhagen',
  'Europe/Zurich', 'Europe/Warsaw', 'Africa/Johannesburg', 'Europe/Kyiv', 'Europe/Bucharest',
  'Europe/Helsinki', 'Europe/Athens', 'Europe/Sofia', 'Africa/Cairo', 'Asia/Amman', 'Asia/Riyadh',
  'Europe/Istanbul', 'Europe/Minsk', 'Europe/Moscow', 'Asia/Almaty', 'Asia/Tashkent',
  'Indian/Maldives', 'Asia/Kolkata', 'Asia/Ho_Chi_Minh', 'Asia/Bangkok', 'Asia/Vientiane',
  'Asia/Jakarta', 'Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Manila', 'Asia/Shanghai',
  'Australia/Perth', 'Asia/Makassar', 'Asia/Seoul', 'Asia/Tokyo', 'Asia/Jayapura',
  'Australia/Adelaide', 'Australia/Brisbane', 'Australia/Sydney', 'Pacific/Auckland',
] as const;
export type StartZone = typeof START_ZONES[number];

// Morocco restored GMT at 02:00 local time. Browsers with older timezone data
// may still apply the repealed GMT+1 schedule. https://www.cg.gov.ma/en/node/13036
const MOROCCO_GMT_RESTORATION = Date.UTC(2026, 8, 20, 1);

export interface EventStartRow { key: string; time: string; date: string; places: string[] }

const shortDate = (locale: string) => dateFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const utcDate = (locale: string) => dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function formatClock(hour: string, minute: string, format: ClockFormat, words: StartWords): string {
  if (format === '24h') return `${hour}:${minute}`;
  const hour24 = Number(hour);
  return words.half(`${hour24 % 12 || 12}:${minute}`, hour24 < 12 ? 'am' : 'pm');
}

export function startCardCaption({ schedule, timing, instant }: EventStartCard, format: ClockFormat, words: StartWords): string {
  const [hour, minute] = new Date(instant).toISOString().slice(11, 16).split(':');
  return words.caption({
    schedule: words.schedule(schedule),
    start: words.timing(timing),
    date: utcDate(words.locale).format(instant),
    time: formatClock(hour, minute, format, words),
  });
}

export function eventStartRows(instant: number, format: ClockFormat, words: StartWords): EventStartRow[] {
  const rows = new Map<string, EventStartRow>();
  for (const zone of START_ZONES) {
    const timeZone = zone === 'Africa/Casablanca' && instant >= MOROCCO_GMT_RESTORATION ? 'UTC' : zone;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(instant);
    const { year, month, day, hour, minute } = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const key = `${year}-${month}-${day}T${hour}:${minute}`;
    const row = rows.get(key);
    const place = words.place(zone);
    if (row) row.places.push(place);
    else rows.set(key, {
      key,
      time: formatClock(hour, minute, format, words),
      date: shortDate(words.locale).format(Date.UTC(Number(year), Number(month) - 1, Number(day))),
      places: [place],
    });
  }
  return [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
}
