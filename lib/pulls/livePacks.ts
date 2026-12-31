import { useEffect, useState } from 'react';
import { isPackGoodId, MAX_TOPUPS, validPackArt, validRegistration, type PaidPack } from './paidPacks';

function validOffer(pack: PaidPack) {
  const bonus = pack?.topup;
  return pack && typeof pack.id === 'string' && typeof pack.name === 'string'
    && (pack.nameCn === undefined || typeof pack.nameCn === 'string')
    && (pack.projectedEvent === undefined || typeof pack.projectedEvent === 'string')
    && (pack.predictedPricing === undefined || (pack.predictedPricing === true && !pack.period && !pack.goodId && !pack.cardDays))
    && (pack.priceCny === undefined || Number.isFinite(pack.priceCny) && pack.priceCny > 0)
    && (pack.previousIds === undefined || Array.isArray(pack.previousIds) && pack.previousIds.every(id =>
      typeof id === 'string' && id.length > 0 && id.length <= 300 && id !== pack.id))
    && (pack.goodId === undefined || isPackGoodId(pack.goodId))
    && (pack.art === undefined || validPackArt(pack.art))
    && (pack.period === 'topup' ? !!bonus && [bonus.first, bonus.repeat, bonus.reset].every(Number.isSafeInteger)
      && bonus.first > bonus.repeat && bonus.repeat >= 0 && bonus.reset > 0 && pack.originitePrime > 0
      && (bonus.nextReset === undefined || Number.isSafeInteger(bonus.nextReset) && bonus.nextReset > bonus.reset) : bonus === undefined)
    && (pack.goodIds === undefined || Array.isArray(pack.goodIds) && pack.goodIds.every(isPackGoodId))
    && validRegistration(pack.registration)
    && (pack.period === undefined || ['once', 'month', 'week', 'subscription', 'topup'].includes(pack.period))
    && (pack.cardDays === undefined || pack.cardDays === 30)
    && (pack.condition === undefined || typeof pack.condition === 'string')
    && (pack.contents === undefined || Array.isArray(pack.contents) && pack.contents.every(item =>
      item && typeof item.name === 'string' && Number.isSafeInteger(item.count) && item.count > 0))
    && (pack.banner === undefined || typeof pack.banner === 'string')
    && [pack.start, pack.end, pack.expires, pack.limit].every(value => Number.isSafeInteger(value) && value > 0)
    && pack.start < pack.end && pack.start < pack.expires && pack.limit <= (bonus ? MAX_TOPUPS : 99)
    && [pack.orundum, pack.originitePrime, pack.permits, pack.tenRolls].every(value => Number.isSafeInteger(value) && value >= 0)
    && (pack.priceUsdCents === undefined || Number.isSafeInteger(pack.priceUsdCents) && pack.priceUsdCents > 0);
}

/** Same public list for the planner and game import. A failed refresh must
 * never erase a working catalogue or prevent a successful account import. */
export async function fetchPaidPacks(): Promise<PaidPack[] | null> {
  try {
    const response = await fetch('/api/pull-packs', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const { packs } = await response.json();
    return Array.isArray(packs) && packs.length <= 500 && packs.every(validOffer) ? packs : null;
  } catch { return null; }
}

export function useLivePacks(initial: PaidPack[], enabled: boolean, open: boolean) {
  const [fresh, setFresh] = useState<PaidPack[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true, busy = false;
    const refresh = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const packs = await fetchPaidPacks();
      if (active && packs) setFresh(packs);
      busy = false;
    };
    void refresh();
    const timer = window.setInterval(refresh, 5 * 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, open]);
  return fresh ?? initial;
}
