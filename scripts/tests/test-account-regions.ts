import assert from 'node:assert/strict';
import { test } from 'node:test';

/* One account per server (lib/account/accountStore.ts, lib/account/importAccount.ts): a reader
   with Global and Japanese accounts keeps both, each with its own pull history in the archive
   (lib/account/pullArchive.ts), and switches which one the pages read. Run against an in-memory
   browser storage. */
const storage = new Map<string, string>();
(globalThis as any).window = {
  localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } },
  dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {},
};

const tables = { map: { version: 1 as const, chars: { char_002_amiya: { name: 'Amiya', modules: {} } } }, aliases: { byItemId: {}, byArkgraph: {} }, depotNames: [] };
const user = (uid: string, name: string) => ({ status: { uid, nickName: name, nickNumber: '1' }, troop: { chars: { 1: { charId: 'char_002_amiya', level: 1, evolvePhase: 0 } } } });
const pulls = (at: number) => ({ rows: [{ at, poolId: 'POOL', poolName: 'Pool', charId: 'char_002_amiya', charName: 'Amiya', star: 5 }], error: null });

test('importing another server keeps the first one\'s account and pulls; importing it again joins its own history', async () => {
  storage.clear();
  const { importGameAccount } = await import('../../lib/account/importAccount');
  const { storedAccount, storedOtherAccounts, showAccount, forgetShownAccount, parseOtherAccounts, OTHER_ACCOUNTS_KEY } = await import('../../lib/account/accountStore');
  const { collectPullArchives } = await import('../../lib/account/pullArchiveStore');
  const { archiveKey } = await import('../../lib/account/pullArchive');
  const at = (day: number) => new Date(`2026-10-0${day}T12:00:00Z`);
  // Each game account's history, by server and uid: the records keep only when it was last read.
  const archived = (key: string) => collectPullArchives(window.localStorage).find((entry) => archiveKey(entry) === key)?.history.rows.map((row) => row.at);

  importGameAccount(user('100', 'Global Doctor'), tables, pulls(1_790_000_000), 'en', at(1));
  importGameAccount(user('200', 'Japan Doctor'), tables, pulls(1_790_100_000), 'jp', at(2));
  // The Japanese account is shown; the Global one waits. Each has its own archive entry, never
  // mixed; each record says only when its history was read.
  assert.deepEqual([storedAccount()?.server, storedAccount()?.doctor, storedAccount()?.pulls, archived('jp:200')], ['jp', 'Japan Doctor#1', { readAt: at(2).toISOString(), error: null }, [1_790_100_000]]);
  assert.deepEqual(Object.keys(storedOtherAccounts()), ['en']);
  assert.deepEqual([storedOtherAccounts().en?.pulls?.readAt, archived('en:100')], [at(1).toISOString(), [1_790_000_000]]);
  assert.equal('rows' in (storedAccount()?.pulls ?? {}), false, 'no rows on the record');

  // Global again: shown, its history joined with what the archive kept; Japan waits.
  importGameAccount(user('100', 'Global Doctor'), tables, pulls(1_790_200_000), 'en', at(3));
  assert.deepEqual([storedAccount()?.server, storedAccount()?.pulls?.readAt, archived('en:100')], ['en', at(3).toISOString(), [1_790_200_000, 1_790_000_000]]);
  assert.deepEqual(Object.keys(storedOtherAccounts()), ['jp']);
  // A read that failed keeps the archive and says so on the record.
  importGameAccount(user('100', 'Global Doctor'), tables, { rows: null, error: 'HTTP 500' }, 'en', at(4));
  assert.deepEqual([storedAccount()?.pulls, archived('en:100')], [{ readAt: at(3).toISOString(), error: 'HTTP 500' }, [1_790_200_000, 1_790_000_000]]);
  // A file import (no read) keeps the record's status and the archive as they were.
  importGameAccount(user('100', 'Global Doctor'), tables, null, 'en', at(5));
  assert.deepEqual([storedAccount()?.pulls, archived('en:100')], [{ readAt: at(3).toISOString(), error: 'HTTP 500' }, [1_790_200_000, 1_790_000_000]]);

  // The switch swaps which one the pages read; each record is in one place only.
  showAccount('jp');
  assert.equal(storedAccount()?.server, 'jp');
  assert.deepEqual(Object.keys(storedOtherAccounts()), ['en']);
  showAccount('kr');
  assert.equal(storedAccount()?.server, 'jp', 'a server with no record changes nothing');

  // Forgetting the shown one shows the other.
  forgetShownAccount();
  assert.equal(storedAccount()?.server, 'en');
  assert.deepEqual(storedOtherAccounts(), {});
  assert.equal(storage.has(OTHER_ACCOUNTS_KEY), false);
  forgetShownAccount();
  assert.equal(storedAccount(), null);

  // A stored map keeps only records filed under their own server.
  const record = { version: 1, server: 'jp', importedAt: at(1).toISOString(), doctor: null, operators: [], skins: [], cleared: [] };
  assert.deepEqual(Object.keys(parseOtherAccounts(JSON.stringify({ jp: record, kr: record, cn: record, en: 'x' }))), ['jp']);
  assert.deepEqual(parseOtherAccounts('not json'), {});
});

