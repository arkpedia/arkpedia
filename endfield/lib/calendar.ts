import { DAY_MS, HOUR_MS } from '@/lib/time/servers.mjs';
import { servers, type Server } from './server';

/*
 * Endfield's banners and events, from the official version notes (arkpedia-data, the importer's
 * endfield-events stage). Every time has one instant per game server: "12:00 (server time)" is two
 * moments, the maintenance one. What is open now is worked out in the reader's browser from these,
 * so the page stays right between updates.
 */

export type Moments = Record<Server, string>;
export const groupNames = { headhunting: 'Headhunting', issue: 'Issue', event: 'Events', gameplay: 'Gameplay' };
export type Group = keyof typeof groupNames;
export interface Entry {
  id: string;
  group: Group;
  /** The notes' own word for it: "Chartered Headhunting", "Challenge Event". */
  kind: string;
  name: string;
  part?: string;
  start: Moments;
  end: Moments | null;
  /** The notes say "until the version ends": the date is when that is expected, not announced. */
  endExpected?: boolean;
  permanent?: boolean;
  /** An Arsenal Issue stays for this many more Chartered banners, so it has no date. */
  bannersLeft?: number;
  updates?: Moments[];
  /** Whose rate is up. */
  operators?: { name: string; id?: string }[];
  /** A Chartered banner's last two rate-up operators, still in it at the base odds, newest first. */
  earlier?: { name: string; id?: string }[];
  weapons?: { name: string; id?: string }[];
  notice?: string;
  cover?: string;
  /** The issue strip in a combined notice can be much wider than a regular poster. */
  coverWidth?: number;
  coverHeight?: number;
}
export interface Version {
  version: string;
  title: string;
  start: string;
  end: string;
  endExpected?: boolean;
  notice: string;
  cover: string;
  entries: Entry[];
}
/** Newest version first. */
export interface Calendar { versions: Version[]; next?: { title: string; maintenance?: string; start: string } }

/** An operator as the banners and the calendar draw one. */
export interface Face { name: string; href: string; image: string; rarity: number; profession: string; element: string }
/** The most operators a banner shows on the home page: a Chartered one has its own and the two before. */
export const maxFaces = 3;
/** A banner's operators for the home page: those with their rate up first, the earlier ones in the room left. */
export function bannerFaces({ operators = [], earlier = [] }: Entry) {
  const raised = operators.slice(0, maxFaces);
  return { raised, earlier: earlier.slice(0, maxFaces - raised.length) };
}

