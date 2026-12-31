import { savingsTimeline } from '../../lib/pulls/savingsTimeline';
import { dailyRecruitAverage, recruitmentTimeline, smartRecruitPool } from '../../lib/pulls/recruitmentCertificates';
import firstClears from '../../data/pull-first-clears.json';
import freeRewardCatalogue from '../../data/free-rewards.json';
import type { FreeRewardCatalogue } from '../../lib/pulls/freeRewardCatalogue';
import { importedPotentials, rosterBannerCerts } from '../../lib/pulls/rosterCertificates';
import { projectCertificateIncome, estimatedBannerCerts } from '../../lib/pulls/bannerCertificates';
import { certificateSpending } from '../../lib/pulls/incomeSettings';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableBannerFreePulls, goalsAtBannerEnd, MAX_PROGRESS_ITEMS, parsePullPlan, planBudgets, planHorizon, savingsAfterPlanAt, validPlanDate, type SavedPullPlan } from '../../lib/pulls/plan';
import { bannerHaul, eventRewardsEnd, incomeBetween, monthlyCardIncome, remainingEventPermits, plainEventName, rerunBacklogEvent, rerunOriginalStages, rerunsClearedByTicks, rerunStagePrefix, type PullEventReward, type UpcomingBanner } from '../../lib/pulls/pulls';
import type { Skin } from '../../lib/skins/skinTypes';
import { parsePastProgress } from '../../lib/pulls/pastProgress';
import { ALL_BANNERS, bundledBacklogSources } from '../../lib/pulls/sources';
import { publicFileExists } from '../../lib/assets/publicAssets';
import { openSkinCollections } from '../../lib/pulls/currentPlan';
const now = new Date('2026-09-01T12:00:00Z');
function banner(name: string, start = '2026-09-02', end = '2026-09-15', freeTicket = 0): UpcomingBanner {
  return { ...ALL_BANNERS[0], name, start, end, startAt: `${start}T15:00:00Z`, endAt: `${end}T11:00:00Z`, freeDaily: 0, freeTicket, freePulls: freeTicket };
}
const a = banner('First'); const b = banner('Second', '2026-09-16', '2026-09-29');
const saved: SavedPullPlan = { version: 1, orundum: '12345', originite: '60', permits: '10', reservedOP: '42', until: '2026-09-29', manualEventDate: '', bannerName: b.name, monthlyCard: true, includeBacklog: true, annihilationDone: false, doneEvents: ['event'], doneKeys: ['main_0'], clearedReruns: ['rerun'], future: { sidestory: 2 }, goals: [{ banner: a.name, spendOn: a.end, pulls: 80, ticketUsed: false }] };
test('every planner resource icon is published', () => {
  for (const path of [
    '/material-icons/Orundum.webp',
    '/material-icons/Originite Prime.webp',
    '/material-icons/Headhunting Permit.webp',
    '/material-icons/Distinction Certificate.webp',
    '/material-icons/Intelligence Certificate.webp',
  ]) assert.ok(publicFileExists(path), `Missing pull planner asset: ${path}`);
});
test('saved plans round trip all resource, content, and goal settings', () => {
  assert.deepEqual(parsePullPlan(JSON.stringify(saved)), saved);
});
test('a plan an older build saved with an account\'s thousands of reward ticks still loads', () => {
  /* A long-played account's import claims thousands of sign-in and mission rewards
     (lib/account/rewardClaims.ts), more with every event, and older builds mirrored them all
     into the saved plan. That plan is still in readers' browsers, so it has to load with as
     many ticks as the past-progress store itself accepts. */
  const doneKeys = Array.from({ length: MAX_PROGRESS_ITEMS }, (_, i) => `free:signin:${i}`);
  const doneEvents = Array.from({ length: 2001 }, (_, i) => `event:${i}`);
  const progress = { doneKeys, doneEvents, annihilationDone: false, ticksFrom: '2026-10-27T00:00:00.000Z' };
  assert.ok(parsePastProgress(JSON.stringify(progress)), 'the past-progress store accepts this many ticks');
  const restored = parsePullPlan(JSON.stringify({ ...saved, ...progress }));
  assert.deepEqual(restored.doneKeys, doneKeys);
  assert.deepEqual(restored.doneEvents, doneEvents);
  assert.throws(() => parsePullPlan(JSON.stringify({ ...saved, doneKeys: [...doneKeys, 'one-too-many'] })), /doneKeys/);
});
test('saved closing instants round trip alongside manual goals, and refuse timestamps without a timezone', () => {
  const plan = { ...saved, goals: saved.goals.map(goal => ({ ...goal, bannerEndAt: '2026-09-15T11:00:00Z' })) };
  assert.deepEqual(parsePullPlan(JSON.stringify(plan)), plan);
  for (const bannerEndAt of ['2026-09-15T11:00:00', 'bad', null, 123]) {
    assert.throws(() => parsePullPlan(JSON.stringify({ ...plan, goals: [{ ...plan.goals[0], bannerEndAt }] })), /deadline/);
  }
});
test('imports reject wrong versions, invalid dates, duplicate goals, unsafe values and oversized input', () => {
  for (const value of [{...saved, version: 2}, {...saved, originite: '-2'}, {...saved, permits: 'Infinity'}, {...saved, goals: [...saved.goals, ...saved.goals]}, {...saved, until: '2026-02-30'}, {...saved, monthlyCard: 'yes'}, {...saved, goals: [{...saved.goals[0], pulls: 1.5}]}, {...saved, goals: [{...saved.goals[0], ticketUsed: 'yes'}]}, {...saved, future: JSON.parse('{"__proto__": 1}')}]) assert.throws(() => parsePullPlan(JSON.stringify(value)));
  assert.throws(() => parsePullPlan(' '.repeat(250001)));
  assert.throws(() => parsePullPlan('{invalid'), /valid JSON/);
  assert.equal(validPlanDate('2028-02-29'), true);
  assert.equal(validPlanDate('2026-02-29'), false);
});
test('spending dates set order and earlier budgets reduce later savings', () => {
  const rows = planBudgets([{banner: b.name, spendOn: b.end, pulls: 60}, {banner: a.name, spendOn: a.end, pulls: 80}], [a,b], now, () => 100);
  assert.equal(rows[0].goal.banner, a.name);
  assert.equal(rows[0].remaining, 20);
  assert.equal(rows[1].available, 20);
  assert.equal(rows[1].shortfall, 40);
  assert.equal(rows[1].remaining, -40);
});
test('same-day budgets follow actual closes, independent of the order they were added', () => {
  const early = { ...a, name: 'Early', endAt: '2026-09-15T11:00:00Z' };
  const late = { ...a, name: 'Late', endAt: '2026-09-15T19:00:00Z' };
  const rows = planBudgets([{banner: late.name, spendOn: late.end, pulls: 20}, {banner: early.name, spendOn: early.end, pulls: 30}], [late, early], now,
    date => date < new Date(early.endAt) ? 50 : 70);
  assert.deepEqual(rows.map(row => row.goal.banner), ['Early', 'Late']);
  assert.deepEqual(rows.map(row => row.available), [50, 40]);
  assert.equal(rows.at(-1)!.remaining, 20);
});
test('a banner can use its event first clears and permits at their shared closing deadline', async () => {
  const { bannerHaul, pullsFrom, incomeBetween } = await import('../../lib/pulls/pulls');
  const { planningDeadline } = await import('../../lib/pulls/planningWindows');
  const event: PullEventReward = { ...a, name: 'Thunder', event: 'Thunder', op: 29, inBacklog: false, rerun: false, hasShop: true, shopPermits: 3 };
  const deadline = planningDeadline(a, a.end);
  const haul = bannerHaul([event], deadline, {cleared: new Set()});
  assert.equal(haul.op, 29);
  assert.equal(haul.permits, 3);
  const emptyIncome = incomeBetween(now, now);
  assert.equal(pullsFrom({orundum: 0, originitePrime: haul.op, permits: haul.permits}, emptyIncome).pulls, 11);
  assert.equal(pullsFrom({orundum: 0, originitePrime: 0, permits: haul.permits}, emptyIncome).pulls, 3, 'OP conversion off leaves permits');
  assert.equal(bannerHaul([event], new Date(deadline.getTime() - 1), {cleared: new Set()}).op, 0);
});
test('negative balances are carried forward instead of inventing savings', () => {
  const rows = planBudgets([{banner: a.name, spendOn: a.end, pulls: 120}, {banner: b.name, spendOn: b.end, pulls: 50}], [a,b], now, () => 100);
  assert.equal(rows[1].available, -20);
  assert.equal(rows[1].shortfall, 70);
});
test('free tickets cover only their own banner; unused freebies never carry forward', () => {
  const free = banner('Free', a.start, a.end, 10);
  const rows = planBudgets([{banner: free.name, spendOn: free.end, pulls: 5}, {banner: b.name, spendOn: b.end, pulls: 100}], [free,b], now, () => 100);
  assert.equal(rows[0].paid, 0);
  assert.equal(rows[0].remaining, 100);
  assert.equal(rows[1].available, 100);
});
test('daily freebies unlock by spending date and exclude past unclaimed days', () => {
  const free = {...banner('Free', '2026-09-01', '2026-09-14', 10), freeDaily: 14};
  assert.equal(availableBannerFreePulls(free, new Date('2026-09-07T23:59:59Z'), new Date('2026-09-05T12:00:00Z')), 13);
  assert.equal(availableBannerFreePulls(free, new Date('2026-09-07T23:59:59Z'), new Date('2026-09-05T12:00:00Z'), true), 3);
  assert.equal(availableBannerFreePulls(free, new Date('2026-09-30'), new Date('2026-09-20')), 0);
});
test('cumulative funds retain fractions and income is not added again per banner', () => {
  const rows = planBudgets([{banner:a.name, spendOn:a.end, pulls:1},{banner:b.name, spendOn:b.end, pulls:1}], [a,b], now, date => date < new Date('2026-09-16') ? Math.floor(780/600) : Math.floor(1200/600));
  assert.equal(rows[0].remaining, 0);
  assert.equal(rows[1].available, 1);
  assert.equal(rows[1].remaining, 0);
});
test('past budgets are not charged to current holdings again; unknown future budgets stay reserved', () => {
  const rows=planBudgets([{banner:a.name, spendOn:'2026-08-30', pulls:500},{banner:'Missing', spendOn:'2026-09-15', pulls:50},{banner:b.name, spendOn:b.end, pulls:70}], [a,b], now, () =>100);
  assert.equal(rows[0].issue, 'expired');
  assert.equal(rows[0].paid,0);
  assert.equal(rows[1].issue, 'missing');
  assert.equal(rows[2].available,50);
});
test('changed banner windows are visible and never grant invalid free pulls', () => {
  const rows=planBudgets([{banner:a.name, spendOn:'2026-09-25', pulls:50}], [a], now, () =>100);
  assert.equal(rows[0].issue, 'outside');
  assert.equal(rows[0].free,0);
  assert.equal(rows[0].paid,50);
});

test('schedule corrections update reward snapshots without changing their rewards', async () => {
  const { resolvePullSchedule } = await import('../../lib/pulls/schedule');
  const old = {...a, name:'Rage of the Many', op:27};
  const [updated] = resolvePullSchedule([old], [{name:'Rage of The Many',global_date:'2026/09/16–2026/09/30'}]);
  assert.equal(updated.start, '2026-09-16');
  assert.equal(updated.end, '2026-09-30');
  assert.equal(updated.op, 27);
  assert.deepEqual(resolvePullSchedule([old], [{name:old.name,global_date:null}]), []);
  assert.deepEqual(resolvePullSchedule([old], [{name:old.name,global_date:'2026/02/30–2026/03/10'}]), []);
});

