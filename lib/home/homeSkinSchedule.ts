import type { Skin } from '@/lib/skins/skinTypes';
import { availableSkins, skinKey, type SkinWindow } from '@/lib/skins/skinAvailability';
import { regionalSkinWindows, type RegionalSchedules } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';

const SERVERS: readonly GameServer[] = ['en', 'jp', 'kr'];
/** Include windows opening within the next 48 hours so a cached page or open tab admits
 *  mid-event reward unlocks and shop waves automatically on every server clock. */
export const HOME_SKIN_HORIZON_MS = 48 * 3_600_000;

export interface HomeSkinSchedule {
  /** Skins referenced by regional or upcoming-horizon windows that are not already in ongoingSkins. */
  extraSkins: Skin[];
  /** Per-server direct, confirmed acquisition windows open now or opening within the horizon. */
  windows: Partial<Record<GameServer, SkinWindow[]>>;
}

/** Build the compact per-server skin carousel schedule shipped by finalizeHome. */
export function buildHomeSkinSchedule(
  allSkins: readonly Skin[],
  baseWindows: readonly SkinWindow[],
  regional: RegionalSchedules | undefined,
  nowMs: number,
  horizonMs = HOME_SKIN_HORIZON_MS,
): HomeSkinSchedule {
  const enBase = regionalSkinWindows(baseWindows, regional?.servers?.en, 'en');
  const windows: Partial<Record<GameServer, SkinWindow[]>> = {};
  const neededIds = new Set<string>();

  for (const server of SERVERS) {
    const serverWindows = server === 'en'
      ? enBase
      : regionalSkinWindows(enBase, regional?.servers?.[server], server);
    const activeOrSoon = serverWindows.filter(window =>
      !window.estimated
      && window.kind !== 'draw'
      && Date.parse(window.endAt) > nowMs
      && Date.parse(window.startAt) <= nowMs + horizonMs);
    windows[server] = activeOrSoon;
    for (const window of activeOrSoon) {
      for (const id of window.skinIds) neededIds.add(id);
    }
  }

  const ongoingEnIds = new Set(availableSkins([...allSkins], windows.en ?? [], new Date(nowMs)).map(skinKey));
  const extraSkins = allSkins.filter(skin => {
    const id = skinKey(skin);
    return neededIds.has(id) && !ongoingEnIds.has(id);
  });

  return { extraSkins, windows };
}

/** Resolve the live carousel skins for the reader's selected server and live clock. */
export function selectHomeCarouselSkins(
  globalSkins: Skin[],
  skinSchedule: HomeSkinSchedule | undefined,
  server: GameServer,
  nowMs: number,
): Skin[] {
  const serverWindows = skinSchedule?.windows[server];
  if (!serverWindows) return globalSkins;
  const pool = skinSchedule.extraSkins.length ? [...globalSkins, ...skinSchedule.extraSkins] : globalSkins;
  return availableSkins(pool, serverWindows, new Date(nowMs));
}
