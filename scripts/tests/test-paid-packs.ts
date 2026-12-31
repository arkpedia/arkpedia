import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TableRewardGroup } from '../../lib/events/tableRewards';
import { ALL_BANNERS } from '../../lib/pulls/sources';
import { planBudgets, parsePullPlan } from '../../lib/pulls/plan';
import { projectCertShops } from '../../lib/pulls/bannerCertificates';
import { compilePaidPacks } from '../../lib/pulls/paidPacksServer';
import { packIncome, packValue, paidBannerPulls, planPacks, reconcilePackChoices, withPackTickets, type PackOffer } from '../../lib/pulls/paidPacks';
import { emptyPullPlan } from '../../lib/polls/pull-poll-sync';

const start = '2026-12-17T15:00:00Z', end = '2026-12-30T11:00:00Z';
const now = new Date('2026-12-28T15:00:00Z');
const first = { ...ALL_BANNERS[0], category: 'standard', poolId: null, ruleType: null, name: 'Test banner',
  start: '2026-12-17', startAt: start, end: '2026-12-31', endAt: '2026-12-31T11:00:00Z',
  freeTicketSchedule: [], freeTicket: 0, freeDaily: 0, freePulls: 0 };
const second = { ...first, name: 'Other', end: '2027-01-02', endAt: '2027-01-02T11:00:00Z' };
const banners = [first, second];
const offer = (name: string, permit: string, count: number, priceUsdCents?: number): PackOffer => ({
  name, start, end, priceUsdCents, limit: 2, contents: [{ name: permit, count, kind: 'permit' }],
});
const group: TableRewardGroup = {
  kind: 'packs', title: 'Sale', source: 'notice', region: 'Global', items: [],
  packs: [offer('Pack', 'Test banner Headhunting Permit', 2, 99), offer('Bundle', 'Test banner Ten-roll Headhunting Permit', 1, 899)],
};
const compile = (...groups: TableRewardGroup[]) => compilePaidPacks({ events: { sale: { groups } } }, banners);
const offers = compile(group);
const choose = (quantity: number) => Object.fromEntries(offers.map(pack => [pack.id, { quantity }]));

test('per-pull rates round once in cents and include banner tickets and fractional currency exactly once', () => {
  const [singles, bundle] = planPacks(offers, choose(0), +now, undefined);
  assert.equal(packValue(singles, true).rate, 50);
  assert.equal(packValue({ ...singles, quantity: 2 }, true).rate, 50);
  assert.equal(packValue({ ...bundle, bought: 2, remaining: 0 }, false).rate, 90);
  assert.equal(packValue({ ...bundle, priceUsdCents: 1 }, true).rate, 0);
  assert.equal(packValue({ ...bundle, priceUsdCents: undefined }, true).rate, 'unpriced');
  const [fraction, mixed, materials] = planPacks(compile({ ...group, packs: [
    offer('Fractional', 'Orundum', 400, 199),
    { ...offer('Mixed', 'Ten-roll Headhunting Permit', 1, 2599), contents: [
      { name: 'Ten-roll Headhunting Permit', count: 1, kind: 'permit' },
      { name: 'Originite Prime', count: 42, kind: 'currency' },
    ] },
    offer('Materials', 'LMD', 3000, 99),
  ] }), {}, +now, undefined);
  assert.equal(packValue(fraction, true).rate, 299);
  assert.equal(packValue(mixed, true).rate, 115);
  assert.equal(packValue(mixed, false).rate, 260);
  assert.equal(packValue(materials, true).rate, 'noRate');
});

test('conditional sign-ins, Special and Kernel ten-rolls have comparable rates without becoming forecast income', () => {
  const raw = compile({ ...group, packs: [
    { ...offer('Sign-ins', '', 1, 99), contents: [
      { name: 'Originite Prime from sign-ins', count: 1, kind: 'currency' },
      { name: 'Orundum from sign-ins', count: 800, kind: 'currency' },
    ] },
    offer('Special', 'Special Ten-roll Headhunting Permit', 1, 2599),
    offer('Kernel', 'Ten-roll Kernel Headhunting Permit', 1, 999),
  ] });
  const planned = planPacks(raw, Object.fromEntries(raw.map(pack => [pack.id, { quantity: 1 }])), +now, undefined);
  assert.deepEqual(planned.map(pack => packValue(pack, true).rate), [61, 260, 100]);
  assert.deepEqual(planned.map(pack => packValue(pack, false).rate), [74, 260, 100]);
  assert.deepEqual(packIncome(planned, +now), { cents: 3697, quantity: 3, missingPrice: false, permits: 0, bannerPulls: 0, orundum: 0, originitePrime: 0 });
});

