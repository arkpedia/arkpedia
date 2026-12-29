/**
 * A game import, applied: what the account owns (lib/account/accountStore), and the planner's
 * roster and depot (lib/planner/gameAccount), all three replaced by what the account holds.
 * The planner's plans move their starts with the roster when it next reads it
 * (lib/planner/ownedSync.ts), and its goals stay. The pull history is added to, not replaced
 * (lib/account/pulls.ts): the read joins the pull archive's entry for this game account
 * (lib/account/pullArchive, by server and uid) and, when the import is the stored record's
 * player (samePlayer), that record's entry too, which is the same one unless the record was
 * written before the profile kept the uid. The record itself keeps only when the history was
 * last read. The account page calls it. Another server's record is never replaced: the shown
 * one, if it is another server's, waits under its own (accountStore OTHER_ACCOUNTS_KEY).
 */
import { paidPackClaims, parsePackClaims, type PackClaims } from '@/lib/account-import/paidPackClaims';
import { PULL_PLAN_KEY, parsePullPlan } from '@/lib/pulls/plan';
import { PULL_PLAN_EVENT } from '@/lib/polls/pull-poll-sync';
import { activeCardDays, cardCapacity, currentPack, packClaimKey, type PaidPack } from '@/lib/pulls/paidPacks';
import type { ImportAliases } from '@/lib/planner/foreignImport';
import { readGameAccount, type GameAccountMap, type TrainingCounted } from '@/lib/planner/gameAccount';
import { writeDepot } from '@/lib/planner/depot';
import { writeRoster } from '@/lib/planner/roster';
import type { ServerId } from '@/lib/account-import/yostar';
import { accountFromGame, storedAccount, storedOtherAccounts, writeAccount, writeOtherAccounts, type AccountRecord } from './accountStore';
import { mergePulls, type PullHistory, type PullRead } from './pulls';
import { accountArchiveKey, archiveFromAccount, archiveKey, unionPullHistory } from './pullArchive';
import { collectPullArchives, migrateLegacyPullRows, restorePullArchives } from './pullArchiveStore';
import { rememberSiteServer } from '@/lib/time/siteServer';

/**
 * Whether an import is the stored account's player: the same server, and the same game uid when
 * both records know it (a record from before the profile kept none). Only then does the pull
 * history kept so far join the new one; another server's or another account's pulls never do.
 */
export function samePlayer(stored: AccountRecord | null, imported: AccountRecord): boolean {
  if (!stored || stored.server !== imported.server) return false;
  const was = stored.profile?.uid ?? null, is = imported.profile?.uid ?? null;
  return was === null || is === null || was === is;
}

export interface ImportTables {
  paidPacks?: PaidPack[];
  map: GameAccountMap;
  aliases: ImportAliases;
  /** Every material the planner's depot tracks. */
  depotNames: string[];
}

export interface ImportResult {
  record: AccountRecord;
  operators: number;
  materials: number;
  /** Character ids no record answers to yet. */
  unknown: string[];
  /** The skill in the Training Room, counted as already trained (readGameAccount). */
  training?: TrainingCounted;
}

// Account only for newly covered days. An extension from a Starter Monthly
// Pack must not also fulfil a planned generic card. Missing shop data or an
// ambiguous change in expiry never establishes a specific purchase.
function addedCards(offers: PaidPack[], previous: AccountRecord, imported: AccountRecord, observed: PackClaims, now: number) {
  const end = imported.wallet?.monthlyCardUntil;
  if (!end || !previous.wallet) return 0;
  const previousDays = activeCardDays(now, previous.wallet.monthlyCardUntil);
  let days = activeCardDays(now, end) - previousDays;
  for (const offer of offers) {
    if (!offer.cardDays || offer.period === 'subscription') continue;
    const key = packClaimKey(offer);
    if (!key || observed[key] === undefined || !previous.paidPackPurchases) return 0;
    const before = previous.paidPackPurchases[key];
    if (before === undefined || observed[key] < before) return 0;
    days -= (observed[key] - before) * offer.cardDays;
  }
  // If the previous card has elapsed, some days of a newly imported card
  // may already have been used. Even one remaining day proves coverage.
  return Math.max(0, previousDays ? Math.floor(days / 30) : Math.ceil(days / 30));
}

// Retire newly purchased copies from the plan without inferring which
// restricted permits are still unspent. Never copy purchase counts to a plan.
function reconcilePacks(offers: PaidPack[], previous: PackClaims | undefined, current: PackClaims, cardCount: number, activeDays: number) {
  try {
    const raw = window.localStorage.getItem(PULL_PLAN_KEY);
    if (!raw) return;
    const plan = parsePullPlan(raw);
    if (!plan.paidPacks) return;
    let changed = false;
    for (const offer of offers) {
      const goodId = packClaimKey(offer);
      const choice = plan.paidPacks[offer.id];
      if (!choice) continue;
      if (offer.topup && goodId && current[goodId] !== undefined && choice.assumeBonusAt) {
        delete choice.assumeBonusAt;
        changed = true;
      }
      if (!choice.quantity) continue;
      // Unlimited top-ups are planned additions. Only a change since a known
      // baseline can fulfil them. A first import may contain older purchases.
      if (offer.topup && (!goodId || previous?.[goodId] === undefined)) continue;
      const bought = offer.period === 'subscription' ? cardCount
        : goodId && current[goodId] ? current[goodId] - (previous?.[goodId] ?? 0) : 0;
      // Even if we cannot establish which product granted days, purchases
      // beyond the current cap must never reappear as coverage runs down.
      const limit = offer.period === 'subscription' ? cardCapacity(offer, activeDays) : choice.quantity;
      const quantity = Math.min(limit, Math.max(0, choice.quantity - bought));
      if (quantity === choice.quantity) continue;
      choice.quantity = quantity;
      changed = true;
    }
    if (!changed) return;
    window.localStorage.setItem(PULL_PLAN_KEY, JSON.stringify(plan));
    window.dispatchEvent(new Event(PULL_PLAN_EVENT));
  } catch { /* Leave an unreadable plan intact. The game import can still succeed. */ }
}

