import type { ServerId } from '@/lib/account-import/records';
import type { LimitedOperatorInfo } from '@/lib/gacha/limitedBannerType';
import { dateStringValue, type LimitedNote } from '@/lib/gacha/limitedRerunNotes';
import { DAY_MS, serverDate } from '@/lib/time/servers.mjs';
import { obtainMethodsOf } from './obtainMethods';
import { operatorRelease } from './operatorAvailability';
import type { RosterOperator } from './rosterSort';

type LimitedLookup = Record<string, LimitedOperatorInfo>;
export type RegionalRosters = Record<'jp' | 'kr', {
  debuts: Record<string, [start: number, end: number]>;
  limitedBannerInfo: LimitedLookup;
}>;

interface RosterProps {
  operators: RosterOperator[];
  limitedBannerInfo?: LimitedLookup;
  regionalRosters?: RegionalRosters;
}

export function rosterForServer(props: RosterProps, server: ServerId) {
  if (server === 'en') return { operators: props.operators, limitedBannerInfo: props.limitedBannerInfo ?? {} };
  const local = props.regionalRosters?.[server];
  const limitedBannerInfo = local?.limitedBannerInfo ?? {};
  const operators = props.operators.map((op): RosterOperator => {
    const methods = op.obtain?.methods ?? obtainMethodsOf(op.howToObtain);
    const limited = methods.includes('limited');
    if (!limited && !methods.includes('standard') && !methods.includes('kernel')) {
      return op.releaseForecast ? { ...op, releaseForecast: undefined } : op;
    }
    // A launch operator can first be featured years later. Use the same
    // proximity guard as operatorReleaseSchedule, never the EN date itself.
    const recorded = operatorRelease(op);
    const debut = local?.debuts[op.name];
    const matched = debut && (limited || !recorded || recorded.estimated || Math.abs(debut[0] - recorded.at) <= 45 * DAY_MS);
    return {
      ...op, releaseEstimate: undefined, releaseForecast: undefined, releaseTiming: undefined, characterInfo: null,
      releaseAt: matched ? new Date(debut[0]).toISOString() : undefined,
      availableUntil: matched ? new Date(debut[1]).toISOString() : undefined,
      isFuture: matched ? false : !!(op.isFuture || op.releaseEstimate || op.releaseAt || (limited && !limitedBannerInfo[op.name])),
    };
  });
  return { operators, limitedBannerInfo };
}

/** Only confirmed local appearances count. Dates are sorted by the export,
 * and today's appearance counts as past from that server's 04:00 reset. */
export function regionalLimitedNote(
  info: LimitedOperatorInfo | undefined, now: number, server: 'jp' | 'kr',
): LimitedNote | null {
  if (!info || !('appearances' in info)) return null;
  const today = dateStringValue(serverDate(new Date(now), server).replaceAll('-', '/'));
  const next = info.appearances.findIndex(date => dateStringValue(date) > today);
  if (next < 0) return { type: info.type };
  const days = (dateStringValue(info.appearances[next]) - today) / DAY_MS;
  return { type: info.type, until: { kind: next === 0 ? 'release' : 'scheduledRerun', days } };
}