test('skin selections preserve older plans, deduplicate imports and reject malformed lists', () => {
  assert.equal(parsePullPlan(JSON.stringify(saved)).skinIds, undefined);
  assert.deepEqual(parsePullPlan(JSON.stringify({...saved, skinIds:['Surtr / Test', 'Surtr / Test']})).skinIds, ['Surtr / Test']);
  for (const skinIds of ['bad', [5], ['x'.repeat(201)], Array(2001).fill('a')]) assert.throws(() => parsePullPlan(JSON.stringify({...saved, skinIds})));
});

test('skin reserves use catalogue OP prices only, retain extra savings and flag missing prices', async () => {
  const { pullSkinCatalogue, skinReservation } = await import('../../lib/pulls/skins');
  const { default: skins } = await import('../../data/skins.json');
  const catalogue = pullSkinCatalogue(skins);
  assert.ok(catalogue.length > 300);
  assert.ok(catalogue.every(s => Number.isInteger(s.op) && s.op > 0));
  // Outfits with no Originite Prime price (rewards, certificates, free) are not offered.
  const unpriced = skins.filter(s => !/Originite Prime/.test(s.howToObtain ?? ''));
  assert.ok(unpriced.length > 0);
  for (const skin of unpriced) assert.ok(!catalogue.some(s => s.id === `${skin.model} / ${skin.name}`), skin.name);
  assert.equal(new Set(catalogue.map(s => s.id)).size, catalogue.length);
  const first = catalogue.find(s => s.op === 24)!;
  const second = catalogue.find(s => s.op === 15)!;
  const result = skinReservation([first.id, first.id, second.id, 'Missing / Outfit'], catalogue, 10);
  assert.equal(result.cost, 39);
  assert.equal(result.reserved, 49);
  assert.deepEqual(result.missing, ['Missing / Outfit']);
  assert.equal(skinReservation([], catalogue, 10).reserved, 10);
});


test('planner artwork preserves raw filenames with brackets, accents and URL punctuation', async () => {
  const { pullArtworkUrl } = await import('../../lib/pulls/artwork');
  assert.equal(pullArtworkUrl('/banners/[Limited-Time] Test.webp'), '/banners/%5BLimited-Time%5D%20Test.webp');
  const raw = '/skins/Liberté #1?.webp';
  const encoded = pullArtworkUrl(raw)!;
  assert.equal(decodeURIComponent(encoded), raw);
  assert.equal(new URL(encoded, 'https://arkpedia.test').hash, '');
  assert.equal(new URL(encoded, 'https://arkpedia.test').search, '');
  assert.equal(pullArtworkUrl(null), null);
});

test('forecast range deducts earlier paid budgets without charging the current banner twice', async () => {
  const { priorForecastSpending } = await import('../../lib/pulls/plan');
  const first = banner('Earlier', '2026-09-02', '2026-09-20', 10);
  const current = banner('Current', '2026-09-10', '2026-09-25');
  const rows = planBudgets([{banner:first.name, spendOn:first.end, pulls:116}, {banner:current.name, spendOn:current.end, pulls:80}], [first,current], now, () => 229);
  const spent = priorForecastSpending(rows, current.name, current.end);
  assert.equal(spent, 106); // 116 total minus 10 banner-only free pulls
  assert.deepEqual([203-spent, 229-spent], [97,123]);
  assert.equal(229-spent, rows[1].available);
  assert.equal(priorForecastSpending(rows, first.name, first.end), 0);
  assert.equal(priorForecastSpending(rows, '', '2026-09-15'), 0);
  assert.equal(priorForecastSpending(rows, '', '2026-09-20'), 106);
  assert.equal(priorForecastSpending(rows, '', '2026-09-25'), 186);
});

test('forecast deduction preserves shortfalls and does not re-spend expired goals', async () => {
  const { priorForecastSpending } = await import('../../lib/pulls/plan');
  const rows = planBudgets([{banner:a.name, spendOn:'2026-08-30', pulls:999}, {banner:'Missing', spendOn:a.end, pulls:300}, {banner:b.name, spendOn:b.end, pulls:20}], [a,b], now, () => 229);
  assert.equal(229-priorForecastSpending(rows, b.name, b.end), -71);
});

test('the Pull Planner words the Wishing Wall as the file it shares with the importer does', async () => {
  // lib/pulls/wishingWall.ts is the importer's own copy (test-importer-copies), so its English
  // labels stay there; the page says them through components/pulls/strings.ts `wish.*`.
  const { WISHING_WALL_LABELS } = await import('../../lib/pulls/wishingWall');
  const { PULLS_TEXT } = await import('../../components/pulls/strings');
  for (const [mode, label] of Object.entries(WISHING_WALL_LABELS)) assert.equal(PULLS_TEXT.messages[`wish.${mode}` as keyof typeof PULLS_TEXT.messages], label);
});

test('Wishing Wall scenarios use the supplied draw model, including the next-day bonus', async () => {
  const { wishingWallOrundum } = await import('../../lib/pulls/wishingWall');
  assert.equal(wishingWallOrundum(14, 'minimum'), 2800);
  assert.equal(wishingWallOrundum(14, 'average'), 8170);
  assert.equal(wishingWallOrundum(14, 'lucky'), 11200);
  assert.equal(wishingWallOrundum(0, 'average'), 0);
  assert.equal(wishingWallOrundum(1, 'average'), 578);
  // Independently enumerate all five strips for two days. The final strip is
  // ignored unless the first day's maximum unlocks the bonus draw.
  const values = [200,300,400,500,600,800]; let sum = 0;
  for (const a of values) for (const b of values) for (const c of values) for (const d of values) for (const e of values) {
    const first = Math.max(a,b);
    sum += first + (first < 400 ? Math.max(c,d,e) : Math.max(c,d));
  }
  assert.equal(wishingWallOrundum(2, 'average'), Math.round(sum / 6**5));
});

test('Wishing Wall scenarios preserve reward timing and other event rewards, resetting bonus odds per event', async () => {
  const { bannerHaul } = await import('../../lib/pulls/pulls');
  const wall = {...a, wishDays:14, wishOrundum:2800};
  const end = new Date(`${wall.end}T23:59:59Z`);
  const options = {cleared: new Set<string>()};
  const minimum = bannerHaul([wall], end, options);
  for (const [mode, expected] of [['minimum',2800],['average',8170],['lucky',11200]] as const) {
    const actual = bannerHaul([wall], end, {...options, wishingWallMode:mode});
    assert.equal(actual.wishOrundum, expected);
    assert.equal(actual.op, minimum.op); assert.equal(actual.permits, minimum.permits);
    assert.equal(bannerHaul([wall], new Date(wall.start), {...options, wishingWallMode:mode}).wishOrundum, 0);
    assert.equal(bannerHaul([{...wall, wishOrundum:0}], end, {...options, wishingWallMode:mode}).wishOrundum, 0);
  }
  assert.equal(bannerHaul([{...wall,wishDays:1,wishOrundum:200}, {...wall,name:'Other wall',wishDays:1,wishOrundum:200}], end, {...options,wishingWallMode:'average'}).wishOrundum, 1156);
});

test('Wishing Wall choice round trips and legacy saves retain the minimum default', () => {
  assert.equal(parsePullPlan(JSON.stringify(saved)).wishingWallMode, undefined);
  for (const wishingWallMode of ['minimum','average','lucky'] as const) assert.equal(parsePullPlan(JSON.stringify({...saved,wishingWallMode})).wishingWallMode, wishingWallMode);
  for (const wishingWallMode of ['maximum',null,800,[],{}]) assert.throws(() => parsePullPlan(JSON.stringify({...saved,wishingWallMode})), /Wishing Wall/);
});

