import { DAY_MS, getNextWeeklyReset, parseInstant, serverInstant, toServerTime } from '@/lib/time/servers.mjs';
import type { EventPack } from '@/lib/events/tableRewards';
import { planningWindowEnd } from './planningWindows';
import { MONTHLY_CARD_DAILY_ORUNDUM, ORUNDUM_PER_ORIGINITE, ORUNDUM_PER_PULL, type Holdings, type UpcomingBanner } from './pulls';

/** Global shop metadata on the otherwise shared event reward records. */
export interface PackOffer extends EventPack {
  art?: string;
  artKey?: string;
  goodId?: string;
  priceUsdCents?: number;
}
export interface StorePack extends PackOffer {
  period: 'once' | 'month' | 'week' | 'subscription' | 'topup';
  firstBonus?: number;
  repeatBonus?: number;
  bonusResetAt?: string;
  nextBonusResetAt?: string;
  goodIds?: string[];
  condition?: string;
  cardDays?: number;
  registration?: { start: string; end?: string; days: number };
}

export interface PaidPack extends Holdings {
  id: string;
  /** A future event offer, estimated from the corresponding CN shop tier. */
  predictedPricing?: true;
  projectedEvent?: string;
  nameCn?: string;
  priceCny?: number;
  /** Earlier projections that this confirmed offer replaces. */
  previousIds?: string[];
  art?: string;
  topup?: { first: number; repeat: number; reset: number; nextReset?: number };
  goodId?: string;
  goodIds?: string[];
  period?: StorePack['period'];
  registration?: StorePack['registration'];
  condition?: string;
  cardDays?: number;
  contents?: { name: string; count: number; hasIcon?: boolean }[];
  name: string;
  start: number;
  end: number;
  limit: number;
  priceUsdCents?: number;
  tenRolls: number;
  /** A named permit can only fund this banner, even after its sale ends. */
  banner?: string;
  expires: number;
}

export function validRegistration(rule: PaidPack['registration']) {
  if (rule === undefined) return true;
  if (!rule || !Number.isSafeInteger(rule.days) || rule.days < 1 || rule.days > 365) return false;
  const start = parseInstant(rule.start);
  const end = parseInstant(rule.end);
  return !!start && (rule.end === undefined || !!end && end > start);
}

export type PackChoices = Record<string, { quantity: number; priceUsdCents?: number; assumeBonusAt?: number }>;
export const MAX_TOPUPS = 999;
export function validPackArt(value: unknown): value is string {
  if (process.env.NODE_ENV === 'development' && typeof value === 'string') value = value.replace(/^\/_tables(?=\/content-art\/shop-packs\/)/, '');
  return typeof value === 'string' && /^\/content-art\/[\w .()'&/-]+\.(webp|png|jpg)$/i.test(value) && !value.includes('..');
}
export const MAX_PRICE_CENTS = 999999;

export function parsePackChoices(input: unknown): PackChoices {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 500) throw new Error('Invalid paid packs.');
  return Object.fromEntries(Object.entries(input).map(([id, choice]) => {
    if (!id || id.length > 300 || !choice || typeof choice !== 'object' || Array.isArray(choice)) throw new Error('Invalid paid pack.');
    const { quantity, priceUsdCents, assumeBonusAt } = choice;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_TOPUPS
      || (assumeBonusAt !== undefined && (!Number.isSafeInteger(assumeBonusAt) || assumeBonusAt <= 0))
      || (priceUsdCents !== undefined && (!Number.isInteger(priceUsdCents) || priceUsdCents < 1 || priceUsdCents > MAX_PRICE_CENTS))) {
      throw new Error('Invalid paid pack quantity or price.');
    }
    return [id, { quantity, ...(assumeBonusAt ? { assumeBonusAt } : {}), ...(priceUsdCents !== undefined ? { priceUsdCents } : {}) }];
  }));
}

export const isPackGoodId = (id: unknown): id is string => typeof id === 'string'
  && /^GP_(?:(?:Once|Condition|NpOne|mCard)_\d+|NpOne_nc_\d+(?:_\d+)?|g[MW]_\d+_[MW]_\d+)$/.test(id) && id.length <= 64;