test('confirmed Global sales deduplicate and only count exact ticket matches or ordinary currency', () => {
  assert.equal(offers.length, 2);
  assert.deepEqual(compile(group, group), offers);
  assert.deepEqual(compile({ ...group, region: 'CN' }, { ...group, inherited: 'original' }), []);
  const packs = compile({ ...group, packs: [
    offer('Wrong banner', 'Another Headhunting Permit', 10),
    offer('Wrong permit', 'Kernel Headhunting Permit', 10),
    offer('Selector', 'Top Operator Transfer Permit', 1),
    { ...offer('Missing end', 'Headhunting Permit', 10), end: null },
    { name: 'Ordinary', start, end, contents: [
      { name: 'Ten-roll Headhunting Permit', count: 1, kind: 'permit' },
      { name: 'Headhunting Permit', count: 3, kind: 'permit' },
      { name: 'Originite Prime', count: 10, kind: 'currency' },
      { name: 'Orundum', count: 2000, kind: 'currency' },
    ] },
  ] });
  assert.equal(packs.length, 4);
  assert.ok(packs.slice(0, 3).every(pack => !pack.permits && pack.contents?.length));
  const ordinary = packs[3];
  const selected = planPacks(packs, { [ordinary.id]: { quantity: 2 } }, +now, undefined);
  assert.deepEqual(packIncome(selected, +now), { quantity: 1, cents: 0, missingPrice: true, permits: 13, bannerPulls: 0, orundum: 2000, originitePrime: 10 });
  assert.equal(packIncome(selected, Date.parse(start) - 1).quantity, 0);
  assert.equal(packIncome(selected, Date.parse(start)).quantity, 1);
});

test('selection respects the sale limit and existing tickets last past sale close until banner close', () => {
  assert.equal(packIncome(planPacks(offers, {}, +now, undefined), +now).quantity, 0);
  for (const [quantity, cents, pulls] of [[1, 998, 12], [2, 1996, 24], [5, 1996, 24]]) {
    const total = packIncome(planPacks(offers, choose(quantity), +now, undefined), +now);
    assert.deepEqual([total.cents, total.bannerPulls, total.permits], [cents, pulls, 0]);
  }
  assert.equal(planPacks(offers, {}, Date.parse(end), undefined).length, 0);
  assert.equal(planPacks(offers, choose(1), Date.parse(end), undefined).filter(p => p.closed).length, 2);
  assert.equal(planPacks(offers, choose(1), Date.parse(first.endAt), undefined).length, 0);
});

test('only the matching banner uses its paid tickets, independent of free tickets and later budgets', () => {
  const funded = withPackTickets(banners, planPacks(offers, choose(1), +now, undefined));
  const goals = banners.map(b => ({ banner: b.name, spendOn: b.end, pulls: 20, ticketUsed: true }));
  const [a, b] = planBudgets(goals, funded, now, () => 50);
  assert.deepEqual([a.free, a.packTickets, a.available, a.paid, a.remaining], [0, 12, 62, 8, 42]);
  assert.deepEqual([b.packTickets, b.available, b.spentBefore, b.remaining], [0, 42, 8, 22]);
  const unused = planBudgets([{ ...goals[0], pulls: 1 }, goals[1]], funded, now, () => 50);
  assert.equal(unused[1].available, 50);
  const projection = projectCertShops({
    goals, banners: funded, odds: {}, now, server: 'en', recruitment: 0,
    yellow: { enabled: true, holdings: 0, mode: 'auto', budgets: {}, boughtThisMonth: false },
    green: { enabled: false, holdings: 0, tier1Pulls: 3, tier2: true, tier3Pulls: 0, boughtThisMonth: false, includeWeekly: false },
    walletAtWithShop: () => 0,
  });
  assert.deepEqual(projection.greenCredits.map(row => row.amount), [12 * 19]);
});

