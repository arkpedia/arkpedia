import { isPackGoodId, packClaimKey, type PaidPack } from '@/lib/pulls/paidPacks';

export type PackClaims = Record<string, number>;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 99;

function counts(info: unknown) {
  if (!Array.isArray(info) || info.length > 5000) return;
  const result = new Map<string, number>();
  for (const row of info) {
    if (!row || typeof row.id !== 'string') return;
    if (!isPackGoodId(row.id)) continue;
    if (!count(row.count) || result.has(row.id)) return;
    result.set(row.id, row.count);
  }
  return result;
}

interface Progress { info?: unknown; curGroupId?: unknown }
interface GiftShop { oneTime?: Progress; choose?: Progress; conditionChoose?: Progress; monthly?: Progress; weekly?: Progress }

/** Work with the public offer IDs and the existing sync response only. Never
 * infer a shop rotation from its serial number or retain unrelated purchases. */
export function paidPackClaims(shop: GiftShop | undefined, offers: readonly PaidPack[], now: number): PackClaims | undefined {
  if (!shop) return;
  const normal = counts(shop.oneTime?.info);
  const choice = counts(shop.choose?.info);
  const conditional = counts(shop.conditionChoose?.info);
  const monthly = counts(shop.monthly?.info), weekly = counts(shop.weekly?.info);
  const claims: PackClaims = {};
  for (const offer of offers) {
    const key = packClaimKey(offer);
    if (offer.topup || !key || offer.start > now || now >= offer.expires) continue;
    if (Object.hasOwn(claims, key)) return;
    const ids = offer.goodIds ?? (offer.goodId ? [offer.goodId] : []);
    const month = offer.period === 'month', week = offer.period === 'week';
    let amount: number | undefined;
    if (month || week) {
      const group = month ? shop.monthly : shop.weekly;
      const progress = month ? monthly : weekly;
      if (!progress || typeof group?.curGroupId !== 'string' || !group.curGroupId) continue;
      const active = ids.filter(id => id.startsWith('GP_' + group.curGroupId + '_'));
      if (active.length !== 1) continue;
      amount = progress.get(active[0]) ?? 0;
    } else {
      const progress = [normal, choice, conditional];
      const found = ids.flatMap(id => progress.map(rows => rows?.get(id))).filter(count);
      if (found.length > 1) continue;
      amount = found[0] ?? (normal && offer.goodId?.startsWith('GP_Once_') ? 0 : undefined);
    }
    if (amount !== undefined && amount <= offer.limit) claims[key] = amount;
  }
  return Object.keys(claims).length ? claims : undefined;
}

export function parsePackClaims(input: unknown): PackClaims | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return;
  const entries = Object.entries(input);
  if (!entries.length || entries.length > 500 || !entries.every(([key, value]) => {
    const [id, reset, extra] = key.split('@');
    if (/^op-\d{1,4}$/.test(id)) return extra === undefined && /^\d{13}$/.test(reset)
      && Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 1_000_000;
    return isPackGoodId(id) && count(value) && extra === undefined
      && (reset === undefined || /^GP_g[MW]_/.test(id) && /^\d{13}$/.test(reset));
  })) return;
  return Object.fromEntries(entries);
}