/** Rotating offers have a separate plan and purchase ledger each reset. */
export function currentPack(offer: PaidPack, now: number): PaidPack {
  const { period, topup } = offer;
  if (topup?.nextReset && now >= topup.nextReset) {
    // A previous cycle's ID cannot establish the new cycle's bonus.
    return { ...offer, goodId: undefined, topup: { ...topup, reset: topup.nextReset, nextReset: undefined } };
  }
  if (period !== 'month' && period !== 'week') return offer;
  const date = new Date(now);
  const local = toServerTime(date, 'en');
  const end = period === 'week' ? +getNextWeeklyReset(date, 'en')
    : serverInstant(local.getUTCFullYear(), local.getUTCMonth() + 2, 1, 4, 'en');
  const start = period === 'week' ? end - 7 * DAY_MS
    : serverInstant(local.getUTCFullYear(), local.getUTCMonth() + 1, 1, 4, 'en');
  return { ...offer, id: offer.id + '@' + start, start, end, expires: end };
}

export function packClaimKey(offer: PaidPack) {
  if (offer.period === 'subscription') return;
  if (offer.topup) return 'op-' + offer.originitePrime + '@' + offer.topup.reset;
  if (offer.period === 'month' || offer.period === 'week') {
    // The first table ID identifies the offer series. A purchase can match any
    // of its explicit rotating IDs, but never a different series or reset.
    const series = offer.goodIds?.[0] ?? offer.goodId;
    return series && series + '@' + offer.start;
  }
  return offer.goodId;
}

export function activeCardDays(now: number, until?: string | null) {
  if (!until) return 0;
  const end = Date.parse(until);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / DAY_MS)) : 0;
}

/** Starter days can be added last, even beyond the regular card cap. */
export function cardCapacity(offer: PaidPack, activeDays: number) {
  return Math.max(0, offer.limit - Math.ceil(activeDays / (offer.cardDays ?? 30)));
}

export type PlannedPack = PaidPack & {
  bonus?: 'available' | 'used' | 'unknown';
  includeBonus?: boolean;
  upcoming: boolean;
  priceEdited: boolean;
  quantity: number; closed: boolean; bought: number; remaining: number; needsImport: boolean; activeDays?: number;
};

// Quantity and manual USD overrides survive confirmation. A deliberate
// edit on the confirmed offer always wins, including an explicit zero.
export function reconcilePackChoices(offers: readonly PaidPack[], choices: PackChoices) {
  let result = choices;
  for (const offer of offers) {
    for (const id of offer.previousIds ?? []) {
      if (id === offer.id || !Object.hasOwn(result, id)) continue;
      if (result === choices) result = { ...choices };
      if (!Object.hasOwn(result, offer.id)) result[offer.id] = result[id];
      delete result[id];
    }
  }
  return result;
}

export function planPacks(offers: readonly PaidPack[], choices: PackChoices, now: number, purchases: Readonly<Record<string, number>> | undefined, cardUntil?: string | null, registeredAt?: string | null): PlannedPack[] {
  const currentChoices = reconcilePackChoices(offers, choices);
  const replaced = new Set(offers.flatMap(offer => offer.previousIds ?? []));
  return offers.flatMap(raw => {
    if (replaced.has(raw.id)) return [];
    const offer = currentPack(raw, now);
    if (offer.registration) {
      const registered = registeredAt ? Date.parse(registeredAt) : NaN;
      const { start, end, days } = offer.registration;
      if (now < Date.parse(start) || (end && now >= Date.parse(end) + days * DAY_MS)) return [];
      if (registered > now || registered < Date.parse(start) || (end && registered >= Date.parse(end)) || now >= registered + days * DAY_MS) return [];
    }
    const upcoming = now < offer.start;
    // Plan event sales before opening. Rotating offers, subscriptions and
    // account-specific offers still require their real availability window.
    if (upcoming && (offer.period || offer.registration)) return [];
    const choice = currentChoices[offer.id];
    const key = upcoming || offer.predictedPricing ? undefined : packClaimKey(offer);
    const claimed = key ? purchases?.[key] : undefined;
    const bonus = !offer.topup ? undefined : claimed === undefined ? 'unknown' as const
      : claimed > 0 ? 'used' as const : 'available' as const;
    const includeBonus = bonus === 'available' || (bonus === 'unknown' && choice?.assumeBonusAt === offer.topup?.reset);
    const needsImport = !offer.topup && !!key && (claimed === undefined || claimed > offer.limit);
    const bought = !offer.topup && claimed && claimed <= offer.limit ? claimed : 0;
    const activeDays = offer.period === 'subscription' ? activeCardDays(now, cardUntil) : undefined;
    const remaining = activeDays === undefined ? offer.limit - bought
      : cardCapacity(offer, activeDays);
    const quantity = Math.min(choice?.quantity ?? 0, remaining);
    const closed = now >= offer.end;
    if (now >= offer.expires || (closed && !quantity)) return [];
    return [{ ...offer, upcoming, priceEdited: choice?.priceUsdCents !== undefined, bonus, includeBonus, quantity, bought, remaining, closed, needsImport, activeDays, priceUsdCents: choice?.priceUsdCents ?? offer.priceUsdCents }];
  });
}