test('plan files store quantities and price edits only, and reject unsafe edits', () => {
  const id = offers[0].id;
  const read = (choice: unknown) => parsePullPlan(JSON.stringify({ ...emptyPullPlan(), paidPacks: { [id]: choice } })).paidPacks!;
  const restored = read({ quantity: 2, priceUsdCents: 150, permits: 999 });
  assert.deepEqual(restored[id], { quantity: 2, priceUsdCents: 150 });
  assert.equal(packIncome(planPacks(offers, restored, +now, undefined), +now).cents, 300);
  for (const bad of [null, { quantity: 1.5 }, { quantity: -1 }, { quantity: 1, priceUsdCents: 0 }, { quantity: 1, priceUsdCents: 1e10 }]) {
    assert.throws(() => read(bad), /Invalid paid pack/);
  }
});

test('active sale windows, explicit product IDs and purchase evidence are required', async () => {
  const { paidPackClaims, parsePackClaims } = await import('../../lib/account-import/paidPackClaims');
  const sale: PackOffer = { ...group.packs![0], goodId: 'GP_Once_461' };
  const [pack] = compile({ ...group, packs: [sale] });
  assert.equal(pack.goodId, 'GP_Once_461');
  const ahead = planPacks([pack], { [pack.id]: { quantity: 1 } }, pack.start - 1, { GP_Once_461: 1 });
  assert.equal(ahead[0].upcoming, true);
  assert.equal(ahead[0].bought, 0);
  assert.equal(packIncome(ahead, pack.start - 1).quantity, 0);
  assert.equal(planPacks([pack], {}, pack.start, undefined).length, 1);
  const row = { id: 'GP_Once_461', count: 1 };
  assert.deepEqual(paidPackClaims({ oneTime: { info: [row] } }, [pack], +now), { GP_Once_461: 1 });
  for (const info of [undefined, [row, row], [{ ...row, count: '1' }], [{ ...row, count: -1 }], [{ ...row, count: 3 }]]) {
    assert.equal(paidPackClaims({ oneTime: { info } }, [pack], +now), undefined);
  }
  assert.equal(paidPackClaims({ oneTime: { info: [row] } }, [pack], pack.start - 1), undefined);
  assert.equal(paidPackClaims({ oneTime: { info: [row] } }, [pack], pack.expires), undefined);
  assert.equal(paidPackClaims({ oneTime: { info: [row] } }, [{ ...pack, goodId: undefined }], +now), undefined);
  assert.equal(planPacks([pack], {}, +now, { GP_Once_461: 3 })[0].bought, 0);
  assert.equal(parsePackClaims({ unrelated: 1 }), undefined);
  assert.equal(parsePackClaims({ GP_Once_461: '2' }), undefined);
});

test('Global month resets rotate purchase evidence and quantities at exactly 04:00 server time', async () => {
  const { paidPackClaims, parsePackClaims } = await import('../../lib/account-import/paidPackClaims');
  const { currentPack } = await import('../../lib/pulls/paidPacks');
  const [offer] = compilePaidPacks({ events: {}, storePacks: [{
    name: 'Monthly test', goodIds: ['GP_gM_83_M_2', 'GP_gM_84_M_2'], period: 'month', limit: 3,
    contents: [{ name: 'Chip', count: 6, kind: 'item' }], priceUsdCents: 199,
  }] }, []);
  const reset = Date.parse('2027-01-01T11:00:00Z');
  const dec = currentPack(offer, reset - 1), jan = currentPack(offer, reset);
  assert.equal(dec.start, Date.parse('2026-12-01T11:00:00Z'));
  assert.equal(dec.end, reset);
  assert.equal(jan.start, reset);
  assert.equal(jan.end, Date.parse('2027-02-01T11:00:00Z'));
  const info = [{ id: 'GP_gM_84_M_2', count: 2 }];
  const claims = paidPackClaims({ monthly: { curGroupId: 'gM_84', info } }, [dec], reset - 1);
  assert.deepEqual(parsePackClaims(claims), claims);
  const plan = { [dec.id]: { quantity: 2 } };
  const selected = planPacks([offer], plan, reset - 1, claims);
  assert.deepEqual(selected.map(p => [p.bought, p.remaining, p.quantity]), [[2, 1, 1]]);
  assert.equal(packIncome(selected, Infinity).cents, 199);
  assert.equal(packIncome(selected, Infinity).permits, 0);
  assert.deepEqual(planPacks([offer], plan, reset, claims).map(p => [p.bought, p.remaining, p.quantity]), [[0, 3, 0]]);
  assert.equal(paidPackClaims({ monthly: { curGroupId: 'gM_85', info } }, [jan], reset), undefined);
  assert.equal(paidPackClaims({ monthly: { info } }, [jan], reset), undefined);
});