test('only explicitly listed shop outfits are offered, never inferred Fashion Review or rerun stock', async () => {
  const { pullSkinCollections } = await import('../../lib/pulls/skinCollections');
  const { pullSkinCatalogue } = await import('../../lib/pulls/skins');
  const skin = (name: string) => ({ name, model: name, release:'Event', fashionReviewDate:'2020/01/01', howToObtain:'Outfit Store ( 18 Originite Prime )', image:null, series:'', seriesImage:null, code:null, illustrator:null, description:null });
  const skins = [skin('New'), skin('Return'), skin('Unlisted')];
  const event = (name: string, dateRange: string | null) => ({name,year:2026,poster:null,cn:{dateRange:'2026/01/10–2026/01/20',note:null},global:{dateRange,note:null},tw:{dateRange:null,note:null},hasFashionReview:true});
  const cnOnly = event('CN only', null);
  const unknown = { ...event('Unknown', null), cn: { dateRange: null, note: null } };
  const events = [event('Event','2026/09/10–2026/09/20'), event('Event Rerun','2026/10/10–2026/10/20'), cnOnly, unknown];
  const source = {event:'Event',source:'fixture',sourceRegion:'cn',eventStart:'2026-01-10',rotations:[
    {label:'Shop',start:'2026-01-08',end:'2026-01-25',dateBasis:'shop',new:['New / New'],returning:['Return / Return']},
  ]};
  const catalogue = pullSkinCatalogue(skins);
  const [collection] = openSkinCollections(pullSkinCollections(events, skins, catalogue, new Set(), [source], []), '2026-09-21');
  assert.deepEqual(collection.skinIds, ['New / New', 'Return / Return']);
  assert.deepEqual(collection.featuredIds, ['New / New']);
  assert.equal(collection.start, '2026-09-08'); // Opens before the event.
  assert.equal(collection.end, '2026-09-25'); // Remains after the event ends.
  assert.equal(collection.estimated, true); // CN list is not confirmed Global stock.
  assert.equal(openSkinCollections(pullSkinCollections(events,skins,catalogue,new Set(),[source], []),'2026-09-25').length,1);
  assert.deepEqual(openSkinCollections(pullSkinCollections(events,skins,catalogue,new Set(),[source], []),'2026-09-26'), []);
  assert.deepEqual(openSkinCollections(pullSkinCollections(events,skins,catalogue,new Set(),[], []),'2026-09-01'), []);
  assert.deepEqual(openSkinCollections(pullSkinCollections(events,skins,catalogue,new Set(),[{...source,event:'Unknown'}], []),'2026-09-01'), []);
  const { eventCalendarWindow } = await import('../../lib/schedule/eventCalendarWindow');
  const { PREDICTED_GAP_DAYS } = await import('../../lib/schedule/predictedGap');
  const calendar = eventCalendarWindow(cnOnly.global, cnOnly.cn, PREDICTED_GAP_DAYS)!;
  const [estimated] = pullSkinCollections(events, skins, catalogue, new Set(), [{ ...source, event: cnOnly.name }], []);
  const calendarOpening = +calendar.start;
  const iso = (offset: number) => new Date(calendarOpening + offset * 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual([estimated.start, estimated.end, estimated.estimated], [iso(-2), iso(15), true]);
  assert.throws(() => openSkinCollections(pullSkinCollections(events,skins,[],new Set(),[source], []), '2026-09-01'), /missing OP metadata/);
  const confirmed = {...source,sourceRegion:'global'};
  assert.equal(openSkinCollections(pullSkinCollections(events,skins,catalogue,new Set(),[confirmed], []),'2026-09-01')[0].estimated,false);
  assert.equal(openSkinCollections(pullSkinCollections(events,skins,catalogue,new Set(['Event']),[confirmed], []),'2026-09-01')[0].estimated,true);
});

test("a projected CN shop leaves out a new outfit Global already sold some other way", async () => {
  const { pullSkinCollections } = await import('../../lib/pulls/skinCollections');
  const { pullSkinCatalogue } = await import('../../lib/pulls/skins');
  const skin = (name: string, globalReleaseAt?: number) => ({ name, model: name, release:'Event', howToObtain:'Outfit Store ( 18 Originite Prime )', image:null, series:'', seriesImage:null, code:null, illustrator:null, description:null, ...(globalReleaseAt ? { globalReleaseAt } : {}) });
  // "Early" went on sale in a confirmed Global shop, "Released" came out on Global on
  // 2026-09-16, both before the projected shop opens on 2026-10-08; "Fresh" is new.
  const skins = [skin('Early'), skin('Released', Date.parse('2026-09-16T11:00:00Z') / 1000), skin('Fresh'), skin('Back')];
  const event = (name: string, dateRange: string) => ({name,year:2026,poster:null,cn:{dateRange:'2026/05/01–2026/05/15',note:null},global:{dateRange,note:null},tw:{dateRange:null,note:null}});
  const events = [event('Celebration', '2026/10/14–2026/10/28')];
  const source = {event:'Celebration',source:'fixture',sourceRegion:'cn',eventStart:'2026-05-01',rotations:[
    {label:'Early shop',start:'2026-04-25',end:'2026-05-23',dateBasis:'shop',new:['Early / Early','Released / Released','Fresh / Fresh'],returning:['Back / Back']},
  ]};
  const confirmed = [{ event:'Duel', kind:'shop', label:'New outfits', startAt:'2026-09-23T11:00:00Z', endAt:'2026-10-21T11:00:00Z', skinIds:['Early / Early'], newRelease:true }];
  const collections = pullSkinCollections(events, skins, pullSkinCatalogue(skins), new Set(), [source], confirmed);
  const projectedShop = collections.find((collection) => collection.name.startsWith('Celebration'))!;
  assert.equal(projectedShop.start, '2026-10-08');
  assert.deepEqual(projectedShop.skinIds, ['Fresh / Fresh', 'Back / Back']);
  assert.deepEqual(projectedShop.featuredIds, ['Fresh / Fresh']);
  // The confirmed Global shop keeps its own.
  assert.deepEqual(collections.find((collection) => collection.name.startsWith('Duel'))!.skinIds, ['Early / Early']);
});

/* A CN shop in the shape of People, A People's: new outfits for a month, returning
   outfits in two batches with a gap between them. Invented names, so the rules hold
   whatever the live manifest lists and whatever its outfits are called by then. */
function rotationFixture() {
  const skin = (id: string): Skin => { const [model, name] = id.split(' / '); return { name, model, release:'Event', howToObtain:'Outfit Store ( 18 Originite Prime )', image:null, series:'', seriesImage:null, code:null, illustrator:null, description:null }; };
  const ids = { new: ['A / New'], early: ['B / Early', 'C / Early'], later: ['D / Later', 'E / Later', 'A / New'] };
  const skins = [...new Set([...ids.new, ...ids.early, ...ids.later])].map(skin);
  const events = [{name:'[Side Story] Fixture',year:2026,poster:null,cn:{dateRange:'2026/04/07–2026/04/21',note:null},global:{dateRange:'2026/09/16–2026/09/30',note:null},tw:{dateRange:null,note:null}}];
  const source = {event:'[Side Story] Fixture',source:'https://ak.hypergryph.com/news/1',sourceRegion:'cn',eventStart:'2026-04-07',rotations:[
    {label:'New outfits',start:'2026-04-07',end:'2026-05-06',dateBasis:'shop',new:ids.new,returning:[]},
    {label:'Early returns',start:'2026-04-07',end:'2026-04-21',dateBasis:'shop',new:[],returning:ids.early},
    {label:'Later returns',start:'2026-04-24',end:'2026-05-22',dateBasis:'shop',new:[],returning:ids.later},
  ]};
  return { skins, events, source, ids };
}

test('a recorded rotation keeps each batch its own roster, deadline and saved identifier', async () => {
  const { pullSkinCatalogue } = await import('../../lib/pulls/skins');
  const { pullSkinCollections } = await import('../../lib/pulls/skinCollections');
  const { skins, events, source, ids } = rotationFixture();
  const catalogue = pullSkinCatalogue(skins);
  const collections = openSkinCollections(pullSkinCollections(events, skins, catalogue, new Set(), [source], []), '2026-09-09');
  // Each CN date moves by the Global opening's offset (2026-04-07 -> 2026-09-16).
  assert.deepEqual(collections.map(c => [c.start, c.end, c.skinIds]), [
    ['2026-09-16', '2026-10-15', ids.new], ['2026-09-16', '2026-09-30', ids.early], ['2026-10-03', '2026-10-31', ids.later],
  ]);
  assert.ok(collections.every(c => c.estimated && c.source === source.source && c.sourceRegion === 'cn'));
  assert.deepEqual(collections.map(c => c.featuredIds), [ids.new, [], []]);
  assert.deepEqual(collections.map(c => c.name), ['[Side Story] Fixture · New outfits', '[Side Story] Fixture · Returning outfits — batch 1', '[Side Story] Fixture · Returning outfits — batch 2']);
  // Saved plans store these ids, so they follow the label and the Global opening, never the display name.
  assert.deepEqual(collections.map(c => c.id), ['New outfits', 'Early returns', 'Later returns'].map(label => `[Side Story] Fixture / 2026-09-16 / ${label}`));
  const afterFirstShop = openSkinCollections(pullSkinCollections(events, skins, catalogue, new Set(), [source], []), '2026-10-01');
  assert.deepEqual(afterFirstShop.map(c => c.id.split(' / ').at(-1)), ['New outfits', 'Later returns']);
  assert.deepEqual(openSkinCollections(pullSkinCollections(events, skins, catalogue, new Set(), [source], []), '2026-11-01'), []);
});

test('every recorded rotation resolves to scheduled outfits the planner can price', async () => {
  const { getAllSkins } = await import('../../lib/skins/skins');
  const { getAllEvents } = await import('../../lib/schedule/schedule');
  const { pullSkinCatalogue } = await import('../../lib/pulls/skins');
  const { pullSkinCollections } = await import('../../lib/pulls/skinCollections');
  const { default: manifest } = await import('../../data/skin-shop-rotations.json');
  const skins=getAllSkins(), events=getAllEvents(), catalogue=pullSkinCatalogue(skins);
  for (const source of manifest.entries) {
    assert.ok(events.some(event=>event.name===source.event), `Schedule match: ${source.event}`);
    assert.match(source.source, /^https:\/\/(arknights\.wiki\.gg\/wiki\/|ak\.hypergryph\.com\/news\/|www\.arknights\.global\/news\/)/);
    for (const rotation of source.rotations) {
      assert.ok(rotation.start <= rotation.end);
      const ids=[...rotation.new,...rotation.returning];
      assert.equal(new Set(ids).size,ids.length);
      for (const id of ids) assert.ok(catalogue.some(s=>s.id===id),id);
    }
  }
  // With nothing expired yet, every rotation of a Global-scheduled event is a shop of
  // its own: its roster, and its new outfits featured -- less an outfit Global already sold
  // before the shop opens (its globalReleaseAt), which is not new there. A rotation left with
  // nothing is no shop: Global sold Lemuen's and Necrass's Critical Phase Transition outfits
  // on 2026-09-23, ahead of the event, which turned this test red on the day's data.
  const shopsOf=(list: Skin[])=>openSkinCollections(pullSkinCollections(events,list,catalogue,new Set(),manifest.entries,[]),'2000-01-01');
  const expectShops=(list: Skin[])=>{
    const collections=shopsOf(list);
    const onGlobal=new Map(list.filter(s=>s.globalReleaseAt).map(s=>[`${s.model} / ${s.name}`, new Date(s.globalReleaseAt!*1000).toISOString().slice(0,10)]));
    const shift=(date: string, days: number)=>new Date(Date.parse(`${date}T00:00:00Z`)+days*86_400_000).toISOString().slice(0,10);
    for (const source of manifest.entries) {
      const event=events.find(event=>event.name===source.event)!;
      for (const window of (event.global.dateRange || '').split(';')) {
        const opening=window.split(/[–—]/)[0].trim().replaceAll('/', '-');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(opening)) continue;
        const offset=Math.round((Date.parse(`${opening}T00:00:00Z`)-Date.parse(`${source.eventStart}T00:00:00Z`))/86_400_000);
        for (const rotation of source.rotations) {
          const start=shift(rotation.start, offset);
          const fresh=rotation.new.filter(id=>!(onGlobal.has(id) && onGlobal.get(id)!<start));
          const ids=[...new Set([...fresh,...rotation.returning])];
          const collection=collections.find(c=>c.id===`${event.name} / ${opening} / ${rotation.label}`);
          if (!ids.length) { assert.equal(collection, undefined, `${source.event} / ${rotation.label}: nothing left to sell`); continue; }
          assert.ok(collection, `${source.event} / ${rotation.label}`);
          assert.deepEqual(collection.skinIds,ids);
          assert.deepEqual(collection.featuredIds,fresh);
          assert.equal(collection.estimated, source.sourceRegion!=='global' || rotation.dateBasis!=='shop');
        }
      }
    }
    return collections;
  };
  expectShops(skins);
  // The day's case, whatever the bundled records say: an outfit sold early drops out of the
  // shop's new outfits, and a rotation whose every new outfit was sold early is not listed.
  const early=Date.parse('2026-09-23T15:00:00Z')/1000;
  const soldEarly=new Set(['Lemuen / Requiem Vesperis', 'Necrass / As Clear As Crystal', 'Saria / Unstained Unshaken']);
  const after=expectShops(skins.map(s=>soldEarly.has(`${s.model} / ${s.name}`) ? { ...s, globalReleaseAt: early } : s));
  if (events.some(e=>e.name==='[Celebration] Critical Phase Transition' && /^\d{4}\/\d{2}\/\d{2}/.test(e.global.dateRange || ''))) {
    assert.ok(!after.some(c=>c.id.startsWith('[Celebration] Critical Phase Transition / ') && c.id.endsWith(' / Early shop')));
  }
});

