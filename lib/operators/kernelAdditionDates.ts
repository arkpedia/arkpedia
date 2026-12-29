import { parseInstant, serverDayBoundary, type GameServer } from '@/lib/time/servers.mjs';
// Older snapshots omitted the original transfer date for some named
// Kernel candidates. Only use this fallback on their featured slots.
const FALLBACK_BULK_MIGRATION_DATE = '2023/10/24';

/**
 * The instant a recorded Kernel Addition Date ("2026/10/09") took effect: that game server
 * day's reset, 04:00 local server time, when the banner that moved the operators opened (the date convention
 * of scripts/sync/kernel-pool.mjs). Banner windows are instants too (parseGameWindow), so a
 * banner that opens that morning is after the move and one that closed at that reset is before
 * it, whatever the reader's time zone; a local midnight put a Kernel banner that ended the
 * morning of a move on both sides of it. Null for "N/A", a blank or anything unparseable.
 */
export function kernelMoveInstant(s: string | null | undefined, server: GameServer = 'en'): Date | null {
  if (!s) return null;
  const trimmed = s.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return null;
  const instant = parseInstant(trimmed);
  if (instant) return instant;
  const strict = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  const day = strict ? Date.UTC(Number(strict[1]), Number(strict[2]) - 1, Number(strict[3])) : Date.parse(`${trimmed} UTC`);
  return Number.isFinite(day) ? new Date(serverDayBoundary(day, server, 'reset')) : null;
}

export type KernelAdditionLookup = Record<string, string>;

/** Returns the operator's own recorded kernel-addition date if known
 * (from the lookup, built server-side from each operator's own
 * characterInfo['Kernel Addition Date']), otherwise the fallback
 * bulk-migration date as a best estimate. */
export function getKernelAdditionDate(name: string, lookup: KernelAdditionLookup, server: GameServer = 'en'): Date | null {
  return kernelMoveInstant(lookup[name] || FALLBACK_BULK_MIGRATION_DATE, server);
}