test('general, conditional and free offers keep separate availability, contents and pull eligibility', async () => {
  const { paidPackClaims } = await import('../../lib/account-import/paidPackClaims');
  const [limited] = compilePaidPacks({ events: {}, storePacks: [{
    name: 'Starter', goodId: 'GP_NpOne_nc_7', period: 'once', limit: 2, priceUsdCents: 2999,
    condition: 'First 14 days', registration: { start, end, days: 14 },
    contents: [{ name: 'Special Ten-roll Headhunting Permit', count: 1, kind: 'item' }],
  }] }, []);
  assert.equal(planPacks([limited], {}, Date.parse(start) - 1, undefined).length, 0);
  assert.equal(planPacks([limited], {}, Date.parse(end) + 14 * 86400000, undefined).length, 0);
  const claims = paidPackClaims({ choose: { info: [{ id: limited.goodId, count: 1 }] } }, [limited], +now);
  const eligible = planPacks([limited], { [limited.id]: { quantity: 2 } }, +now, claims, null, start);
  assert.deepEqual(eligible.map(p => [p.bought, p.remaining, p.quantity]), [[1, 1, 1]]);
  assert.equal(packIncome(eligible, +now).permits, 0);
  assert.equal(packIncome(eligible, +now).cents, 2999);
  assert.equal(planPacks([limited], {}, Date.parse(start) + 14 * 86400000, claims, null, start).length, 0);
  assert.equal(compile({ ...group, packs: [offer('Gift (Free)', 'Headhunting Permit', 1)] }).length, 0);
});

test('explicit card purchases cap coverage and do not duplicate daily rewards or the purchase OP', async () => {
  const { plannedCardDays } = await import('../../lib/pulls/paidPacks');
  const { incomeBetween, monthlyCardIncome } = await import('../../lib/pulls/pulls');
  const card = { ...offers[0], period: 'subscription' as const, limit: 3, cardDays: 30, originitePrime: 6, permits: 0 };
  const expiry = new Date(+now + 32 * 86400000).toISOString();
  const selected = planPacks([card], choose(3), +now, undefined, expiry);
  assert.equal(selected[0].remaining, 1);
  assert.equal(packIncome(selected, +now).originitePrime, 6);
  assert.equal(plannedCardDays(selected), 30);
  const to = new Date(+now + 121 * 86400000);
  const coveredDays = plannedCardDays(selected) + selected[0].activeDays!;
  assert.deepEqual(monthlyCardIncome(incomeBetween(now, to), { from: now, to, expiresAt: expiry, coveredDays }),
    { cards: 0, orundum: 62 * 200, originitePrime: 0 });
});