test('planner shares verified Global shops with the skins page and never revives CN projections', async () => {
  const { getAllSkins } = await import('../../lib/skins/skins');
  const { getAllEvents } = await import('../../lib/schedule/schedule');
  const { pullSkinCatalogue } = await import('../../lib/pulls/skins');
  const { pullSkinCollections } = await import('../../lib/pulls/skinCollections');
  const { default: confirmed } = await import('../../data/skin-availability-windows.json');
  const skins = getAllSkins(), catalogue = pullSkinCatalogue(skins), events = getAllEvents();
  const today = '2026-09-22';
  const collections = openSkinCollections(pullSkinCollections(events, skins, catalogue), today);
  const lastDay = (endAt: string) => new Date(Date.parse(endAt) - 1).toISOString().slice(0, 10);
  const shops = confirmed.entries.filter(window => window.kind === 'shop' && window.skinIds.length);
  for (const window of shops.filter(window => lastDay(window.endAt) >= today)) {
    const collection = collections.find(collection => collection.name === `${window.event} · ${window.label}`)!;
    assert.ok(collection, window.event);
    assert.equal(collection.start, window.startAt.slice(0, 10));
    assert.equal(collection.end, lastDay(window.endAt));
    assert.equal(collection.estimated, false);
    assert.equal(collection.sourceRegion, 'global');
    assert.equal(collection.source, window.source);
    assert.deepEqual(collection.skinIds, window.skinIds);
    assert.deepEqual(collection.featuredIds, window.newRelease ? window.skinIds : []);
  }
  // Rewards and random draws are not OP shops: the verified collections are the shop windows, exactly.
  assert.equal(collections.filter(collection => collection.sourceRegion === 'global' && Boolean(collection.startAt)).length, shops.filter(window => lastDay(window.endAt) >= today).length);
  // A verified Global event keeps none of its CN projections, open or expired.
  const normalize = (name: string) => name.replace(/\[[^\]]*\]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  for (const event of new Set(confirmed.entries.filter(window => window.inventoryComplete).map(window => normalize(window.event)))) {
    assert.ok(collections.every(collection => collection.sourceRegion === 'global' || normalize(collection.name.split(' · ')[0]) !== event), event);
    const closed = confirmed.entries.filter(window => normalize(window.event) === event).map(window => window.endAt).sort().at(-1)!;
    const after = new Date(Date.parse(closed) + 86_400_000).toISOString().slice(0, 10);
    assert.ok(!openSkinCollections(pullSkinCollections(events, skins, catalogue), after).some(collection => normalize(collection.name.split(' · ')[0]) === event), `expired confirmation revived ${event}`);
  }
  // A verified window replaces only its own event's projections.
  const { skins: fixtureSkins, events: fixtureEvents, source } = rotationFixture();
  const other = { ...source, event: '[Side Story] Unconfirmed', rotations: source.rotations.slice(0, 1) };
  const both = [...fixtureEvents, { ...fixtureEvents[0], name: other.event }];
  const verified = { event: 'Fixture', kind: 'shop', label: 'New outfits', startAt: '2026-09-16T15:00:00Z', endAt: '2026-10-07T11:00:00Z', source: 'https://www.arknights.global/news/1', skinIds: ['A / New'], newRelease: true, inventoryComplete: true };
  const mixed = openSkinCollections(pullSkinCollections(both, fixtureSkins, pullSkinCatalogue(fixtureSkins), new Set(), [source, other], [verified]), '2026-09-01');
  assert.deepEqual(mixed.map(collection => `${collection.name} (${collection.sourceRegion})`).sort(), ['Fixture · New outfits (global)', '[Side Story] Unconfirmed · New outfits (cn)'].sort());
  const midnight = { ...verified, endAt: '2026-09-23T00:00:00Z' };
  assert.equal(openSkinCollections(pullSkinCollections([], fixtureSkins, pullSkinCatalogue(fixtureSkins), new Set(), [], [midnight]), '2026-09-22')[0].end, '2026-09-22');
  assert.deepEqual(openSkinCollections(pullSkinCollections([], fixtureSkins, pullSkinCatalogue(fixtureSkins), new Set(), [], [midnight]), '2026-09-23'), []);
});

test('skin OP deadlines accumulate earlier purchases and reserve unknown-date skins once', async () => {
  const { skinPurchasePlan } = await import('../../lib/pulls/skins');
  const skin = (id: string, op: number) => ({id,op,name:id,operator:id,image:null});
  const collection = (id: string, end: string, skinIds: string[]) => ({id,name:id,start:'2026-09-01',end,skinIds,featuredIds:skinIds,estimated:false});
  const a = skin('A', 18), b = skin('B', 24), unknown = skin('Unknown', 15);
  const plan = skinPurchasePlan([a,b,unknown], [collection('Late','2026-10-01',['A','B']), collection('Early','2026-09-15',['A'])], 5);
  assert.deepEqual(plan.windows.map(row => [row.collection.id,row.cost,row.reserved]), [['Early',18,38],['Late',24,62]]);
  assert.deepEqual(plan.unscheduled, [unknown]);
});

test('skin cards sort by debut newest first, without promoting Fashion Review returns', async () => {
  const { skinReleaseDates } = await import('../../lib/pulls/skinCollections');
  const { pullSkinCatalogue } = await import('../../lib/pulls/skins');
  const skin = (name: string, release: string) => ({name,release,model:name,howToObtain:'Outfit Store ( 18 Originite Prime )',image:null,series:'',seriesImage:null,code:null,illustrator:null,description:null,fashionReviewDate:'2030/01/01'});
  const skins = [skin('Old','Event'),skin('New','Event Rerun'),skin('Unknown','Unknown'),skin('CN','CN Event')];
  const event = (name: string, dateRange: string | null, cnDate: string | null = null) => ({name,year:2026,poster:null,cn:{dateRange:cnDate,note:null},global:{dateRange,note:null},tw:{dateRange:null,note:null}});
  const events = [event('Event','2024/01/01–2024/01/14'),event('Event Rerun','2025/01/01–2025/01/14'),event('CN Event',null,'2026/01/01–2026/01/14')];
  const catalogue=pullSkinCatalogue(skins,skinReleaseDates(events,skins));
  assert.deepEqual(catalogue.map(skin=>[skin.name,skin.releaseDate]),[['CN','2026-01-01'],['New','2025-01-01'],['Old','2024-01-01'],['Unknown','']]);
});

test('estimated banners follow the event opening while preserving their own offsets and durations', async () => {
  const { resolveBannerEventWindow } = await import('../../lib/gacha/bannerSchedule');
  const event={name:'Event',cn:{dateRange:'2026/05/01–2026/05/08'},global:{dateRange:'2026/10/14–2026/10/21'}};
  const banner={global_date:'2026/10/04–2026/10/18',cn_date:'2026/05/01–2026/05/15',global_date_estimated:true,schedule_anchor:'Event'};
  assert.equal(resolveBannerEventWindow(banner,[event]).global_date,'2026/10/14–2026/10/28');
  assert.equal(resolveBannerEventWindow({...banner,cn_date:'2026/05/15–2026/05/29'},[event]).global_date,'2026/10/28–2026/11/11');
  assert.equal(resolveBannerEventWindow(banner,[{...event,global:{dateRange:'2026/10/20–2026/10/27'}}]).global_date,'2026/10/20–2026/11/03');
  assert.equal(resolveBannerEventWindow({...banner,global_date_estimated:false},[event]).global_date,banner.global_date);
  assert.equal(resolveBannerEventWindow({...banner,schedule_anchor:undefined},[event]).global_date,banner.global_date);
  assert.equal(resolveBannerEventWindow(banner,[]).global_date,null);
  assert.equal(resolveBannerEventWindow(banner,[{...event,global:{dateRange:null}}]).global_date,null);
  assert.equal(resolveBannerEventWindow({...banner,cn_date:'2026/02/30–2026/03/14'},[event]).global_date,null);
});

test('planner banner windows are the shared banner records, and unconfirmed ones are marked estimated', async () => {
  const { getPullSchedule } = await import('../../lib/pulls/schedule');
  const { resolvePullBannerWindows } = await import('../../lib/pulls/bannerWindows');
  const { getAllHeadhuntingBanners } = await import('../../lib/gacha/headhuntingBannerData');
  const { getGlobalEvidence } = await import('../../lib/schedule/globalEvidenceServer');
  const { resolveBannerEvidence } = await import('../../lib/schedule/canonical');
  const banners = getAllHeadhuntingBanners().map(b => resolveBannerEvidence(b, getGlobalEvidence()));
  const planned = getPullSchedule();
  const resolved=new Map(resolvePullBannerWindows(banners).map(banner=>[banner.name,banner.global_date]));
  let confirmed=0;
  for (const plan of planned) {
    const shared=banners.find(b=>b.name===plan.name);
    if (!shared) continue;
    // A confirmed window may still be flagged while its event is only predicted; an
    // unconfirmed one is always flagged.
    if (!shared.global_window?.timingSource) assert.equal(plan.datesEstimated, true, plan.name);
    // A confirmed window is used as it is; an estimate follows the shared calendar.
    const expected=shared.global_window?.timingSource ? (confirmed++, shared.global_date) : resolved.get(shared.name);
    if (expected) assert.equal(`${plan.start}–${plan.end}`.replace(/-/g,'/'), expected, plan.name);
  }
  assert.ok(confirmed > 0, 'the schedule holds banners with a confirmed Global window');
});

test('saved custom spending dates follow banner deadlines without changing goals', () => {
  const goals = [{ banner: 'First', spendOn: '2026-09-03', pulls: 80, targets: [{name: 'A', copies: 2}] }, { banner: 'Missing', spendOn: '2026-10-01', pulls: 50 }];
  const normalized = goalsAtBannerEnd(goals, [a]);
  assert.equal(normalized[0].spendOn, a.end);
  assert.equal(goals[0].spendOn, '2026-09-03');
  assert.deepEqual(normalized[0].targets, goals[0].targets);
  assert.equal(normalized[0].pulls, 80);
  assert.deepEqual(normalized[1], goals[1]);
  const moved = {...a, end: '2026-09-20'};
  assert.equal(goalsAtBannerEnd(normalized, [moved])[0].spendOn, moved.end);
  const row = planBudgets(normalized.slice(0,1), [a], now, date => date.getUTCDate())[0];
  assert.equal(row.available, 15);
  const localized = {...a, name: 'Official Global title', aliases: [a.name]};
  const migrated = goalsAtBannerEnd(goals, [localized]);
  assert.equal(migrated[0].banner, localized.name);
  assert.deepEqual(migrated[0].targets, goals[0].targets);
  assert.equal(planBudgets(goals.slice(0,1), [localized], now, date => date.getUTCDate())[0].banner?.name, localized.name);
});

test('event rewards include bannerless reruns and custom exchanges by the event end', async () => {
  const {resolvePullEventSchedule} = await import('../../lib/pulls/schedule');
  const {bannerHaul} = await import('../../lib/pulls/pulls');
  const {default: rewardSources} = await import('../../data/pull-event-rewards.json');
  // Rows chosen by what they are, given windows of their own: the live calendar and
  // the names in it change with every refresh.
  const rerunReward = rewardSources.find(r => /rerun/i.test(r.event) && r.op > 0 && !ALL_BANNERS.some(b => b.event === r.event));
  const exchange = rewardSources.find(r => r.shopPermits > 0 && r !== rerunReward && !/rerun/i.test(r.event));
  assert.ok(rerunReward, 'a rerun with no banner of its own pays Originite');
  assert.ok(exchange, 'an event sells permits');
  const calendar = [
    {name: rerunReward.event, global: {dateRange: '2030/01/01–2030/01/10'}},
    {name: exchange.event, global: {dateRange: '2030/01/05–2030/01/19'}},
  ] as unknown as Parameters<typeof resolvePullEventSchedule>[0];
  const events = resolvePullEventSchedule(calendar, bundledBacklogSources(firstClears, freeRewardCatalogue as unknown as FreeRewardCatalogue));
  const rerun = events.find(e => e.name === rerunReward.event)!;
  const custom = events.find(e => e.name === exchange.event)!;
  assert.ok(rerun);
  assert.ok(custom);
  const byDate = [rerun.end, custom.end].sort().at(-1)!;
  const by = new Date(`${byDate}T23:59:59Z`);
  const haul = bannerHaul(events, by, {cleared:new Set()});
  const ended = events.filter(e => new Date(`${e.end}T23:59:59Z`) <= by);
  const countable = ended.filter(e => !e.inBacklog);
  assert.equal(haul.op, countable.reduce((sum, event) => sum + event.op, 0));
  assert.equal(haul.permits, ended.reduce((sum, event) => sum + (event.shopPermits ?? 0), 0));
  assert.equal(haul.wishOrundum, ended.reduce((sum, event) => sum + event.wishOrundum, 0));
  assert.deepEqual(haul.counted.map(event => event.name), countable.map(event => event.name));
  assert.ok(haul.shops.some(event => event.name === custom.name));
  assert.equal(custom.shopPermits, exchange.shopPermits);
  const cleared = bannerHaul(events, by, {cleared:new Set([rerun.name])});
  assert.equal(cleared.op, haul.op - (rerun.inBacklog ? 0 : rerun.op));
  assert.equal(cleared.permits, haul.permits);
  const rerunEnd = new Date(rerun.endAt!);
  assert.equal(bannerHaul([rerun], new Date(rerunEnd.getTime() - 2), {cleared:new Set()}).op, 0);
  assert.equal(bannerHaul([rerun], new Date(rerunEnd.getTime() - 1), {cleared:new Set()}).op, rerun.inBacklog ? 0 : rerun.op);
  assert.equal(bannerHaul([rerun], rerunEnd, {cleared:new Set()}).op, rerun.inBacklog ? 0 : rerun.op);
});

