import catalogue from '@/config/event-entrances.json';
import { eventTitle, isRerun } from './eventName.mjs';
import { pinAssetUrl } from '@/lib/assets/revisions';
import { serverCalendarTime } from '@/lib/time/servers.mjs';

export type EventEntrance = {
  id: string;
  server: string;
  title: string;
  aliases?: string[];
  rerun: boolean;
  folder: string;
  variant?: string;
  musicCid?: string;
  lobbyMusicDuringEntrance?: { cid: string; offset: number };
};
type EntranceDefinition = EventEntrance & {
  variants?: { suffix: string; musicCid: string }[];
  dayNight?: { dayStart: number; nightStart: number };
};
const entries: EntranceDefinition[] = catalogue.entries;
const titleKey = (name: string) => eventTitle(name).replace(/\s+Rerun$/i, '').normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

export function eventEntranceDefinition(name: string, server: string): EntranceDefinition | null {
  const title = titleKey(name);
  // JP and KR share the Global art catalogue, but keep their own wall clocks.
  const region = server === 'jp' || server === 'kr' ? 'en' : server;
  return entries.find(e => e.server === region && e.rerun === isRerun(name) && [e.title, ...(e.aliases ?? [])].some(alias => titleKey(alias) === title)) ?? null;
}

/** Resolve a visit without recording it. Warming and cancelled navigation never consume a variant. */
export function resolveEntrance(definition: EntranceDefinition | null, server: string, now: number | null, lastVariant?: string | null): EventEntrance | null {
  if (!definition?.variants?.length) return definition;
  const { variants, dayNight } = definition;
  const previous = variants.findIndex(variant => variant.suffix === lastVariant);
  let index = (previous + 1) % variants.length;
  if (previous < 0 && dayNight) {
    if (now === null || (server !== 'en' && server !== 'jp' && server !== 'kr' && server !== 'cn')) return null;
    const hour = serverCalendarTime(new Date(now), server).getUTCHours();
    index = hour >= dayNight.dayStart && hour < dayNight.nightStart ? 0 : 1;
  }
  return entranceChoice(definition, index);
}

/** Manual playback selects one exact pair and never advances through other choices. */
export function entranceChoice(definition: EntranceDefinition, index: number): EventEntrance {
  const selected = definition.variants?.[index];
  if (!selected) return definition;
  const { suffix, musicCid } = selected;
  const folder = suffix.startsWith('/') ? suffix : [definition.folder, suffix].filter(Boolean).join('/');
  return { ...definition, folder, variant: suffix, musicCid };
}

export function eventEntrance(name: string, server: string, now: number | null = null): EventEntrance | null {
  return resolveEntrance(eventEntranceDefinition(name, server), server, now);
}

export function entranceForUrl(href: string, origin: string, server: string, now: number | null = null, lastVariant?: (id: string) => string | null): EventEntrance | null {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin || !url.pathname.startsWith('/events/')) return null;
    const definition = eventEntranceDefinition(decodeURIComponent(url.pathname.slice('/events/'.length)), server);
    return resolveEntrance(definition, server, now, definition?.variants ? lastVariant?.(definition.id) : null);
  } catch { return null; }
}

export function entranceAsset(entry: EventEntrance, file: string): string {
  if (entry.folder.startsWith('/')) return `${entry.folder}/${file}`;
  return pinAssetUrl(`${catalogue.baseUrl}${entry.folder}/${file}`);
}