test('a backup carries every server\'s account, and refuses a mislabelled one', async () => {
  storage.clear();
  const { formatBackup, BACKUP_STORES } = await import('../../lib/account/backup');
  const { OTHER_ACCOUNTS_KEY } = await import('../../lib/account/accountStore');
  const record = (server: string) => ({ version: 1, server, importedAt: '2026-10-01T12:00:00.000Z', doctor: null, operators: [], skins: [], cleared: [] });
  storage.set(OTHER_ACCOUNTS_KEY, JSON.stringify({ jp: record('jp'), kr: record('kr') }));
  assert.deepEqual(Object.keys(JSON.parse(formatBackup(window.localStorage)).stores[OTHER_ACCOUNTS_KEY]), ['jp', 'kr']);
  const store = BACKUP_STORES.find((entry) => entry.key === OTHER_ACCOUNTS_KEY)!;
  const mislabelled = JSON.stringify({ kr: record('jp') });
  assert.equal(store.valid(mislabelled, JSON.parse(mislabelled)), false);
});

test('event shop claims survive an unavailable read but never transfer between players or servers', async () => {
  storage.clear();
  const { importGameAccount } = await import('../../lib/account/importAccount');
  const run = (uid: string, server: 'en' | 'jp', claims?: Record<string, number>) => importGameAccount({ ...user(uid, 'Doctor'), ...(claims ? { arkpediaEventPermits: claims } : {}) }, tables, null, server).record;
  assert.deepEqual(run('100', 'en', { act42sre: 3 }).eventPermits, { act42sre: 3 });
  assert.deepEqual(run('100', 'en').eventPermits, { act42sre: 3 });
  assert.deepEqual(run('100', 'en', { act42sre: 0 }).eventPermits, { act42sre: 0 });
  assert.equal(run('200', 'en').eventPermits, undefined);
  assert.equal(run('100', 'jp').eventPermits, undefined);
});

test('Global GP purchases reduce only the matching outstanding plan, once, and survive partial reimports for this player', async () => {
  storage.clear();
  const { importGameAccount } = await import('../../lib/account/importAccount');
  const { storedAccount } = await import('../../lib/account/accountStore');
  const { PULL_PLAN_KEY, parsePullPlan } = await import('../../lib/pulls/plan');
  const { emptyPullPlan } = await import('../../lib/polls/pull-poll-sync');
  const { planPacks, packIncome } = await import('../../lib/pulls/paidPacks');
  const now = new Date('2026-12-28T15:00:00Z');
  const offers = [461, 462].map((id, index) => ({
    id: 'planner-' + id, goodId: 'GP_Once_' + id, name: String(id), limit: 2, priceUsdCents: index ? 899 : 99,
    start: +now - 1000, end: +now + 1000, expires: +now + 2000, banner: 'Demo',
    tenRolls: index, permits: index ? 10 : 2, originitePrime: 0, orundum: 0,
  }));
  const run = (uid: string, info: unknown, server: 'en' | 'jp' = 'en') => importGameAccount({
    ...user(uid, 'Doctor'), shop: { GP: { oneTime: { info }, monthly: { info: [{ id: 'GP_Once_461', count: 2 }] } } },
  }, { ...tables, paidPacks: offers }, null, server, now).record.paidPackPurchases;
  const plan = (n: number) => storage.set(PULL_PLAN_KEY, JSON.stringify({
    ...emptyPullPlan(), paidPacks: { 'planner-461': { quantity: n }, 'planner-462': { quantity: 2 } },
  }));
  const choices = () => parsePullPlan(storage.get(PULL_PLAN_KEY)!).paidPacks!;
  const rows = [{ id: 'GP_Once_461', count: 1 }, { id: 'GP_Once_462', count: 2 }, { id: 'GP_Once_200', count: 1 }];
  const expected = { GP_Once_461: 1, GP_Once_462: 2 };
  plan(1);
  assert.deepEqual(run('100', rows), expected);
  assert.deepEqual(storedAccount()?.paidPackPurchases, expected);
  assert.equal(storage.get(PULL_PLAN_KEY)!.includes('GP_Once_'), false);
  assert.deepEqual(Object.values(choices()).map(item => item.quantity), [0, 0]);
  plan(1);
  assert.deepEqual(run('100', rows), expected);
  const packs = planPacks(offers, choices(), +now, expected);
  assert.deepEqual(packs.map(p => [p.bought, p.remaining, p.quantity]), [[1, 1, 1], [2, 0, 0]]);
  assert.equal(packIncome(packs, +now).cents, 99);
  assert.deepEqual(run('100', [{ id: 'GP_Once_462', count: 3 }]), expected);
  assert.deepEqual(run('100', undefined), expected);
  assert.deepEqual(run('100', [{ id: 'GP_Once_461', count: 2 }]), { ...expected, GP_Once_461: 2 });
  assert.equal(choices()['planner-461'].quantity, 0);
  assert.equal(run('200', undefined), undefined);
  assert.equal(run('100', rows, 'jp'), undefined);
});