test('event date corrections are independent of banners and invalid windows are omitted', async () => {
  const {resolvePullEventSchedule} = await import('../../lib/pulls/schedule');
  const {default: rewardSources} = await import('../../data/pull-event-rewards.json');
  const reward = rewardSources.find(r => r.op > 0)!;
  assert.ok(reward, 'an event pays Originite');
  const move = (dateRange: string) => resolvePullEventSchedule([{name: reward.event, global: {dateRange}}] as unknown as Parameters<typeof resolvePullEventSchedule>[0], bundledBacklogSources(firstClears, freeRewardCatalogue as unknown as FreeRewardCatalogue));
  assert.equal(move('2026/12/16–2026/12/23')[0].end, '2026-12-23');
  assert.equal(move('2026/12/01–2026/12/08')[0].end, '2026-12-08');
  assert.equal(move('2026/12/08–2026/12/01').length, 0);
  assert.equal(move('2026/02/30–2026/03/08').length, 0);
});

test('archived OP never suppresses scheduled shops or invents expired shop stock', async () => {
  const {bannerHaul, remainingBacklog, eventWasCleared} = await import('../../lib/pulls/pulls');
  const event = {...a, event:'Event', name:'Event rerun', rerun:true, inBacklog:true, op:28, shopPermits:3, legacyNames:['Old banner']};
  const haul = bannerHaul([event], new Date('2026-12-31'), {cleared:new Set()});
  assert.equal(haul.op, 0); assert.equal(haul.permits, 3); assert.equal(haul.skipped.length, 1);
  assert.equal(remainingBacklog({ ...bundledBacklogSources(firstClears, freeRewardCatalogue as unknown as FreeRewardCatalogue), freeRewards: [] }, new Set(), new Set(), false).permits, 0);
  assert.equal(eventWasCleared(event, new Set(['Old banner'])), true);
  assert.equal(bannerHaul([{...event,inBacklog:false}], new Date('2026-12-31'), {cleared:new Set(['Old banner'])}).op, 0);
});

test('workspace settings preserve old saves and round trip new income choices and first clears', () => {
  const plan = { ...saved, yellowCerts:'516', certificateSpending:{'2026-10':258,'2026-11':0,'2026-12':68}, incomeSettings:{daily:false,weekly:true,annihilation:false,certificates:true}, doneKeys:[...saved.doneKeys,'resource:wk_melee_1','annihilation:camp_r_01'], skinIds:['existing skin id'], reservedOP:'18' };
  assert.deepEqual(parsePullPlan(JSON.stringify(plan)), plan);
  for (const certificateSpending of [{ '2026-13': 1 }, { '2026-10': 259 }, { '2026-10': -1 }, { '2026-10': 1.5 }, { '2026-10': '258' }]) assert.throws(() => parsePullPlan(JSON.stringify({...saved, certificateSpending})));
  assert.equal(parsePullPlan(JSON.stringify(saved)).incomeSettings, undefined);
  assert.equal(parsePullPlan(JSON.stringify(saved)).yellowCerts, undefined);
  assert.throws(() => parsePullPlan(JSON.stringify({...saved,yellowCerts:'-258'})));
  assert.throws(() => parsePullPlan(JSON.stringify({...saved,incomeSettings:{daily:'yes'}})));
});

test('income switches preserve reset counts for monthly cards without paying disabled missions', async () => {
  const {selectedIncome} = await import('../../lib/pulls/incomeSettings');
  const input = {days:30,weeks:4,months:1,daily:3000,weekly:2000,annihilation:7200,orundum:12200};
  assert.deepEqual(selectedIncome(input,{daily:false,weekly:true,annihilation:false,certificates:false}),{...input,daily:0,annihilation:0,orundum:2000});
  assert.equal(input.orundum,12200);
});

test('certificate exchanges respect owned funds, full sets and Global monthly shop resets', async () => {
  const {certificatePulls} = await import('../../lib/pulls/incomeSettings');
  const from = new Date('2026-09-15T12:00:00Z');
  assert.equal(certificatePulls(from,new Date('2026-09-30T23:59:59Z'),516,true),38);
  assert.equal(certificatePulls(from,new Date('2026-10-01T10:59:59Z'),516,true),38);
  assert.equal(certificatePulls(from,new Date('2026-10-01T11:00:00Z'),516,true),76);
  assert.equal(certificatePulls(from,new Date('2026-12-01T07:00:00Z'),258,true),38);
  assert.equal(certificatePulls(from,new Date('2026-12-01'),257,true),0);
  assert.equal(certificatePulls(from,new Date('2026-12-01'),516,false),0);
  assert.equal(certificatePulls(from,new Date('2026-08-01'),516,true),0);
});

test('individual first clears reconcile with old aggregate rewards and never double deduct', async () => {
  const {remainingBacklog} = await import('../../lib/pulls/pulls');
  const {ONE_TIME} = await import('../../lib/pulls/sources');
  const sources = bundledBacklogSources(firstClears, freeRewardCatalogue as unknown as FreeRewardCatalogue);
  const base = remainingBacklog(sources,new Set(),new Set(),false);
  const resource = firstClears.resources[0], map = firstClears.annihilation[0];
  const partial = remainingBacklog(sources,new Set(),new Set([resource.id,map.id]),false);
  assert.equal(partial.originitePrime,base.originitePrime-resource.amount);
  assert.equal(partial.annihilationOrundum,base.annihilationOrundum-map.amount);
  const allIndividual = remainingBacklog(sources,new Set(),new Set([...firstClears.resources,...firstClears.annihilation].map(s=>s.id)),false);
  const allLegacy = remainingBacklog(sources,new Set(),new Set(['daily']),true);
  assert.deepEqual(allIndividual,allLegacy);
  assert.deepEqual(remainingBacklog(sources,new Set(),new Set(['daily',resource.id,map.id]),true),allLegacy);
  assert.equal(firstClears.resources.reduce((sum,s)=>sum+s.amount,0),ONE_TIME.originiteByStageType.daily);
});


test('green certificates count future Global monthly refreshes and preserve currency units', async () => {
  const {greenCertificateIncome} = await import('../../lib/pulls/incomeSettings');
  const from = new Date('2026-09-15T12:00:00Z');
  assert.deepEqual(greenCertificateIncome(from, new Date('2026-10-01T10:59:59Z'), true), {months:0,orundum:0,permits:0});
  assert.deepEqual(greenCertificateIncome(from, new Date('2026-10-01T11:00:00Z'), true), {months:1,orundum:600,permits:4});
  assert.deepEqual(greenCertificateIncome(from, new Date('2027-01-31T12:00:00Z'), true), {months:4,orundum:2400,permits:16});
  assert.deepEqual(greenCertificateIncome(from, from, true), {months:0,orundum:0,permits:0});
  assert.deepEqual(greenCertificateIncome(from, new Date('2027-01-31'), false), {months:0,orundum:0,permits:0});
  assert.deepEqual(greenCertificateIncome(from, new Date('2026-08-01'), true), {months:0,orundum:0,permits:0});
});

test('green certificate setting round trips without changing old plans', () => {
  const settings = {daily:true,weekly:true,annihilation:true,certificates:false,greenCertificates:true};
  assert.deepEqual(parsePullPlan(JSON.stringify({...saved,incomeSettings:settings})).incomeSettings, settings);
  assert.throws(() => parsePullPlan(JSON.stringify({...saved,incomeSettings:{...settings,greenCertificates:'yes'}})));
});

test('empty plans keep forecast savings, not only holdings today', () => {
  assert.equal(savingsAfterPlanAt(336, [], '2027-01-31'), 336);
});
test('forecast savings deduct paid pulls only through the selected date', () => {
  const limited = banner('Limited', '2026-09-02', '2026-09-15', 24);
  const rows = planBudgets([
    {banner: limited.name, spendOn: limited.end, pulls: 60},
    {banner: b.name, spendOn: b.end, pulls: 80},
  ], [limited,b], now, () => 200);
  assert.equal(savingsAfterPlanAt(200, rows, '2026-09-10'), 200);
  assert.equal(savingsAfterPlanAt(200, rows, limited.end), 164);
  assert.equal(savingsAfterPlanAt(336, rows, '2027-01-31'), 220);
  assert.equal(savingsAfterPlanAt(10, rows, '2027-01-31'), -106);
});


test('current catalogue discovers banners and replaces stale lineups and artwork', async () => {
  const { resolvePullSchedule } = await import('../../lib/pulls/schedule');
  const [fresh] = resolvePullSchedule([], [{name:'New pool',global_date:'2027/02/19–2027/03/05',six_stars:['Makoto Yuki'],cnPoolId:'LINKAGE_77_0_1'}]);
  assert.equal(fresh.poolId, 'LINKAGE_77_0_1');
  assert.deepEqual(fresh.sixStars, ['Makoto Yuki']);
  assert.equal(fresh.freePulls, 0); // no invented rewards without a source
  assert.equal(fresh.datesEstimated, true);
  const [updated] = resolvePullSchedule([{...a, name:'Old name',freePulls:24}], [{name:'New name',aliases:['Old name'],global_date:'2027/02/19–2027/03/05',global_window:{timingSource:'client'},six_stars:['New featured'],rate_up_six_stars:['Returning'],banner_image:'/new.webp'}]);
  assert.equal(updated.freePulls, 24);
  assert.equal(updated.image, '/new.webp');
  assert.deepEqual(updated.sixStars, ['New featured']);
  assert.deepEqual(updated.alsoRatedUp, ['Returning']);
  assert.equal(updated.datesEstimated, false);
});

test('banner forecasts reuse calendar event windows without extending banners to event endings', async () => {
  const { resolvePullBannerWindows } = await import('../../lib/pulls/bannerWindows');
  // A crossover whose Global dates are not announced: the calendar predicts the event.
  const banner: { name: string; linked_event: string; global_date: string | null; cn_date: string; global_date_estimated?: boolean; global_window?: { timingSource: string } } = { name:'Crossover banner', linked_event:'Crossover event', global_date:null, cn_date:'2026/05/01–2026/05/15' };
  type Events = NonNullable<Parameters<typeof resolvePullBannerWindows>[1]>;
  type Calendar = NonNullable<Parameters<typeof resolvePullBannerWindows>[2]>;
  const events = [{ name:'Crossover event', cn:{dateRange:'2026/05/01–2026/05/15'}, global:{dateRange:null} }] as unknown as Events;
  const calendar = [{ name:'Crossover event', dateRange:'2027/02/19–2027/03/05', isPredicted:true }] as unknown as Calendar;
  const [forecast] = resolvePullBannerWindows([banner], events, calendar);
  assert.equal(forecast.global_date, '2027/02/19–2027/03/05');
  assert.equal(forecast.global_date_estimated, true);
  const movedCalendar = calendar.map(e => ({...e, dateRange:'2027/03/01–2027/03/30'}));
  const [moved] = resolvePullBannerWindows([banner], events, movedCalendar);
  assert.equal(moved.global_date, '2027/03/01–2027/03/15');
  const confirmed = {...banner,global_date:'2027/04/01–2027/04/15',global_window:{timingSource:'client'}};
  assert.equal(resolvePullBannerWindows([confirmed],events,movedCalendar)[0].global_date, confirmed.global_date);
  assert.equal(resolvePullBannerWindows([banner],[],[])[0].global_date, null);
});

