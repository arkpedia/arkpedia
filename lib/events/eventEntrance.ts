import catalogue from '@/config/event-entrances.json';
import { eventTitle, isRerun } from './eventName.mjs';
import { pinAssetUrl } from '@/lib/assets/revisions';
import { serverCalendarTime, serverInstant, type GameServer } from '@/lib/time/servers.mjs';

export type EventEntrance = {
  id: string;
  server: string;
  title: string;
  aliases?: string[];
  rerun: boolean;
  folder: string;
  lobbyMusicDuringEntrance?: { cid: string; offset: number };
};
type EntranceDefinition = EventEntrance & { dayNight?: { dayStart: number; nightStart: number } };
const entries: EntranceDefinition[] = catalogue.entries;
const titleKey = (name: string) => eventTitle(name).replace(/\s+Rerun$/i, '').normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

export function eventEntranceDefinition(name: string, server: string): EntranceDefinition | null {
  const title = titleKey(name);
  // JP and KR share the Global art catalogue, but keep their own wall clocks.
  const region = server === 'jp' || server === 'kr' ? 'en' : server;
  return entries.find(e => e.server === region && e.rerun === isRerun(name) && [e.title, ...(e.aliases ?? [])].some(alias => titleKey(alias) === title)) ?? null;
}

export function resolveEntrance(definition: EntranceDefinition | null, server: string, now: number | null): EventEntrance | null {
  if (!definition?.dayNight) return definition;
  // A statically generated detail page has no reader or selected-server clock yet.
  if (now === null || (server !== 'en' && server !== 'jp' && server !== 'kr' && server !== 'cn')) return null;
  const localHour = serverCalendarTime(new Date(now), server).getUTCHours();
  const { dayStart, nightStart } = definition.dayNight;
  const version = localHour >= dayStart && localHour < nightStart ? 'day' : 'night';
  return { ...definition, folder: `${definition.folder}/${version}` };
}

export function nextEntranceBoundary(now: number, server: GameServer, { dayStart, nightStart }: NonNullable<EntranceDefinition['dayNight']>): number {
  const local = serverCalendarTime(new Date(now), server);
  const localHour = local.getUTCHours();
  const nextHour = localHour < dayStart ? dayStart : localHour < nightStart ? nightStart : dayStart + 24;
  return serverInstant(local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate(), nextHour, server);
}

export function eventEntrance(name: string, server: string, now: number | null = null): EventEntrance | null {
  return resolveEntrance(eventEntranceDefinition(name, server), server, now);
}

export function entranceForUrl(href: string, origin: string, server: string, now: number | null = null): EventEntrance | null {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin || !url.pathname.startsWith('/events/')) return null;
    return eventEntrance(decodeURIComponent(url.pathname.slice('/events/'.length)), server, now);
  } catch { return null; }
}

export function entranceAsset(entry: EventEntrance, file: string): string {
  return pinAssetUrl(`${catalogue.baseUrl}${entry.folder}/${file}`);
}
