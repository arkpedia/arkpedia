import { HowToObtainInfo, HowToObtainValue } from '@/lib/operators/operatorTypes';
import { parseInstant, serverCalendarTime, type GameServer } from '@/lib/time/servers.mjs';
import { kernelMoveInstant } from '@/lib/operators/kernelAdditionDates';

export type HowToObtain = HowToObtainInfo;

/** A banner's run, as instants (parseBannerWindow): when it opened and when it closed. Either
 *  may be unknown. Both ends are passed everywhere, so no caller can judge the Kernel side by
 *  the opening alone. */
export interface BannerDates {
  start: Date | null;
  end: Date | null;
  server?: GameServer;
  estimated?: boolean;
}

// A dated record means reset on its own server. A timestamp with an
// explicit offset already represents the exact instant.
export const parseOperatorDate = kernelMoveInstant;

export const poolDateFields = ['Standard Addition Date', 'Standard Removal Date', 'Kernel Addition Date'] as const;
type PoolDateField = typeof poolDateFields[number];
export const regionalPoolMethods = ['JP Standard Headhunting', 'JP Kernel Headhunting', 'KR Standard Headhunting', 'KR Kernel Headhunting'] as const;

// New transfers track both pools on each server. A pending local announcement
// must never inherit EN's transition or the legacy launch date for featured slots.
function regionalTransfer(obtain: HowToObtain, server: GameServer | undefined, pool: 'Standard' | 'Kernel') {
  if (server !== 'jp' && server !== 'kr') return null;
  const prefix = server.toUpperCase() + ' ';
  const state = obtain[prefix + pool + ' Headhunting'];
  if (state === undefined) return null;
  const value = obtain[prefix + (pool === 'Kernel' ? 'Kernel Addition Date' : 'Standard Removal Date')];
  return { state, date: typeof value === 'string' ? parseInstant(value) : null };
}

function admittedDuringRun(date: Date, banner: BannerDates) {
  return banner.end ? date < banner.end : !banner.start || date <= banner.start;
}

/** Undefined keeps the historical date rules for rows predating regional tracking. */
export function regionalKernelEligible(obtain: HowToObtain, banner: BannerDates): boolean | undefined {
  const local = regionalTransfer(obtain, banner.server, 'Kernel');
  if (!local) return undefined;
  return isYes(local.state) && !!local.date && admittedDuringRun(local.date, banner);
}

/** Standard entry requires a local notice or the simulation's local model.
 * Legacy transfers retain their reviewed game day at the selected reset. */
function poolDate(obtain: HowToObtain, field: PoolDateField, server: GameServer = 'en') {
  const local = obtain[server.toUpperCase() + ' ' + field];
  if (typeof local === 'string') return kernelMoveInstant(local, server);
  if (field === 'Standard Addition Date' && (server === 'jp' || server === 'kr')) return null;
  const value = obtain[field];
  if (typeof value !== 'string') return null;
  const exact = parseInstant(value);
  if (!exact || server === 'en') return kernelMoveInstant(value, server);
  return kernelMoveInstant(serverCalendarTime(exact, 'en').toISOString().slice(0, 10), server);
}

function isYes(value: HowToObtainValue | undefined): boolean {
  return value === 'Yes';
}

/**
 * Whether this operator would have released by the given date.
 * Unknown release date -> not eligible, rather than assumed always
 * available.
 */
export function hasReleasedBy(releaseDate: Date | null, asOf: Date | null): boolean {
  if (!releaseDate) return false;
  if (!asOf) return true; // unknown banner date -- don't wrongly exclude everyone
  return releaseDate <= asOf;
}

// Keep mid-run transfers on the Kernel side. For example, EN Kernel
// #63 was still open when the October 2026 transfer took effect.
export function isEligibleForKernelBanner(
  obtain: HowToObtain,
  releaseDate: Date | null,
  kernelAdditionDate: Date | null,
  banner: BannerDates
): boolean {
  if (!hasReleasedBy(releaseDate, banner.start)) return false;
  const local = regionalKernelEligible(obtain, banner);
  if (local !== undefined) return local;
  if (!isYes(obtain['Kernel Headhunting'])) return false;

  // A published Kernel entry overrides the ordinary dual-pool rule.
  // Standard availability never imposes an entry date on Kernel.
  const explicit = poolDate(obtain, 'Kernel Addition Date', banner.server);
  if (explicit) return admittedDuringRun(explicit, banner);
  // Dual-pool operators (also Standard Headhunting eligible) aren't
  // exclusive to Kernel, so there's no addition-date transition to
  // check -- they're just always eligible once released, same as the
  // non-kernel-banner path treats them.
  if (isYes(obtain['Standard Headhunting'])) return true;

  // Genuinely kernel-exclusive: only eligible for THIS kernel banner
  // if they were in the Kernel pool at some point while it ran -- moved
  // before it closed -- so an older kernel banner doesn't show
  // operators who hadn't been moved into that pool yet, even if they'd
  // already released through some other pool by then.
  return !!kernelAdditionDate && admittedDuringRun(kernelAdditionDate, banner);
}

