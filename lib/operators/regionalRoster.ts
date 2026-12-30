import type { ServerId } from '@/lib/account-import/records';
import type { LimitedOperatorInfo } from '@/lib/gacha/limitedBannerType';
import { DAY_MS } from '@/lib/time/servers.mjs';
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