test('all six OP tiers distinguish first totals from repeats, honor overrides and invalidate old resets', async () => {
  const { primePurchases, cashProgress } = await import('../../lib/account-import/primePurchases');
  const { parsePackClaims } = await import('../../lib/account-import/paidPackClaims');
  const reset = Date.parse('2026-01-16T15:00:00Z');
  const next = Date.parse('2027-01-16T15:00:00Z');
  const numbers = [[1, 2, 0, 99], [6, 6, 1, 499], [20, 20, 4, 1499],
    [40, 40, 10, 2999], [66, 66, 24, 4999], [130, 130, 55, 9999]];
  const tiers = compilePaidPacks({ events: {}, storePacks: numbers.map(([base, firstBonus, repeatBonus, priceUsdCents]) => ({
    name: base + ' Originite Prime', period: 'topup', firstBonus, repeatBonus, priceUsdCents,
    bonusResetAt: new Date(reset).toISOString(), nextBonusResetAt: new Date(next).toISOString(),
    contents: [{ name: 'Originite Prime', kind: 'currency', count: base }],
  })) }, []);
  const choose = (quantity: number) => Object.fromEntries(tiers.map(tier => [tier.id, { quantity }]));
  const goodList = numbers.map(([diamondNum, bonus, plusNum], index) => ({
    goodId: 'live-tier-' + index, diamondNum, doubleCount: diamondNum + bonus, plusNum,
  }));
  const counts = cashProgress(goodList.map(({ goodId }) => ({ id: goodId, count: 1 })))!;
  const used = primePurchases(counts, tiers, +now, { goodList });
  const available = primePurchases(new Map(), tiers, +now);
  assert.equal(Object.keys(used!).length, 6);
  assert.deepEqual(parsePackClaims(available), available);
  assert.ok(!JSON.stringify(used).includes('live-tier'));
  const allFirst = planPacks(tiers, choose(1), +now, available);
  assert.ok(allFirst.every(pack => pack.bonus === 'available' && pack.quantity === 1));
  const tier = allFirst[5];
  assert.equal(packValue({ ...tier, quantity: 0 }, true).rate, 128);
  assert.equal(packValue({ ...tier, quantity: 2 }, true).rate, 150);
  assert.equal(packValue({ ...tier, includeBonus: false }, true).rate, 180);
  assert.equal(packValue(tier, false).rate, 'opOff');
  assert.equal(packIncome(allFirst, +now).originitePrime, 527);
  assert.equal(packIncome(allFirst, +now).cents, 20094);
  const two = packIncome(planPacks(tiers, choose(2), +now, available), +now);
  assert.equal(two.originitePrime, 884);
  assert.equal(two.cents, 40188);
  assert.equal(packIncome(planPacks(tiers, choose(1), +now, used), +now).originitePrime, 357);
  const manual = parsePullPlan(JSON.stringify({ ...emptyPullPlan(), paidPacks: {
    [tiers[0].id]: { quantity: 2, assumeBonusAt: reset, priceUsdCents: 45 },
  } })).paidPacks!;
  const result = planPacks(tiers, manual, +now, undefined);
  assert.equal(result[0].bonus, 'unknown');
  assert.equal(packIncome(result, +now).originitePrime, 4);
  assert.equal(packIncome(result, +now).cents, 90);
  assert.equal(packIncome(planPacks(tiers, manual, +now, used), +now).originitePrime, 2);
  assert.equal(packIncome(planPacks(tiers, manual, next, available), next).originitePrime, 2);
  assert.equal(planPacks(tiers, choose(1), next, used)[0].bonus, 'unknown');
  const row = goodList[0];
  const incomplete = new Map([[row.goodId, 1], ['unknown-product', 1]]);
  assert.deepEqual(primePurchases(incomplete, tiers, +now, { goodList }), { ['op-1@' + reset]: 1 });
  assert.equal(primePurchases(new Map([['unknown-product', 1]]), tiers, +now, { goodList }), undefined);
  assert.equal(primePurchases(counts, tiers, +now, { goodList: [...goodList, { ...row, goodId: 'ambiguous', doubleCount: 0 }] }), undefined);
  for (const shop of [undefined, {}, { goodList, result: 2 }, { goodList: [row, row] }, { goodList: [null] },
    { goodList: [{ ...row, doubleCount: 2 }] }, { goodList: [{ ...row, plusNum: -1 }] }]) {
    assert.equal(primePurchases(counts, tiers, +now, shop), undefined);
  }
  for (const info of [undefined, {}, [null], [{ id: row.goodId, count: -1 }], [{ id: row.goodId, count: '1' }]]) {
    assert.equal(cashProgress(info), undefined);
  }
});