export function isEligibleForNonKernelBanner(
  obtain: HowToObtain,
  releaseDate: Date | null,
  kernelAdditionDate: Date | null,
  banner: BannerDates
): boolean {
  const bannerDate = banner.start;
  const released = hasReleasedBy(releaseDate, bannerDate);
  if (!released) return false;

  // Standard pools are fixed at opening. The initial October 2023
  // retirements predated Kernel's launch, so these dates are independent.
  const projected = obtain['Projected Standard Addition Date'];
  const opens = poolDate(obtain, 'Standard Addition Date', banner.server);
  if (!opens && (banner.server === 'jp' || banner.server === 'kr') && (obtain['Standard Addition Date'] || projected)) return false;
  if (!opens && typeof projected === 'string' && (!banner.estimated || !hasReleasedBy(parseInstant(projected), bannerDate))) return false;
  if (opens && bannerDate && bannerDate < opens) return false;
  const local = regionalTransfer(obtain, banner.server, 'Standard');
  if (local) return local.date ? !bannerDate || bannerDate < local.date : isYes(local.state);
  const leaves = poolDate(obtain, 'Standard Removal Date', banner.server);
  if (leaves && bannerDate && bannerDate >= leaves) return false;
  if (isYes(obtain['Standard Headhunting'])) return true;

  const isKernelExclusive = isYes(obtain['Kernel Headhunting']) && !isYes(obtain['Standard Headhunting']);
  if (isKernelExclusive) {
    kernelAdditionDate = leaves ?? poolDate(obtain, 'Kernel Addition Date', banner.server) ?? kernelAdditionDate;
    if (!kernelAdditionDate) return false; // no known transition date -- can't confirm they predate it
    if (!bannerDate) return true; // unknown banner date -- don't wrongly exclude
    return bannerDate < kernelAdditionDate;
  }

  return false;
}

/**
 * Single entry point: is this operator eligible for a banner of the
 * given mechanic, as of the given date. `isKernelMechanic` should be
 * true for kernel / kernelLocating banner types, false for everything
 * else (standard, featured, limited, celebration, etc.).
 */
export function isEligibleForBanner(
  obtain: HowToObtain,
  releaseDate: Date | null,
  kernelAdditionDate: Date | null,
  banner: BannerDates,
  isKernelMechanic: boolean
): boolean {
  return isKernelMechanic
    ? isEligibleForKernelBanner(obtain, releaseDate, kernelAdditionDate, banner)
    : isEligibleForNonKernelBanner(obtain, releaseDate, kernelAdditionDate, banner);
}

export interface GachaItemLike {
  name: string;
  icon: string | null;
}

/**
 * Filters a full rarity pool down to operators eligible for this
 * specific banner, using the rules above -- excludes any names already
 * handled separately (e.g. the banner's own featured six-stars), so
 * this is meant for building the "everyone else" pool, not the
 * featured slots themselves.
 */
export function buildEligiblePool<T extends GachaItemLike>(
  fullPool: T[],
  obtainLookup: Record<string, HowToObtain>,
  releaseLookup: Record<string, string>,
  kernelAdditionLookup: Record<string, string>,
  banner: BannerDates,
  isKernelMechanic: boolean,
  excludeNames: Set<string> = new Set()
): T[] {
  return fullPool.filter((item) => {
    if (excludeNames.has(item.name)) return false;
    const obtain = obtainLookup[item.name];
    if (!obtain) return false; // no howToObtain data at all -- can't determine eligibility
    const releaseDate = parseOperatorDate(releaseLookup[item.name], banner.server);
    const kernelAdditionDate = kernelMoveInstant(kernelAdditionLookup[item.name], banner.server);
    return isEligibleForBanner(obtain, releaseDate, kernelAdditionDate, banner, isKernelMechanic);
  });
}