test('card extensions and rotating shop purchases reconcile once, preserving ambiguous or other server plans', async () => {
  storage.clear();
  const { importGameAccount } = await import('../../lib/account/importAccount');
  const { PULL_PLAN_KEY, parsePullPlan } = await import('../../lib/pulls/plan');
  const { emptyPullPlan } = await import('../../lib/polls/pull-poll-sync');
  const { currentPack, planPacks, packIncome } = await import('../../lib/pulls/paidPacks');
  const { incomeBetween, monthlyCardIncome } = await import('../../lib/pulls/pulls');
  const now = new Date('2026-12-28T15:00:00Z');
  const item = { start: 1, end: 9e14, expires: 9e14, name: 'Test', limit: 3, orundum: 0, originitePrime: 0, permits: 0, tenRolls: 0 };
  const offers = [
    { ...item, id: 'card', originitePrime: 6, priceUsdCents: 499, goodId: 'GP_mCard_1', period: 'subscription' as const, cardDays: 30 },
    { ...item, id: 'starter', goodId: 'GP_Once_206', limit: 1, period: 'once' as const, cardDays: 30 },
    { ...item, id: 'chips', goodIds: ['GP_gM_84_M_2'], period: 'month' as const },
  ];
  const id = currentPack(offers[2], +now).id;
  const run = (days: number, bought: number | null, chips: number, server: 'en' | 'jp' = 'en') => {
    const player = user('101', 'Doctor');
    importGameAccount({
      ...player, status: { ...player.status, monthlySubscriptionEndTime: +now / 1000 + days * 86400 },
      shop: { GP: {
        oneTime: bought === null ? undefined : { info: [{ id: 'GP_Once_206', count: bought }] },
        monthly: { curGroupId: 'gM_84', info: [{ id: 'GP_gM_84_M_2', count: chips }] },
      } },
    }, { ...tables, paidPacks: offers }, null, server, now);
  };
  run(0, 0, 0);
  storage.set(PULL_PLAN_KEY, JSON.stringify({
    ...emptyPullPlan(), paidPacks: { card: { quantity: 1 } },
  }));
  const buyer = user('101', 'Doctor');
  const reimported = new Date('2026-12-29T15:00:00Z');
  const { record } = importGameAccount({
    ...buyer, status: { ...buyer.status, monthlySubscriptionEndTime: Date.parse('2027-01-27T11:00:00Z') / 1000 },
    shop: { GP: { oneTime: { info: [] } } },
  }, { ...tables, paidPacks: offers }, null, 'en', reimported);
  const updated = planPacks(offers, parsePullPlan(storage.get(PULL_PLAN_KEY)!).paidPacks!, +reimported, record.paidPackPurchases, record.wallet?.monthlyCardUntil);
  assert.equal(packIncome(updated, Infinity).cents, 0);
  assert.equal(packIncome(updated, Infinity).originitePrime, 0);
  const to = new Date('2027-02-20T15:00:00Z');
  assert.deepEqual(monthlyCardIncome(incomeBetween(reimported, to), { from: reimported, to, coveredDays: updated[0].activeDays }),
    { cards: 0, originitePrime: 0, orundum: 29 * 200 });
  assert.equal(parsePullPlan(storage.get(PULL_PLAN_KEY)!).paidPacks!.card.quantity, 0, '29 days left still covers the planned card');
  storage.clear();
  run(0, 0, 0);
  storage.set(PULL_PLAN_KEY, JSON.stringify({
    ...emptyPullPlan(), paidPacks: { card: { quantity: 2 }, starter: { quantity: 1 }, [id]: { quantity: 2 } },
  }));
  const counts = () => Object.values(parsePullPlan(storage.get(PULL_PLAN_KEY)!).paidPacks!).map(item => item.quantity);
  run(30, 1, 2, 'jp');
  assert.deepEqual(counts(), [2, 1, 2]);
  run(30, 1, 1);
  assert.deepEqual(counts(), [2, 0, 1]);
  run(60, 1, 2);
  assert.deepEqual(counts(), [1, 0, 0]);
  run(60, 1, 2);
  assert.deepEqual(counts(), [1, 0, 0]);
  run(90, null, 2);
  assert.deepEqual(counts(), [0, 0, 0], 'the cap removes impossible purchases even without a confirmed receipt');
  storage.clear();
  const saved = () => parsePullPlan(storage.get(PULL_PLAN_KEY)!).paidPacks!;
  const seed = (quantity: number) => storage.set(PULL_PLAN_KEY, JSON.stringify({
    ...emptyPullPlan(), paidPacks: { card: { quantity, priceUsdCents: 320 }, starter: { quantity: 1 } },
  }));
  seed(1);
  run(61, null, 0, 'jp');
  assert.equal(saved().card.quantity, 1);
  run(61, null, 0);
  run(60, null, 0);
  assert.deepEqual(saved(), { card: { quantity: 0, priceUsdCents: 320 }, starter: { quantity: 1 } });
  seed(3);
  run(31, null, 0);
  run(30, null, 0);
  assert.deepEqual(saved(), { card: { quantity: 1, priceUsdCents: 320 }, starter: { quantity: 1 } });
});