const officialPage = (url: unknown) => typeof url === 'string' && url.startsWith('https://endfield.gryphline.com/') ? url : '';
const imageHost = 'https://web-static.hg-cdn.com/';
export const officialArt = (url: unknown) => typeof url === 'string' &&
  (url.startsWith(imageHost) || /^\/endfield\/(?:events|gamemodes)\/[a-zA-Z0-9_ !'-]+\.webp$/.test(url)) ? url : '';

/** Gryphline's image host scales a picture on request: its 2.7 MB banner is 52 KB at 640 wide. */
export const artAt = (url: string, width: number) => url.startsWith(imageHost)
  ? `${url}?x-oss-process=image/resize,w_${width}/format,webp` : url;

export const wideCover = ({ coverWidth, coverHeight }: Entry) =>
  !!coverWidth && !!coverHeight && coverWidth > 3 * coverHeight;

/** A live refresh can have newer dates but older artwork. Keep a staged picture for the
 *  exact same event if the live record has none. Home and Calendar share the live cache
 *  but only Calendar has a complete set of staged pictures. */
export function retainCovers(live: Calendar | null, built: Calendar | null): Calendar | null {
  if (!live || !built || live === built) return live;
  const staged = new Map(built.versions.flatMap(v => v.entries.map(entry => [entry.id, entry] as const)));
  return { ...live, versions: live.versions.map(version => ({
    ...version, entries: version.entries.map(entry => {
      const old = staged.get(entry.id);
      if (entry.cover || !old?.cover || old.group !== entry.group) return entry;
      return { ...entry, cover: old.cover, coverWidth: old.coverWidth, coverHeight: old.coverHeight };
    }),
  })) };
}

const isInstant = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const isMoments = (value: unknown): value is Moments => !!value && typeof value === 'object'
  && (Object.keys(servers) as Server[]).every(server => isInstant((value as Moments)[server]));

/**
 * A calendar as it came from the release or from www, or null when it is not one. An entry the page
 * could not place (no name, no time, a group this build does not know) is left out, not guessed at.
 */
export function readCalendar(value: unknown): Calendar | null {
  const { versions, next } = (value ?? {}) as Partial<Calendar>;
  if (!Array.isArray(versions)) return null;
  const read = versions.flatMap(version => !version?.version || !isInstant(version.start) || !isInstant(version.end) || !Array.isArray(version.entries) ? [] : [{
    ...version, notice: officialPage(version.notice), cover: officialArt(version.cover),
    entries: version.entries.filter(entry => entry?.id && entry.name && Object.hasOwn(groupNames, entry.group)
      && isMoments(entry.start) && (entry.end === null || isMoments(entry.end)))
      .map(entry => {
        // Older releases repeated the operator poster on both parts of a combined notice.
        const repeated = entry.group === 'issue' && entry.cover &&
          version.entries.some(other => other?.group === 'headhunting' && other.cover === entry.cover);
        return { ...entry, notice: officialPage(entry.notice), cover: repeated ? '' : officialArt(entry.cover) };
      }),
  }]);
  return read.length ? { versions: read, ...(next && isInstant(next.start) && { next }) } : null;
}

export const startOf = (entry: Entry, server: Server) => Date.parse(entry.start[server]);
export const endOf = (entry: Entry, server: Server) => entry.end ? Date.parse(entry.end[server]) : null;

export type Status = 'live' | 'upcoming' | 'ended';
export function statusOf(entry: Entry, server: Server, now: number): Status {
  if (now < startOf(entry, server)) return 'upcoming';
  const end = endOf(entry, server);
  return end !== null && now >= end ? 'ended' : 'live';
}

const byEnd = (server: Server) => (a: Entry, b: Entry) =>
  (endOf(a, server) ?? Infinity) - (endOf(b, server) ?? Infinity) || startOf(a, server) - startOf(b, server) || 0;

/** The banners open now: the new operator's (Chartered) first, then those that end soonest. */
export function openBanners(calendar: Calendar, server: Server, now: number): Entry[] {
  const chartered = (entry: Entry) => entry.kind.startsWith('Chartered') ? 0 : 1;
  return calendar.versions.slice(0, 2).flatMap(version => version.entries)
    .filter(entry => entry.group === 'headhunting' && entry.end && statusOf(entry, server, now) === 'live')
    .sort((a, b) => chartered(a) - chartered(b) || byEnd(server)(a, b));
}

/** What the home page carries of a calendar: the newest two versions' banners. */
export const bannersOnly = (calendar: Calendar | null): Calendar | null => calendar && {
  versions: calendar.versions.slice(0, 2).map(version => ({ ...version, entries: version.entries.filter(entry => entry.group === 'headhunting') })),
};

/** The next banner with an announced start. */
export function nextBanner(calendar: Calendar, server: Server, now: number): Entry | undefined {
  return calendar.versions.slice(0, 2).flatMap(version => version.entries)
    .filter(entry => entry.group === 'headhunting' && statusOf(entry, server, now) === 'upcoming')
    .sort((a, b) => startOf(a, server) - startOf(b, server))[0];
}

/**
 * Everything that runs during a version: its own, and what an earlier one left open into it. An
 * earlier entry without a date (a permanent mode, an issue that counts banners) stays with its own
 * version: nothing says how far into this one it goes.
 */
export function duringVersion(calendar: Calendar, version: Version, server: Server): Entry[] {
  const opens = Date.parse(version.start);
  const at = calendar.versions.indexOf(version);
  return [...calendar.versions.slice(at + 1).flatMap(({ entries }) => entries)
    .filter(entry => (endOf(entry, server) ?? 0) > opens), ...version.entries];
}

/** The version running at `now`, else the next to open, else the newest. */
export function currentVersion(calendar: Calendar, now: number): Version {
  const { versions } = calendar;
  return versions.find(version => Date.parse(version.start) <= now) ?? versions[versions.length - 1];
}

export interface Bar { entry: Entry; from: number; to: number; lane: number; cutStart: boolean; open: boolean }
export interface Row { group: Group; lanes: number; bars: Bar[] }
export interface Timeline { days: number; first: number; rows: Row[] }

/** The first moment of the server's day `ms` falls in. */
export function serverDay(ms: number, server: Server) {
  const offset = servers[server].offset * HOUR_MS;
  return Math.floor((ms + offset) / DAY_MS) * DAY_MS - offset;
}

/**
 * A version's days as columns and its entries as bars, in days from the first column's start. Bars
 * of one group share a lane where they do not overlap. `open`: no end inside the version.
 */
export function timeline(calendar: Calendar, version: Version, server: Server): Timeline {
  const first = serverDay(Date.parse(version.start), server);
  const last = Date.parse(version.end);
  const days = Math.max(1, Math.ceil((last - first) / DAY_MS));
  const entries = duringVersion(calendar, version, server);
  const rows = (Object.keys(groupNames) as Group[]).flatMap((group): Row[] => {
    const ends: number[] = [];
    const bars = entries.filter(entry => entry.group === group)
      .map(entry => {
        const start = startOf(entry, server);
        const end = endOf(entry, server);
        return { entry, start, from: Math.max(0, (start - first) / DAY_MS), cutStart: start < first,
          to: Math.min(days, ((end ?? last) - first) / DAY_MS), open: end === null || end > last };
      })
      .filter(bar => bar.to > bar.from)
      .sort((a, b) => a.start - b.start || b.to - a.to)
      .map(({ start: _start, ...bar }) => {
        let lane = ends.findIndex(end => end <= bar.from + 1 / 24);
        if (lane < 0) lane = ends.length;
        ends[lane] = bar.to;
        return { ...bar, lane };
      });
    return bars.length ? [{ group, lanes: ends.length, bars }] : [];
  });
  return { days, first, rows };
}

const labels = new Map<string, Intl.DateTimeFormat>();
function serverLabel(ms: number, server: Server, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let format = labels.get(key);
  if (!format) labels.set(key, format = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }));
  return format.format(ms + servers[server].offset * HOUR_MS);
}
/** "Dec 23", as the server's calendar has it. */
export const dayLabel = (ms: number, server: Server) => serverLabel(ms, server, { month: 'short', day: 'numeric' });
export const dateLabel = (ms: number, server: Server) => serverLabel(ms, server, { month: 'short', day: 'numeric', year: 'numeric' });
/** "Dec 23, 11:59", in server time. */
export const timeLabel = (ms: number, server: Server) =>
  serverLabel(ms, server, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "6 days", "5h 10m": how long from now, in the one unit that matters at that distance. */
export function span(ms: number) {
  if (ms >= 2 * DAY_MS) return `${Math.floor(ms / DAY_MS)} days`;
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}

/** When an entry ends, said as surely as the notice says it. */
export function endText(entry: Entry, server: Server): string {
  const end = endOf(entry, server);
  if (end !== null) return entry.endExpected ? `About ${dayLabel(end, server)}, when the version ends` : `${timeLabel(end, server)} server time`;
  if (entry.permanent) return 'Stays in the game';
  if (entry.bannersLeft) return `After ${entry.bannersLeft} more Chartered ${entry.bannersLeft === 1 ? 'banner' : 'banners'}`;
  return 'No end date given';
}

/** The short form beside a name: "Ends in 6 days", "Starts in 5h 10m". */
export function countdown(entry: Entry, server: Server, now: number): string {
  const status = statusOf(entry, server, now);
  if (status === 'upcoming') return `Starts in ${span(startOf(entry, server) - now)}`;
  const end = endOf(entry, server);
  if (end === null) return endText(entry, server);
  if (status === 'ended') return `Ended ${dayLabel(end, server)}`;
  return `Ends in ${entry.endExpected ? 'about ' : ''}${span(end - now)}`;
}
