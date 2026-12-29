import { currentPack, packClaimKey, type PaidPack } from '@/lib/pulls/paidPacks';
import type { PackClaims } from './paidPackClaims';

const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);

export function cashProgress(info: unknown) {
  if (!Array.isArray(info) || info.length > 500) return;
  const counts = new Map<string, number>();
  for (const row of info) {
    if (!row || !validId(row.id) || !Number.isSafeInteger(row.count) || row.count < 0
      || row.count > 1_000_000 || counts.has(row.id)) return;
    counts.set(row.id, row.count);
  }
  return counts;
}

/** Join the current shop to syncData in browser memory. A tier must agree on
 * base OP, first total and repeat bonus. No assumption about product IDs or
 * their suffixes across regions and bonus resets. Only tier counts survive. */
export function primePurchases(counts: ReadonlyMap<string, number>, offers: readonly PaidPack[], now: number,
  shop?: { result?: unknown; goodList?: unknown }): PackClaims | undefined {
  const active = offers.map(pack => currentPack(pack, now)).filter(pack =>
    pack.topup && pack.topup.reset <= now && pack.start <= now && now < pack.end);
  const claims: PackClaims = {};
  if (!active.length || new Set(active.map(pack => pack.originitePrime)).size !== active.length) return;
  if (counts.size === 0) {
    for (const offer of active) claims[packClaimKey(offer)!] = 0;
    return claims;
  }
  if (!shop || (shop.result !== undefined && shop.result !== 0) || !Array.isArray(shop.goodList)
    || shop.goodList.length === 0 || shop.goodList.length > 100) return;
  const ids = new Set<string>();
  const tiers = new Set<number>();
  for (const row of shop.goodList) {
    if (!row || !validId(row.goodId) || ids.has(row.goodId)
      || ![row.diamondNum, row.plusNum, row.doubleCount].every(Number.isSafeInteger)) return;
    ids.add(row.goodId);
    const offer = active.find(pack => pack.originitePrime === row.diamondNum);
    if (!offer?.topup) continue;
    if (tiers.has(row.diamondNum)) return;
    tiers.add(row.diamondNum);
    if (row.plusNum !== offer.topup.repeat || row.doubleCount !== offer.originitePrime + offer.topup.first) continue;
    const key = packClaimKey(offer)!;
    claims[key] = counts.get(row.goodId) ?? 0;
  }
  // A positive history row outside the live catalogue may reflect stale IDs.
  // Keep matched purchases but don't turn an uncertain absence into a bonus.
  if ([...counts].some(([id, count]) => count > 0 && !ids.has(id))) {
    for (const key of Object.keys(claims)) if (!claims[key]) delete claims[key];
  }
  return Object.keys(claims).length ? claims : undefined;
}