test('versioned catalogue artwork retains its query after filename escaping', async () => {
  const { pullArtworkUrl } = await import('../../lib/pulls/artwork');
  assert.equal(pullArtworkUrl('/banners/Pool [175].webp?v=abc123'), '/banners/Pool%20%5B175%5D.webp?v=abc123');
});

// The banner plan's footer reports through its last banner, whatever the Pull calculation's date.
test('the plan reaches its last spending date, never before today, and nowhere without goals', () => {
  const goals = [{ banner: 'A', spendOn: '2026-11-04', pulls: 60 }, { banner: 'B', spendOn: '2026-12-15', pulls: 80 }, { banner: 'C', spendOn: '2026-10-20', pulls: 10 }];
  assert.equal(planHorizon(goals, '2026-10-03'), '2026-12-15');
  assert.equal(planHorizon([{ banner: 'A', spendOn: '2026-09-01', pulls: 1 }], '2026-10-03'), '2026-10-03', 'a plan whose dates have passed is judged as of today');
  assert.equal(planHorizon([], '2026-10-03'), null);
  // Through its horizon, every goal's budget is paid.
  assert.equal(savingsAfterPlanAt(200, [{ goal: goals[0], paid: 60 }, { goal: goals[1], paid: 80 }, { goal: goals[2], paid: 10 }] as never, planHorizon(goals, '2026-10-03')!), 50);
});

// The Skin wishlist's Include is saved with the plan; a plan from before it has none, which the
// page reads as on (the wishlist was always held back).
test('the skin wishlist setting survives a save and is absent from older plans', () => {
  assert.equal(parsePullPlan(JSON.stringify(saved))!.includeSkins, undefined);
  assert.equal(parsePullPlan(JSON.stringify({ ...saved, includeSkins: false }))!.includeSkins, false);
  assert.equal(parsePullPlan(JSON.stringify({ ...saved, includeSkins: true }))!.includeSkins, true);
  assert.throws(() => parsePullPlan(JSON.stringify({ ...saved, includeSkins: 'no' })));
});

test('a rerun of an event the Reward Tracker holds as cleared is ticked for the planner, by the plain name both sides share', () => {
  const playable = [{ id: 'event:masses', name: "[Side Story] The Masses' Travels" }, { id: 'event:ato', name: '[Side Story] Ato' }, { id: 'event:azure', name: '[Side Story – Crossover] Thunder in the Azure Dream' }];
  const rerun = (name: string) => ({ name, event: name, rerun: true, op: 40 }) as PullEventReward;
  const events = [rerun("The Masses' Travels Rerun"), rerun('Ato Rerun'), rerun('[Rerun] Act or Die Rerun'), { ...rerun('Thunder in the Azure Dream'), rerun: false }];
  assert.equal(plainEventName("[Rerun] The Masses'  Travels Rerun"), plainEventName("[Side Story] The Masses' Travels"));
  assert.equal(rerunBacklogEvent(events[0], playable)?.id, 'event:masses');
  assert.equal(rerunBacklogEvent(events[2], playable), undefined, 'an event the catalogue does not list matches nothing');
  const ticked = rerunsClearedByTicks(events, playable, new Set(['event:masses', 'event:azure']));
  assert.deepEqual([...ticked], ["The Masses' Travels Rerun"], 'Ato is not ticked, Act or Die is unknown, Azure is no rerun');
  assert.deepEqual([...rerunsClearedByTicks(events, playable, new Set())], []);
});

test("a rerun of an event the back catalogue does not list yet is ticked from the import's cleared stages, by the game's activity ids", () => {
  assert.equal(rerunStagePrefix('act42sre'), 'act42side_');
  assert.equal(rerunStagePrefix('act42side'), null, 'not a rerun id');
  assert.equal(rerunStagePrefix(undefined), null);
  const stageSanity = { act42side_01: 12, act42side_02: 15, 'act42side_01#f#': 12, act42side_st01: 0, act43side_01: 12, act41side_01: 12 };
  const masses = { name: "[Rerun] The Masses' Travels Rerun", event: "[Rerun] The Masses' Travels Rerun", rerun: true, op: 41, cnAct: 'act42sre' } as PullEventReward;
  const actOrDie = { ...masses, name: '[Rerun] Act or Die Rerun', event: '[Rerun] Act or Die Rerun', cnAct: 'act43sre' } as PullEventReward;
  const unknown = { ...masses, name: '[Rerun] Old Rerun', event: '[Rerun] Old Rerun', cnAct: 'act5sre' } as PullEventReward;
  assert.deepEqual(rerunOriginalStages(masses, stageSanity), ['act42side_01', 'act42side_02'], 'ordinary battle stages only: no challenge mode, no story stage');
  const events = [masses, actOrDie, unknown];
  assert.deepEqual([...rerunsClearedByTicks(events, [], new Set(), new Set(['act42side_01', 'act42side_02', 'act43side_01']), stageSanity)], [masses.name, actOrDie.name]);
  assert.deepEqual([...rerunsClearedByTicks(events, [], new Set(), new Set(['act42side_01']), stageSanity)], [], 'one stage short is not cleared');
  assert.deepEqual([...rerunsClearedByTicks(events, [], new Set(), null, stageSanity)], [], 'no import, no stages to read');
  assert.deepEqual([...rerunsClearedByTicks(events, [], new Set(), new Set(['act42side_01', 'act42side_02']), undefined)], [], 'a release without stage costs says nothing');
});

test('a plan keeps "Use OP for pulls", and one saved before the setting counts Originite Prime', async () => {
  const { usesOriginite } = await import('../../lib/pulls/incomeSettings');
  assert.equal(usesOriginite({}), true, 'absent means on');
  assert.equal(usesOriginite({ originite: false }), false);
  const base = { version: 1, orundum: '', originite: '', permits: '', reservedOP: '', until: '', manualEventDate: '', bannerName: '', monthlyCard: false, includeBacklog: false, annihilationDone: false, doneEvents: [], doneKeys: [], clearedReruns: [], future: {}, goals: [] };
  const off = parsePullPlan(JSON.stringify({ ...base, incomeSettings: { daily: true, weekly: true, annihilation: true, certificates: false, originite: false } }));
  assert.equal(off.incomeSettings?.originite, false);
  const before = parsePullPlan(JSON.stringify({ ...base, incomeSettings: { daily: true, weekly: true, annihilation: true, certificates: false } }));
  assert.equal(before.incomeSettings?.originite, undefined);
  assert.throws(() => parsePullPlan(JSON.stringify({ ...base, incomeSettings: { daily: true, weekly: true, annihilation: true, certificates: false, originite: 'no' } })), /Originite Prime setting/);
});


test('daily wallet refresh preserves savings across former 91-to-90-day card cliff', () => {
  const to = new Date('2027-03-06T06:59:59Z');
  const expiresAt = '2026-12-20T12:00:00Z';
  const value = (from: string, collected: number) => {
    const income = incomeBetween(new Date(from), to);
    const card = monthlyCardIncome(income, { from: new Date(from), to, expiresAt });
    return collected + income.orundum + card.orundum + card.originitePrime * 180;
  };
  assert.equal(value('2026-12-04T18:12:00Z', 0), value('2026-12-05T18:12:00Z', 300));
});

test('renewal OP moves into the wallet once on the actual purchase date', () => {
  const to = new Date('2027-03-06T06:59:59Z');
  const before = new Date('2026-12-20T11:59:59Z');
  const after = new Date('2026-12-20T12:00:01Z');
  const first = monthlyCardIncome(incomeBetween(before, to), { from: before, to, expiresAt: '2026-12-20T12:00:00Z' });
  const renewed = monthlyCardIncome(incomeBetween(after, to), { from: after, to, expiresAt: '2027-01-19T12:00:00Z' });
  assert.equal(first.originitePrime, renewed.originitePrime + 6);
  assert.equal(first.orundum, renewed.orundum);
  assert.equal(monthlyCardIncome(incomeBetween(before, to)).originitePrime, 0, 'unknown expiry does not invent purchases');
  assert.equal(monthlyCardIncome(incomeBetween(before, to), { from: before, to, expiresAt: 'invalid' }).originitePrime, 0);
});

test('an active or stacked card does not grant its already purchased OP again', () => {
  const from = new Date('2026-11-15T18:12:00Z');
  const to = new Date('2026-12-01T18:12:00Z');
  assert.deepEqual(monthlyCardIncome(incomeBetween(from, to), { from, to, expiresAt: '2027-01-01T12:00:00Z' }), { cards: 0, orundum: 3200, originitePrime: 0 });
  const expiry = '2026-12-01T18:12:00Z';
  assert.equal(monthlyCardIncome(incomeBetween(from, to), { from, to, expiresAt: expiry }).cards, 1);
  assert.equal(monthlyCardIncome(incomeBetween(to, from), { from: to, to: from, expiresAt: expiry }).cards, 0);
});

const extendedShop: PullEventReward = { ...a, name: 'Rerun shop', event: 'Rerun shop', cnAct: 'act42sre', end: '2026-11-15', endAt: '2026-11-15T11:00:00Z', shopEndAt: '2026-11-19T11:00:00Z', op: 41, inBacklog: false, hasShop: true, shopPermits: 3, wishOrundum: 2800, wishDays: 14 };
test('Sunday stage closure retains the open shop without resurrecting expired stage or wall rewards', () => {
  const now = new Date('2026-11-15T18:12:00Z');
  const haul = bannerHaul([extendedShop], new Date('2027-03-05T18:00:00Z'), { cleared: new Set(), now });
  assert.equal(haul.permits, 3);
  assert.equal(haul.op, 0);
  assert.equal(haul.wishOrundum, 0);
  assert.equal(eventRewardsEnd(extendedShop), Date.parse(extendedShop.shopEndAt!));
  assert.equal(bannerHaul([extendedShop], new Date('2027-03-05'), { cleared: new Set(), now: new Date(extendedShop.shopEndAt!) }).permits, 0);
});

test('collected event permits transfer into holdings without changing forecast savings', () => {
  const now = new Date('2026-11-15T18:12:00Z');
  const to = new Date('2027-03-05');
  for (const collected of [0, 1, 2, 3]) {
    const haul = bannerHaul([extendedShop], to, { cleared: new Set(), now, collectedPermits: { act42sre: collected } });
    assert.equal(4 + collected + haul.permits, 7);
  }
  assert.equal(remainingEventPermits(extendedShop, { act42sre: 50 }), 0);
  assert.equal(remainingEventPermits({ ...extendedShop, cnAct: 'act99sre' }, { act42sre: 3 }), 3, 'separate runs do not share claims');
});

test('card expiry and event claims survive plan export/import; malformed additions are rejected', () => {
  const plan = { ...saved, monthlyCardUntil: '2026-12-20T12:00:00Z', collectedEventPermits: { act42sre: 2 } };
  assert.deepEqual(parsePullPlan(JSON.stringify(plan)), plan);
  for (const patch of [{ monthlyCardUntil: 'not a date' }, { collectedEventPermits: [] }, { collectedEventPermits: { act42sre: -1 } }, { collectedEventPermits: { act42sre: 1.5 } }]) assert.throws(() => parsePullPlan(JSON.stringify({ ...plan, ...patch })));
});