/** `pulls`: what this import read of the pull history, or null when it did not ask (a file).
 *  `server`: the one it was read from. */
export function importGameAccount(user: Record<string, any>, tables: ImportTables, pulls: PullRead | null, server: ServerId, now = new Date()): ImportResult {
  // Rows an older build left on the records join the archive first, so this read joins them.
  migrateLegacyPullRows();
  const imported = accountFromGame(user, tables.map, server, now);
  const shown = storedAccount(), others = { ...storedOtherAccounts() };
  // This server's earlier record, shown or waiting: its pull history is the one this joins.
  const earlier = shown?.server === server ? shown : others[server] ?? null;
  // What the archive kept of this player's history: this game account's entry, and the stored
  // record's when that is the same player under another key (a record with no uid).
  const keys = new Set([accountArchiveKey(imported), ...(samePlayer(earlier, imported) && earlier ? [accountArchiveKey(earlier)] : [])]);
  const kept = collectPullArchives(window.localStorage).filter((entry) => keys.has(archiveKey(entry)))
    .reduce<PullHistory | undefined>((joined, entry) => (joined ? unionPullHistory(joined, entry.history) : entry.history), undefined);
  const history = pulls ? mergePulls(kept, pulls, now) : undefined;
  // The record keeps when its history was last read: this read's result, or for an import that
  // did not ask (a file), what the same player's record said.
  const status = history ? { readAt: history.readAt, error: history.error } : samePlayer(earlier, imported) ? earlier?.pulls : undefined;
  const { roster, depot, training, unknown } = readGameAccount(user, tables.map, tables.aliases, tables.depotNames);
  const eventPermits = { ...(samePlayer(earlier, imported) ? earlier?.eventPermits : {}), ...imported.eventPermits };
  const offers = (tables.paidPacks ?? []).map(offer => currentPack(offer, +now));
  const sameGlobal = server === 'en' && imported.profile?.uid && imported.profile.uid === earlier?.profile?.uid;
  const previous = sameGlobal ? earlier.paidPackPurchases : undefined;
  const pending = sameGlobal ? earlier.unconfirmedBonusTiers : undefined;
  const baseline = pending ? { ...Object.fromEntries(pending.map(key => [key, 0])), ...previous } : previous;
  const gifts = server === 'en' ? paidPackClaims(user.shop?.GP, offers, +now) : undefined;
  const prime = server === 'en' ? parsePackClaims(user.arkpediaPrimePurchases) : undefined;
  const observed = prime || gifts ? { ...gifts, ...prime } : undefined;
  // Prior evidence survives a partial read only within the same sale or reset period.
  // A positive purchase is permanent for the reset. A previous zero cannot
  // prove that a bonus is still available after an inconclusive reimport.
  const tierKeys = new Set(offers.filter(offer => offer.topup).map(packClaimKey));
  const unconfirmed = Object.entries(baseline ?? {}).filter(([key, count]) => key.startsWith('op-')
    && count === 0 && observed?.[key] === undefined && (!tierKeys.size || tierKeys.has(key))).map(([key]) => key);
  const verified = previous && Object.fromEntries(Object.entries(previous)
    .filter(([key, count]) => !key.startsWith('op-') || count > 0));
  const purchases = observed ? { ...observed } : verified;
  if (observed && purchases && verified) {
    for (const offer of offers) {
      const goodId = packClaimKey(offer);
      if (goodId && offer.start <= +now && +now < offer.expires && verified[goodId] !== undefined) {
        purchases[goodId] = Math.max(verified[goodId], observed[goodId] ?? 0);
      }
    }
  }
  const record: AccountRecord = {
    ...imported,
    ...(purchases && Object.keys(purchases).length ? { paidPackPurchases: purchases } : {}),
    ...(unconfirmed.length ? { unconfirmedBonusTiers: unconfirmed } : {}),
    ...(Object.keys(eventPermits).length ? { eventPermits } : {}),
    operatorBuilds: roster, ...(status ? { pulls: status } : {}),
  };
  // The history goes to the archive, as a union, before the record it was read for is written.
  if (history) restorePullArchives([archiveFromAccount(record, history)]);
  // The import is shown; the record it takes the place of, if another server's, waits.
  delete others[server];
  if (shown && shown.server !== server) others[shown.server] = shown;
  writeOtherAccounts(others);
  writeAccount(record);
  const activeDays = activeCardDays(+now, imported.wallet?.monthlyCardUntil);
  if (server === 'en' && offers.length && (observed || activeDays)) {
    const bought = observed && previous && earlier ? addedCards(offers, earlier, imported, observed, +now) : 0;
    reconcilePacks(offers, baseline, observed ?? {}, bought, activeDays);
  }
  // The site follows the account just imported, whatever server the nav showed before.
  rememberSiteServer(server);
  writeRoster(roster);
  writeDepot(depot);
  return { record, operators: Object.keys(roster).length, materials: Object.values(depot).filter((count) => count > 0).length, ...(training ? { training } : {}), unknown };
}
