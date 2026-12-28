import type { ServerId } from '../../lib/account-import/records';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';
import { operatorRelease } from '../../lib/operators/operatorAvailability';
import { normalizeEventName } from '../../lib/operators/operatorReleaseSchedule';
import type { Operator } from '../../lib/operators/operatorTypes';
import type { RegionalSchedules } from '../../lib/time/regional';
import { isReleaseEstimate } from '../../lib/time/releaseTiming';
import { DAY_MS, parseInstant } from '../../lib/time/servers.mjs';

/** Match a named debut, never just a concurrent event or a later rate-up. The
 * operator record wins for Global. Legacy dates use the roster's conservative
 * end of day unless we have the actual opening of that day's banner/event. */
export function ownershipSince(op: Operator, banners: HeadhuntingBanner[], { servers }: RegionalSchedules): Record<ServerId, number> | null {
  const release = operatorRelease(op);
  if (!release || release.estimated || (op.releaseTiming && isReleaseEstimate(op.releaseTiming))) return null;
  const matches = (start?: string) => {
    const time = parseInstant(start)?.getTime();
    return time !== undefined && (release.exact ? time === release.at : time >= release.dayStart && time < release.at);
  };
  const welfare = typeof op.howToObtain === 'object' && op.howToObtain?.Welfare;
  const location = typeof welfare === 'object' && welfare?.['Unlock Location'];
  const featured = banners.filter(banner => !banner.global_date_estimated &&
    [banner.six_stars, banner.five_stars, banner.four_stars].some(names => names?.includes(op.name)));
  const banner = featured.find(b => matches(servers.en?.banners?.[b.name]?.startAt));
  const event = Object.entries(servers.en?.events ?? {}).find(([name, window]) =>
    matches(window.startAt) && ((location && normalizeEventName(name) === normalizeEventName(location)) ||
      featured.some(b => b.linked_event === name)))?.[0];
  const globalWindow = (banner && servers.en?.banners?.[banner.name]) ?? (event ? servers.en?.events?.[event] : undefined);
  const globalStart = release.exact ? release.at : parseInstant(globalWindow?.startAt)?.getTime() ?? release.at;
  const start = (server: ServerId) => {
    const schedule = servers[server];
    // A regional pool identifier can map to another rotation weeks later.
    // Only take a local window aligned with the same debut.
    for (const local of [banner && schedule?.banners?.[banner.name], event ? schedule?.events?.[event] : undefined]) {
      const time = parseInstant(local?.startAt)?.getTime();
      if (time !== undefined && Math.abs(time - globalStart) < DAY_MS) return time;
    }
    return globalStart;
  };
  return { en: globalStart, jp: start('jp'), kr: start('kr') };
}