test('regular cards stack OP and coverage while active days remain ahead of extensions even when excluded', async () => {
  const { plannedCardDays } = await import('../../lib/pulls/paidPacks');
  const { incomeBetween, monthlyCardIncome } = await import('../../lib/pulls/pulls');
  const packs = compilePaidPacks({ events: {}, storePacks: [
    { name: 'Monthly Card', period: 'subscription', limit: 3, cardDays: 30, priceUsdCents: 499, contents: [
      { name: 'Originite Prime', count: 6, kind: 'currency' }, { name: 'Orundum per day', count: 200, kind: 'other' },
    ] },
    { name: 'Starter', period: 'once', limit: 1, cardDays: 30, priceUsdCents: 699, contents: [
      { name: 'Headhunting Permit', count: 3, kind: 'permit' },
    ] },
  ] }, []);
  const day = 86400000;
  const forecast = (cards: number, days: number, active = 0, skip = false, starter = 0) => {
    const expiresAt = new Date(+now + active * day).toISOString();
    const to = new Date(+now + days * day);
    const planned = planPacks(packs, { [packs[0].id]: { quantity: cards }, [packs[1].id]: { quantity: starter } }, +now, undefined, expiresAt);
    assert.deepEqual(planned.map(pack => packValue(pack, true).rate), [42, 54]);
    assert.deepEqual(planned.map(pack => packValue(pack, false).rate), [50, 54]);
    const paid = packIncome(planned, +to);
    const card = monthlyCardIncome(incomeBetween(now, to), { from: now, to, expiresAt, coveredDays: active + plannedCardDays(planned), skipDays: skip ? active : 0 });
    return [paid.cents, paid.originitePrime + card.originitePrime, paid.orundum + card.orundum];
  };
  for (const n of [0, 1, 2, 3]) {
    assert.deepEqual(forecast(n, 200), [n * 499, n * 6, n * 6000]);
    assert.deepEqual(forecast(n, 5), [n * 499, n * 6, n ? 1000 : 0]);
  }
  assert.deepEqual(forecast(0, 100, 10), [0, 0, 2000]);
  assert.deepEqual(forecast(1, 5, 10, true), [499, 6, 0]);
  assert.deepEqual(forecast(1, 15, 10, true), [499, 6, 1000]);
  assert.deepEqual(forecast(1, 100, 10, true), [499, 6, 6000]);
  assert.deepEqual(forecast(3, 100, 30, true), [998, 12, 12000]);
  assert.deepEqual(forecast(3, 100, 90), [0, 0, 18000]);
  assert.deepEqual(forecast(3, 140, 0, false, 1), [2196, 18, 24000]);
  const saved = { ...emptyPullPlan(), includeActiveCard: false };
  assert.equal(parsePullPlan(JSON.stringify(saved)).includeActiveCard, false);
  assert.throws(() => parsePullPlan(JSON.stringify({ ...saved, includeActiveCard: 'yes' })));
});

test('the Worker pack API leaves the schedule and art tables in static storage', async () => {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: ['pages/api/pull-packs.ts'], bundle: true, write: false, metafile: true,
    platform: 'node', packages: 'external', define: { 'process.env.ARKPEDIA_WORKER': '"1"' },
  });
  const inputs = Object.keys(result.metafile.inputs);
  assert.deepEqual(inputs.filter(path => path.startsWith('data/') || path === 'lib/pulls/schedule.ts'), []);
  assert.match(result.outputFiles[0].text, /_tables\/pull-packs\.json/);
});

test('event projections fund ordinary and restricted draws only from opening, and migrate once', () => {
  const opening = +now + 3600000;
  const forecast = { ...offers[0], id: 'forecast/first', start: opening, predictedPricing: true as const, priceCny: 6, priceUsdCents: 99 };
  const ordinary = { ...forecast, id: 'forecast/ordinary', banner: undefined, permits: 1 };
  const choices = { [forecast.id]: { quantity: 1, priceUsdCents: 149 }, [ordinary.id]: { quantity: 2 } };
  const selected = planPacks([forecast, ordinary], choices, +now, undefined);
  assert.equal(packIncome(selected, opening - 1).quantity, 0);
  assert.equal(packIncome([selected[0]], opening).predictedPricing, undefined, 'an edited price is not the prediction');
  assert.equal(packIncome([selected[1]], opening).predictedPricing, true);
  assert.deepEqual(packIncome(selected, opening), { quantity: 3, cents: 347, missingPrice: false, predictedPricing: true,
    permits: 2, bannerPulls: 2, orundum: 0, originitePrime: 0 });
  const [target, other] = withPackTickets(banners, selected);
  assert.equal(paidBannerPulls(target, new Date(opening - 1)), 0);
  assert.equal(paidBannerPulls(target, new Date(opening)), 2);
  assert.equal(paidBannerPulls(other, new Date(opening)), 0);
  const confirmed = { ...offers[0], id: 'global/first', previousIds: [forecast.id], priceUsdCents: 199 };
  const updated = reconcilePackChoices([confirmed], choices);
  assert.deepEqual(updated, { [confirmed.id]: choices[forecast.id], [ordinary.id]: choices[ordinary.id] });
  const total = packIncome(planPacks([forecast, confirmed], choices, +now, undefined), Infinity);
  assert.equal(total.cents, 149);
  assert.equal(total.predictedPricing, undefined);
  assert.equal(packIncome(planPacks([confirmed], { ...choices, [confirmed.id]: { quantity: 0 } }, +now, undefined), Infinity).cents, 0);
});