test('regional event shops use their own close rather than retaining the Global close', async () => {
  const { regionalPullEvents } = await import('../../lib/time/regional');
  const window = { startAt: '2026-12-01T07:00:00Z', endAt: '2026-12-10T19:00:00Z', status: 'announced' as const, timingSource: 'test fixture' };
  const [event] = regionalPullEvents([extendedShop], { sources: {}, events: { [extendedShop.event!]: window } }, 'jp');
  assert.equal(event.shopEndAt, window.endAt);
  const [extended] = regionalPullEvents([extendedShop], { sources: {}, events: { [extendedShop.event!]: { ...window, shopEndAt: '2026-12-14T19:00:00Z' } } }, 'jp');
  assert.equal(extended.shopEndAt, '2026-12-14T19:00:00Z');
});

test('a funded 400-pull goal earns certs on the spending date and unused balance carries forward', () => {
  const limited = { ...a, category: 'limited', ruleType: 'LIMITED', poolId: 'LIMITED_TEST' };
  const rules = { id: 'LIMITED_TEST', type: 'limited' as const, sources: [], operators: [
    { name: 'Featured', rarity: 5 as const, kind: 'featured' as const, share: .5, icon: null },
  ] };
  const goals = [{ banner: limited.name, spendOn: limited.end, pulls: 400 }];
  const budgets = { '2026-09': 258, '2026-10': 258 };
  const credit = (wallet: number, banner = limited) => projectCertificateIncome(goals, [banner], { [a.name]: rules }, now, 'en', 0, budgets, 0, () => wallet).credits;
  const credits = credit(400);
  assert.equal(credits[0].amount, 380);
  assert.equal(certificateSpending(now, new Date('2026-09-14'), 0, budgets, 'en', credits).pulls, 0);
  const ledger = certificateSpending(now, new Date('2026-10-02'), 0, budgets, 'en', credits);
  assert.deepEqual(ledger.rows.map(r => [r.earned, r.spent, r.pulls, r.short]), [[380, 258, 38, 0], [0, 68, 8, 136]]);
  assert.equal(credit(0)[0].amount, 0);
  assert.deepEqual(credit(400, { ...limited, category: 'kernel' }), []);
  assert.ok(Number.isFinite(estimatedBannerCerts(9999999, rules)));
});
test('recruitment accrues from now through the forecast date and survives export', () => {
  const to = new Date(+now + 30 * 86400000);
  assert.equal(certificateSpending(now, to, 0, {}, 'en', [], 15).left, 15);
  const incomeSettings = { daily: true, weekly: false, annihilation: false, certificates: true, recruitmentPer30Days: 15 };
  assert.deepEqual(parsePullPlan(JSON.stringify({ ...saved, incomeSettings })).incomeSettings, incomeSettings);
});

test('unused banner-only pulls still earn certs when an earlier goal exceeds the wallet', () => {
  const later = { ...b, freeTicket: 10, freePulls: 10, freeTicketSchedule: undefined };
  const goals = [{ banner: a.name, spendOn: a.end, pulls: 400 }, { banner: b.name, spendOn: b.end, pulls: 100 }];
  const credits = projectCertificateIncome(goals, [a, later], {}, now, 'en', 0, {}, 0, () => 0).credits;
  assert.deepEqual(credits.map(c => c.amount), [0, 6]);
});
test('a funded shop tier can finance one more planned pull, without funding itself from an empty wallet', () => {
  const goals = [{ banner: a.name, spendOn: a.end, pulls: 100 }];
  const credits = projectCertificateIncome(goals, [a], {}, now, 'en', 0, { '2026-09': 258 }, 0, () => 19).credits;
  assert.equal(credits[0].amount, 12); // 19 funded pulls buy tier one, then 20 pulls yield 12 certs.
});

test('imported potentials earn first hire, intermediate, and max-potential token rewards at each rarity', () => {
  for (const [rarity, normal, max] of [[3, 0, 0], [4, 0, 1], [5, 5, 13], [6, 10, 25]] as const) {
    const pool = [{ rarity, probability: 1, names: ['Synthetic'] }];
    const draw = (pulls: number, potential?: number) => rosterBannerCerts(pulls, pool, new Map(potential ? [['Synthetic', potential]] : []), new Map());
    assert.equal(draw(1).amount, 1);
    assert.equal(draw(1, 1).amount, normal);
    assert.equal(draw(1, 6).amount, max);
    assert.equal(draw(8).amount, 1 + 5 * normal + 2 * max);
    assert.equal(draw(100000, 6).amount, 100000 * max);
  }
});
test('roster estimates carry new copies across banners, including uncertainty', () => {
  const pool = [{ rarity: 5 as const, probability: 1, names: ['A', 'B'] }];
  const owned = new Map([['A', 5], ['B', 5]]);
  const first = rosterBannerCerts(1, pool, owned, new Map());
  assert.equal(first.amount, 5);
  assert.deepEqual(first.next.get('A'), [0, 0, 0, 0, 0, .5, .5]);
  // On the second pull there is a 50% chance the same operator is already maxed.
  assert.equal(rosterBannerCerts(1, pool, owned, first.next).amount, 9);
});
test('older imported ownership gives a conservative potential; absent roster keeps the general estimate', () => {
  assert.equal(importedPotentials(null), null);
  assert.equal(importedPotentials({ operators: [] }), null);
  assert.deepEqual(importedPotentials({ operators: ['A', 'B'], operatorBuilds: { B: { elite: 2, level: 80, skillLevel: 7, masteries: {}, potential: 6 } } }), new Map([['A', 1], ['B', 6]]));
});

test('daily recruit averages persist and yield whole completed hires through each server deadline', () => {
  const recruitmentDaily = { min: 0, max: 3 };
  const settings = { daily: true, weekly: true, annihilation: true, certificates: true, recruitmentPer30Days: 35, recruitmentDaily };
  assert.deepEqual(parsePullPlan(JSON.stringify({ ...saved, incomeSettings: settings })).incomeSettings, settings);
  for (const invalid of [{ min: -1 }, { min: 3, max: 2 }, { min: '2' }, { min: 0, max: 100001 }]) {
    assert.throws(() => parsePullPlan(JSON.stringify({ ...saved, incomeSettings: { ...settings, recruitmentDaily: invalid } })), /daily recruitment/);
  }
  const pool = [{ rarity: 4 as const, probability: 1, names: ['Synthetic'] }];
  const timeline = recruitmentTimeline(now, { daily: dailyRecruitAverage(recruitmentDaily), pool });
  assert.equal(timeline.cumulative(0), 0);
  assert.equal(timeline.cumulative(86400000), 1);
  assert.equal(timeline.cumulative(30 * 86400000), 45);
  assert.equal(recruitmentTimeline(now, { daily: 0, pool }).cumulative(86400000 * 60), 0);
  assert.equal(recruitmentTimeline(now, 15).cumulative(86400000 * 30), 15);
});

test('eligible recruits share potential progression with banner goals in both directions', () => {
  const pool = [{ rarity: 5 as const, probability: 1, names: ['Synthetic'] }];
  const owned = new Map([['Synthetic', 4]]);
  const recruiting = recruitmentTimeline(now, { daily: 1, pool }, owned);
  const beforeBanner = recruiting.at(86400000);
  assert.equal(beforeBanner.earned, 5);
  const banner = rosterBannerCerts(1, pool, owned, beforeBanner.potentials);
  assert.equal(banner.amount, 5);
  recruiting.record(new Date(+now + 86400000), banner.next);
  assert.equal(recruiting.cumulative(86400000 * 2), 18);
  assert.equal(recruiting.cumulative(0), 0);
  assert.equal(recruiting.cumulative(86400000), 5);
});

test('long-recruit mix excludes ineligible rarities and cannot repeat first hires indefinitely', () => {
  const pool = smartRecruitPool([{ name: 'Robot', rarity: 1 }, { name: 'Top', rarity: 6 },
    { name: 'Three', rarity: 3 }, { name: 'Four', rarity: 4 }, { name: 'Five', rarity: 5 }]);
  assert.deepEqual(pool.map(g => [g.rarity, g.probability, g.names]), [[3,.795,['Three']], [4,.2,['Four']], [5,.005,['Five']]]);
  const timeline = recruitmentTimeline(now, { daily: 100, pool: [{ rarity: 3, probability: 1, names: ['A', 'B'] }] }, new Map([['A', 1]]));
  assert.equal(timeline.cumulative(86400000 * 180), 1);
});

test('yellow cert auto mode waits for 258, buys once per month, and respects boughtThisMonth', () => {
  const from = new Date('2026-10-08T12:00Z');
  const to = new Date('2027-01-15T12:00Z');
  // 200 held + 30/30d recruitment reaches 258 in Nov (~23d in Oct -> ~23, ~53d by end of Nov -> ~53 -> 253 still short, Dec buys 258).
  const auto = certificateSpending(from, to, 200, {}, 'en', [{ when: new Date('2026-11-10T12:00Z'), amount: 60 }], 0, { mode: 'auto' });
  assert.equal(auto.pulls, 38);
  assert.equal(auto.spent, 258);
  assert.equal(auto.left, 2);
  assert.deepEqual(auto.rows.map(r => r.pulls), [0, 38, 0, 0]);

  // 600 held buys 258 in Oct and 258 in Nov (2 × 38 = 76 pulls), carrying 84 forward.
  const multi = certificateSpending(from, to, 600, {}, 'en', [], 0, { mode: 'auto' });
  assert.equal(multi.pulls, 76);
  assert.equal(multi.left, 84);
  assert.deepEqual(multi.rows.map(r => r.pulls), [38, 38, 0, 0]);

  // boughtThisMonth skips Oct so purchases shift to Nov & Dec.
  const skipped = certificateSpending(from, to, 600, {}, 'en', [], 0, { mode: 'auto', boughtThisMonth: true });
  assert.equal(skipped.pulls, 76);
  assert.deepEqual(skipped.rows.map(r => r.pulls), [0, 38, 38, 0]);
});

test('green cert shop tiers, buyouts, weekly resets, and boughtThisMonth calculate accurately', async () => {
  const { greenCertShopPurchase, greenCertificateSpending } = await import('../../lib/pulls/incomeSettings');
  assert.deepEqual(greenCertShopPurchase(240, { tier1Pulls: 1, tier2: false }), { spent: 240, orundum: 600, permits: 0, pulls: 1 });
  assert.deepEqual(greenCertShopPurchase(480, { tier1Pulls: 2, tier2: false }), { spent: 480, orundum: 600, permits: 1, pulls: 2 });
  assert.deepEqual(greenCertShopPurchase(720, { tier1Pulls: 3, tier2: false }), { spent: 720, orundum: 600, permits: 2, pulls: 3 });
  // With Tier 2 on, do NOT burn 770 non-pull certs if unable to afford even 1 Tier 2 permit (< 1,940).
  assert.deepEqual(greenCertShopPurchase(1600, { tier1Pulls: 3, tier2: true }), { spent: 720, orundum: 600, permits: 2, pulls: 3 });
  assert.deepEqual(greenCertShopPurchase(1940, { tier1Pulls: 3, tier2: true }), { spent: 1940, orundum: 600, permits: 3, pulls: 4 });
  assert.deepEqual(greenCertShopPurchase(2390, { tier1Pulls: 3, tier2: true }), { spent: 2390, orundum: 600, permits: 4, pulls: 5 });
  // Tier 3 (giga whales): requires T1 (1490) + T2 (7700) = 9190 before spending 1000/pull.
  assert.deepEqual(greenCertShopPurchase(9500, { tier1Pulls: 3, tier2: true, tier3Pulls: 5 }), { spent: 2390, orundum: 600, permits: 4, pulls: 5 });
  assert.deepEqual(greenCertShopPurchase(11190, { tier1Pulls: 3, tier2: true, tier3Pulls: 5 }), { spent: 11190, orundum: 1800, permits: 4, pulls: 7 });
  assert.deepEqual(greenCertShopPurchase(20000, { tier1Pulls: 3, tier2: true, tier3Pulls: 3 }), { spent: 12190, orundum: 2400, permits: 4, pulls: 8 });

  // Weekly +20 green certs & boughtThisMonth skip.
  const from = new Date('2026-10-08T12:00Z');
  const to = new Date('2026-11-15T12:00Z');
  const ledger = greenCertificateSpending(from, to, 2390, { tier1Pulls: 3, tier2: true, boughtThisMonth: true, includeWeekly: true }, 'en');
  assert.equal(ledger.rows[0].skipped, true);
  assert.equal(ledger.rows[0].pulls, 0);
  assert.equal(ledger.rows[1].pulls, 5);
  assert.equal(ledger.weeklyTotal, 100); // 5 Mondays between Oct 8 and Nov 15
  assert.equal(ledger.left, 100);
});