test('OP purchase baselines survive inconclusive imports without promising a bonus', async () => {
  storage.clear();
  const { importGameAccount } = await import('../../lib/account/importAccount');
  const { PULL_PLAN_KEY, parsePullPlan } = await import('../../lib/pulls/plan');
  const { emptyPullPlan } = await import('../../lib/polls/pull-poll-sync');
  const { planPacks } = await import('../../lib/pulls/paidPacks');
  const now = new Date('2026-12-28T15:00:00Z');
  const reset = Date.parse('2026-01-16T15:00:00Z');
  const key = 'op-6@' + reset;
  const tier = {
    id: 'planner-6', name: '6 Originite Prime', period: 'topup' as const, topup: { first: 6, repeat: 1, reset },
    start: reset, end: +now + 1000, expires: +now + 1000, priceUsdCents: 499, originitePrime: 6,
    permits: 0, tenRolls: 0, orundum: 0, limit: 999,
  };
  storage.set(PULL_PLAN_KEY, JSON.stringify({
    ...emptyPullPlan(), paidPacks: { [tier.id]: { quantity: 4, assumeBonusAt: reset } },
  }));
  function run(count?: number, uid = '101', server: 'en' | 'jp' = 'en') {
    const { record } = importGameAccount({
      ...user(uid, 'Doctor'), arkpediaPrimePurchases: count === undefined ? undefined : { [key]: count },
    }, { ...tables, paidPacks: [tier] }, null, server, now);
    const choices = parsePullPlan(storage.get(PULL_PLAN_KEY)!).paidPacks!;
    assert.equal(choices[tier.id].assumeBonusAt, undefined);
    const [row] = planPacks([tier], choices, +now, record.paidPackPurchases);
    return [row.bonus, row.quantity];
  }
  assert.deepEqual(run(0), ['available', 4]);
  assert.deepEqual(run(), ['unknown', 4]);
  assert.deepEqual(run(), ['unknown', 4]);
  assert.deepEqual(run(1), ['used', 3]);
  assert.deepEqual(run(), ['used', 3]);
  assert.deepEqual(run(1), ['used', 3]);
  assert.deepEqual(run(3), ['used', 1]);
  assert.deepEqual(run(5, '106', 'jp'), ['unknown', 1]);
  assert.deepEqual(run(5, '102'), ['used', 1]);
  assert.deepEqual(run(0, '103'), ['available', 1]);
  assert.deepEqual(run(undefined, '103'), ['unknown', 1]);
  assert.deepEqual(run(1, '104'), ['used', 1]);
});
