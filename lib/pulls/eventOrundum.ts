import { DAY_MS, getNextDailyReset, parseInstant, serverDate, serverDayBoundary, type GameServer } from '@/lib/time/servers.mjs';
import type { RewardClaims } from '@/lib/account/rewardClaims';
import type { PullEventReward } from './pulls';

export interface LoginOrundum {
  /** Earlier releases only forecast Orundum and omit this field. */
  resource?: 'originitePrime' | 'permits';
  activity: string;
  label: string;
  event: string;
  startAt: string;
  endAt: string;
  estimated: boolean;
  daily: number[];
  singleClaim?: boolean;
}

export interface EventRewardNotice {
  global?: string;
  cn?: string;
}

export function selectEventRewardNotice(notice: EventRewardNotice | undefined, server: GameServer) {
  if (server === 'en' && notice?.global) return { url: notice.global, region: 'Global' };
  if (notice?.cn) return { url: notice.cn, region: 'CN' };
  return null;
}

export interface AnnouncedOrundum {
  id: string;
  kind: 'questionnaire' | 'maintenance';
  server: GameServer;
  title: string;
  amount: number;
  startAt: string;
  endAt: string | null;
  eligibility: string;
  source: string;
}

export function validAnnouncedOrundum(grant: AnnouncedOrundum): boolean {
  const start = parseInstant(grant?.startAt), end = parseInstant(grant?.endAt);
  return !!start && (grant.endAt === null || !!end && end > start) && /^[a-z0-9-]{1,70}$/.test(grant.id)
    && ['questionnaire', 'maintenance'].includes(grant.kind) && ['en', 'jp', 'kr', 'cn'].includes(grant.server)
    && Number.isSafeInteger(grant.amount) && grant.amount > 0 && typeof grant.title === 'string' && !!grant.title.trim()
    && typeof grant.eligibility === 'string' && !!grant.eligibility.trim()
    && /^https:\/\/(?:www\.)?(?:arknights\.global|arknights\.jp|arknights\.kr|ak\.hypergryph\.com|ark-us-static-online\.yo-star\.com)\//.test(grant.source);
}

export const purpleKey = (event: PullEventReward) => `purple:${event.cnAct ?? event.name}`;
export const PURPLE_CERT_ORUNDUM = 2_000;

export function eventOrundumExtras(events: readonly PullEventReward[], grants: readonly AnnouncedOrundum[], now: Date, server: GameServer, notices?: Record<string, EventRewardNotice>) {
  const reruns = events.flatMap(event => {
    const start = Date.parse(event.startAt ?? '');
    const end = Date.parse(event.shopEndAt ?? event.endAt ?? '');
    if (!event.rerun || !Number.isFinite(start) || !(end > +now)) return [];
    const notice = selectEventRewardNotice(notices?.[event.event ?? event.name], server);
    return [{ id: purpleKey(event), kind: 'rerun' as const, title: event.name.replace(/^\[[^\]]+\]\s*/, ''), amount: PURPLE_CERT_ORUNDUM, start,
      source: notice?.url ?? null, sourceRegion: notice?.region ?? null,
      /* A rerun's shop is the same offer every time: the page words it (components/pulls/strings.ts). */
      eligibility: null }];
  });
  const announced = grants.filter(grant => grant.server === server && Date.parse(grant.endAt ?? grant.startAt) > +now).map(grant => ({
    id: `mail:${grant.id}`, kind: grant.kind, title: grant.title, amount: grant.amount, start: Date.parse(grant.startAt), source: grant.source, sourceRegion: null, eligibility: grant.eligibility,
  }));
  return [...reruns, ...announced].sort((a, b) => a.start - b.start);
}

export function loginOrundumByDate(rewards: readonly LoginOrundum[], now: Date, target: Date, claims: RewardClaims | undefined, server: GameServer) {
  if (server !== 'en' || target < now) return [];
  const claimed = new Set(claims?.claimed), known = new Set(claims?.known);
  return rewards.flatMap(reward => {
    const start = Date.parse(reward.startAt), end = Date.parse(reward.endAt);
    if (end <= +now || start > +target) return [];
    const ids = reward.daily.map((_, i) => `free:${reward.activity}${reward.singleClaim ? '' : `:${i + 1}`}`);
    const progress = ids.findLastIndex(id => claimed.has(id)) + 1;
    const hasHistory = ids.some(id => known.has(id));
    const startReset = serverDayBoundary(Date.parse(serverDate(new Date(start), server)), server, 'reset');
    const nextReset = +getNextDailyReset(now, server);
    const amount = reward.daily.reduce((sum, value, index) => {
      if (!value || claimed.has(ids[index])) return sum;
      const scheduled = Math.max(start, startReset + index * DAY_MS);
      const available = hasHistory && +now >= start
        ? reward.singleClaim ? +now : nextReset + Math.max(0, index - progress) * DAY_MS
        : scheduled;
      return available >= +now && available < end && available <= +target ? sum + value : sum;
    }, 0);
    return amount ? [{ ...reward, amount }] : [];
  });
}