export function plannedCardDays(packs: readonly PlannedPack[]) {
  return packs.reduce((sum, pack) => sum + pack.quantity * (pack.cardDays ?? 0), 0);
}

export function packOriginite(pack: PlannedPack, quantity = pack.quantity) {
  const { topup, originitePrime, includeBonus } = pack;
  if (!topup || !quantity) return originitePrime * quantity;
  const first = includeBonus ? 1 : 0;
  return originitePrime * quantity + topup.first * first + topup.repeat * (quantity - first);
}

/** Compare the entire offer, independently of the forecast date. Only these
 * additional rewards lack a budget entry. Never count ordinary contents twice. */
export function packValue(pack: PlannedPack, useOP: boolean) {
  let signInOP = 0, signInOrundum = 0, specialPulls = 0;
  for (const { name, count } of pack.contents ?? []) {
    if (name === 'Originite Prime from sign-ins') signInOP += count;
    if (name === 'Orundum from sign-ins') signInOrundum += count;
    if (name === 'Ten-roll Kernel Headhunting Permit' || name === 'Special Ten-roll Headhunting Permit') specialPulls += 10 * count;
  }
  const copies = pack.quantity || 1;
  const op = packOriginite(pack, copies) + signInOP * copies;
  const equivalent = copies * ((pack.permits + specialPulls) * ORUNDUM_PER_PULL + pack.orundum
    + signInOrundum + (pack.cardDays ?? 0) * MONTHLY_CARD_DAILY_ORUNDUM) + (useOP ? op * ORUNDUM_PER_ORIGINITE : 0);
  // Keep the numerator in integer cents until the final division for half-cent ties.
  const rate = !equivalent ? (op ? 'opOff' : 'noRate') : !pack.priceUsdCents ? 'unpriced'
    : Math.round(pack.priceUsdCents * copies * ORUNDUM_PER_PULL / equivalent);
  return { rate, signInOP, signInOrundum } as const;
}

export function packIncome(packs: readonly PlannedPack[], when: number) {
  const result: Holdings & { bannerPulls: number; cents: number; missingPrice: boolean; quantity: number; predictedPricing?: true } =
    { orundum: 0, originitePrime: 0, permits: 0, bannerPulls: 0, cents: 0, missingPrice: false, quantity: 0 };
  for (const pack of packs) {
    if (!pack.quantity || pack.start > when) continue;
    result.quantity += pack.quantity;
    if (pack.predictedPricing && !pack.priceEdited && pack.priceUsdCents) result.predictedPricing = true;
    if (pack.priceUsdCents) result.cents += pack.priceUsdCents * pack.quantity;
    else result.missingPrice = true;
    result.orundum += pack.orundum * pack.quantity;
    result.originitePrime += packOriginite(pack);
    if (pack.banner) result.bannerPulls += pack.permits * pack.quantity;
    else result.permits += pack.permits * pack.quantity;
  }
  return result;
}

/** Carry restricted permits on the eligible banner so the budget and certificate
 * projections use the same tickets without adding them to ordinary holdings. */
export function withPackTickets(banners: UpcomingBanner[], packs: readonly PlannedPack[]) {
  const tickets = packs.filter(pack => pack.quantity && pack.banner);
  if (!tickets.length) return banners;
  return banners.map(banner => {
    const packTickets = tickets.filter(pack => pack.banner === banner.name)
      .map(pack => ({ start: pack.start, pulls: pack.permits * pack.quantity }));
    return packTickets.length ? { ...banner, packTickets } : banner;
  });
}

export function paidBannerPulls(banner: UpcomingBanner, when: Date): number {
  if (!banner.packTickets || +when >= planningWindowEnd(banner)) return 0;
  return banner.packTickets.reduce((sum, ticket) => sum + (ticket.start <= +when ? ticket.pulls : 0), 0);
}
