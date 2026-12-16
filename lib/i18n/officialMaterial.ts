import type { RegionalSchedules, RegionalWindow } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';

/**
 * The game's own names and key art for a site language.
 *
 * Arknights is published in a few languages, each by one server. A reader who picks one of them
 * is shown an event's and a banner's official name in that language and that server's own key
 * art, in place of Global's English ones. Every other language reads Global's.
 *
 * This follows the LANGUAGE, never the site's server (lib/time/siteServer.ts): that one decides
 * the clock and when things start and end, and is a setting of its own. A reader of Japanese on
 * Global's calendar reads 紅炎遣らう落葉 on Global's dates.
 *
 * Display only. A name from here is never a key, a slug, a link or a sort order: records are
 * found by their English name everywhere, and a language may have no name for one.
 */
const MATERIAL_SERVER: Readonly<Record<string, GameServer>> = { ja: 'jp', ko: 'kr' };

/** The server whose material a language reads, or null where the language has none of its own.
 *  Chinese has none yet: the content run collects no CN board (regional-schedules has no cn). */
export const materialServer = (lang: string): GameServer | null => (Object.hasOwn(MATERIAL_SERVER, lang) ? MATERIAL_SERVER[lang] : null);

export interface OfficialMaterial {
  /** The official name in the reader's language. */
  name?: string;
  /** That server's own key art, on the official host. */
  art?: string;
}

/** The same record on two servers: the game's own id for it, less the server's code. A banner's
 *  pool is `LINKAGE_JP_42_0_7` on JP and `LINKAGE_EN_42_0_7` on Global; an event's activity or
 *  mode id is the same word on both. */
const recordId = (window: RegionalWindow | undefined, server: GameServer): string | null => {
  const id = window?.poolId?.replace(`_${server.toUpperCase()}_`, '__') ?? window?.activityId ?? window?.modeId;
  return id || null;
};
const sameRecord = (own: RegionalWindow, ownServer: GameServer, global: RegionalWindow | undefined) => {
  const id = recordId(own, ownServer);
  return id !== null ? id === recordId(global, 'en') : announcedBeforeClient(own, global);
};

const DAY_MS = 86_400_000;
/**
 * A server's own notice, read before its client lists the event or banner: the row has no game id
 * yet, and the content run joined it to this record by the notice's dates and kind. It stands for
 * Global's record while both open within a day of each other (JP and KR open 8 hours earlier).
 * Once the client lists it, the id decides.
 */
export const announcedBeforeClient = (own: RegionalWindow | undefined, global: RegionalWindow | undefined): boolean => !!own && !!global
  && own.status === 'announced' && !own.poolId && !own.activityId && !own.modeId
  && Math.abs(Date.parse(own.startAt) - Date.parse(global.startAt)) < DAY_MS;

/** The site's names for the rotating pools (OWN_BANNER below), for a row with no pool id to say it. */
export const ROTATING_BANNER = /\b(?:Standard Pool|Kernel|Joint Operation) #?\d/;

/**
 * Pool kinds that are one banner everywhere: a limited, a crossover or an event's own banner has
 * the same operators and its own name on every server. The rotating pools (Standard, Kernel,
 * Joint Operation and the like: NORM, DOUBLE, CLASSIC...) are left out on purpose. Each server
 * draws up its own, the table holds no lineups to compare, and what it calls their "name" is the
 * pool's tagline ("スカウト最初の10回以内に★5以上確定！"). Showing JP's art or words over Global's
 * lineup would say something false, so those keep Global's.
 */
const OWN_BANNER = /^(?:LIMITED|LINKAGE|SINGLE)_/;

const material = (own: RegionalWindow): OfficialMaterial | null => {
  const name = own.localName?.trim() || undefined;
  const art = own.art?.url || undefined;
  return name || art ? { ...(name ? { name } : {}), ...(art ? { art } : {}) } : null;
};

/** An event's official name and art in `lang`, where that language's server runs the same
 *  event (the same activity or mode id as Global's row). Null keeps Global's. */
export function officialEvent(table: RegionalSchedules | null | undefined, lang: string, name: string): OfficialMaterial | null {
  const server = materialServer(lang);
  const own = server ? table?.servers?.[server]?.events?.[name] : undefined;
  if (!server || !own || !sameRecord(own, server, table?.servers?.en?.events?.[name])) return null;
  return material(own);
}

/** A banner's official name and art in `lang`, for a banner that is the same on every server
 *  (OWN_BANNER) and is the same pool as Global's row, or its notice. Null keeps Global's. */
export function officialBanner(table: RegionalSchedules | null | undefined, lang: string, name: string): OfficialMaterial | null {
  const server = materialServer(lang);
  const own = server ? table?.servers?.[server]?.banners?.[name] : undefined;
  if (!server || !own || !(own.poolId ? OWN_BANNER.test(own.poolId) : !ROTATING_BANNER.test(name)) || !sameRecord(own, server, table?.servers?.en?.banners?.[name])) return null;
  return material(own);
}