test('rosterBannerCerts and projectCertShops interconnect yellow and green certs including Kernel green certs', async () => {
  const { projectCertShops, estimatedBannerGreenCerts } = await import('../../lib/pulls/bannerCertificates');
  assert.equal(estimatedBannerGreenCerts(100), 1900);
  // 3★: [0, 5, 5, 5, 5, 5, 10]; 4★: [0, 30, 30, 30, 30, 30, 30]; 5★/6★: 0
  for (const [rarity, first, dupe, max] of [[3, 0, 5, 10], [4, 0, 30, 30], [5, 0, 0, 0], [6, 0, 0, 0]] as const) {
    const pool = [{ rarity, probability: 1, names: ['Synthetic'] }];
    assert.equal(rosterBannerCerts(1, pool, new Map(), new Map()).greenAmount, first);
    assert.equal(rosterBannerCerts(1, pool, new Map([['Synthetic', 1]]), new Map()).greenAmount, dupe);
    assert.equal(rosterBannerCerts(1, pool, new Map([['Synthetic', 6]]), new Map()).greenAmount, max);
  }

  // Kernel banner earns 0 yellow certs but still earns green certs.
  const kernel = { ...a, category: 'kernel', ruleType: 'CLASSIC', poolId: 'CLASSIC_TEST' };
  const joint = projectCertShops({
    goals: [{ banner: kernel.name, spendOn: kernel.end, pulls: 100 }],
    banners: [kernel],
    odds: {},
    now,
    server: 'en',
    yellow: { enabled: true, holdings: 258, mode: 'auto', budgets: {}, boughtThisMonth: false },
    green: { enabled: true, holdings: 0, tier1Pulls: 3, tier2: true, tier3Pulls: 0, boughtThisMonth: false, includeWeekly: false },
    recruitment: 0,
    walletAtWithShop: (_when, extraPermits, extraOrundum) => 50 + extraPermits + Math.floor(extraOrundum / 600),
  });
  assert.deepEqual(joint.yellowCredits, []);
  // 50 base + 38 yellow shop + 4 green shop (1900 green certs -> 1900? Wait: 92 funded * 19 = 1748 -> 3 pulls; 91*19=1729 -> 3 pulls) = 91 funded -> 1729 green certs!
  assert.equal(joint.greenCredits.length, 1);
  assert.equal(joint.greenCredits[0].amount, 1729);
});

test('banner certs round once on the running total, so a plan at a 258 edge does not flip in and out of a purchase', async () => {
  const { projectCertShops } = await import('../../lib/pulls/bannerCertificates');
  // Two credits that each round down to 128 and 129 still make one 258 purchase together.
  const credits = [{ when: new Date('2026-09-10T12:00Z'), amount: 128.5 }, { when: new Date('2026-10-10T12:00Z'), amount: 129.5 }];
  const ledger = certificateSpending(now, new Date('2026-10-20T12:00Z'), 0, {}, 'en', credits, 0, { mode: 'auto' });
  assert.deepEqual(ledger.rows.map(row => [row.earned, row.pulls]), [[128, 0], [130, 38]]);
  assert.equal(ledger.earnedTotal, 258);
  assert.equal(ledger.left, 0);

  /* An underfunded later banner whose pulls earn more certs than the earlier one's: every pull
     moved onto the earlier banner lowers the total, so as it grows, the number of 258 purchases
     may drop once and must never come back. Rounding each banner down made it flip back and forth. */
  const early = { ...banner('Early', '2026-10-01', '2026-10-15'), category: 'limited', ruleType: 'LIMITED', poolId: 'EARLY' };
  const late = { ...banner('Late', '2026-11-20', '2026-12-04'), category: 'limited', ruleType: 'LIMITED', poolId: 'LATE' };
  const odds = {
    Early: { id: 'EARLY', type: 'limited' as const, sources: [], operators: [{ name: 'E', rarity: 5 as const, kind: 'featured' as const, share: .37, icon: null }] },
    Late: { id: 'LATE', type: 'limited' as const, sources: [], operators: [{ name: 'L', rarity: 5 as const, kind: 'featured' as const, share: 1, icon: null }] },
  };
  const purchases = (earlyPulls: number, held: number, wallet: number) => {
    const { yellowCredits, recruitmentYellowAt } = projectCertShops({
      goals: [{ banner: early.name, spendOn: early.end, pulls: earlyPulls }, { banner: late.name, spendOn: late.end, pulls: 200 }],
      banners: [early, late], odds, now, server: 'en',
      yellow: { enabled: true, holdings: held, mode: 'auto', budgets: {}, boughtThisMonth: false },
      green: { enabled: false, holdings: 0 },
      recruitment: 0,
      walletAtWithShop: (when, extraPermits) => (when < new Date(late.start) ? 400 : wallet) + extraPermits,
    });
    return certificateSpending(now, new Date(late.endAt!), held, {}, 'en', yellowCredits, recruitmentYellowAt, { mode: 'auto' }).pulls / 38;
  };
  for (let held = 380; held <= 440; held += 1) for (const wallet of [110, 120, 130]) {
    const counts = Array.from({ length: 71 }, (_, i) => purchases(40 + i, held, wallet));
    const changes = counts.filter((count, i) => i > 0 && count !== counts[i - 1]).length;
    assert.ok(changes <= 1, `held ${held}, wallet ${wallet}: purchases ${counts.join(',')}`);
  }
});

test('unified cert shop plan settings round-trip and reject invalid values', () => {
  const incomeSettings = {
    daily: true,
    weekly: true,
    annihilation: true,
    certificates: true,
    greenCertificates: true,
    recruitmentDaily: { min: 4 },
    yellowCertMode: 'auto' as const,
    yellowBoughtThisMonth: true,
    greenBoughtThisMonth: false,
    greenTier1Pulls: 3 as const,
    greenTier2: true,
    greenTier3Pulls: 4,
  };
  const parsed = parsePullPlan(JSON.stringify({ ...saved, greenCerts: '1850', incomeSettings }));
  assert.equal(parsed.greenCerts, '1850');
  assert.deepEqual(parsed.incomeSettings, incomeSettings);
  for (const patch of [
    { yellowCertMode: 'weird' },
    { yellowBoughtThisMonth: 'yes' },
    { greenBoughtThisMonth: 1 },
    { greenTier1Pulls: 4 },
    { greenTier2: 'on' },
    { greenTier3Pulls: -1 },
    { greenTier3Pulls: 1000 },
  ]) {
    assert.throws(() => parsePullPlan(JSON.stringify({ ...saved, incomeSettings: { ...incomeSettings, ...patch } })));
  }
  assert.throws(() => parsePullPlan(JSON.stringify({ ...saved, greenCerts: '-50' })));
});

test('the chart bills only due budgets at each exact close, including simultaneous goals and shortfalls', () => {
  const today = new Date('2026-09-15T08:00:00Z');
  const late = { ...a, name: 'Late', endAt: '2026-09-15T19:00:00Z' };
  const shared = { ...a, name: 'Same close' };
  const expired = banner('Past', '2026-09-02', '2026-09-13');
  const fixtures = [expired, late, a, shared];
  const rows = planBudgets(fixtures.map(({ name, end }) => ({ banner: name, spendOn: end, pulls: 20 })),
    fixtures, today, () => 25);
  const close = new Date(Date.parse(a.endAt!) - 1);
  const plot = (target: Date) => savingsTimeline({ now: today, target, server: 'en', start: 25, end: 25, rows,
    totalAt: () => ({ pulls: { pulls: 32 }, free: 7 }) });
  assert.equal(plot(new Date(+close - 1)).at(-1)?.spent, 0);
  assert.equal(plot(close).at(-1)?.remaining, -15);
  assert.deepEqual(plot(new Date(Date.parse(late.endAt) - 1)).map(p => [p.gross, p.before, p.drop, p.remaining]),
    [[25, 25, 0, 25], [25, 25, 40, -15], [25, -15, 20, -35]]);
});

test('the chart keeps unused free draws and pack tickets out of ordinary savings', () => {
  const limited = { ...a, freeTicket: 24, freePulls: 24, packTickets: [{ start: +now, pulls: 10 }] };
  for (const [amount, free, tickets, spent] of [[120, 24, 10, 86], [30, 24, 6, 0], [4, 4, 0, 0]]) {
    const rows = planBudgets([{ banner: limited.name, spendOn: limited.end, pulls: amount }], [limited], now, () => 100);
    const points = savingsTimeline({ now, target: new Date(Date.parse(limited.endAt!) - 1), start: 100, end: 100, server: 'en',
      rows, totalAt: () => ({ pulls: { pulls: 124 }, free: 24 }) });
    const final = points.at(-1)!;
    assert.deepEqual([final.planned, final.free, final.tickets, final.spent], [amount, free, tickets, spent]);
    assert.equal(final.remaining, rows[0].remaining);
    assert.ok(points.every(p => p.gross === 100));
  }
});

test('savings markers include skips, aliases and free plans without changing unrelated spending', () => {
  const free = { ...banner('Limited', undefined, undefined, 24), aliases: ['Old name'], sixStars: ['Featured', 'Featured'] };
  const skipped = { ...a, name: 'Zero budget', globalLineupPending: true, sixStars: ['Unconfirmed'] };
  const unplanned = { ...a, name: 'No budget' };
  const expired = banner('Expired', '2026-08-19', '2026-08-22');
  const rows = planBudgets([
    { banner: 'Old name', spendOn: free.end, pulls: 10 },
    { banner: skipped.name, spendOn: skipped.end, pulls: 0 },
    { banner: a.name, spendOn: a.start, pulls: 5 }, // A regular pool is still charged.
  ], [free, skipped, a], now, () => 50);
  const target = new Date(Date.parse(a.endAt!) - 1);
  const samples = savingsTimeline({ now, target, server: 'en', start: 50, end: 50, rows,
    pollBanners: [free, skipped, unplanned, expired, b], totalAt: () => ({ pulls: { pulls: 50 }, free: 0 }) });
  const last = samples.at(-1)!;
  assert.deepEqual(last.markers.map(m => [m.name, m.pulls]), [['Limited', 10], ['Zero budget', 0], ['No budget', 0]]);
  assert.equal(samples.flatMap(p => p.markers).length, 3);
  assert.deepEqual(last.markers[0].featured, ['Featured']);
  assert.deepEqual(last.markers[1].featured, []);
  assert.deepEqual([last.planned, last.free, last.spent, last.remaining, last.drop], [15, 10, 5, 45, 0]);
  assert.equal(samples.find(p => p.drop)?.day, a.start);
});
