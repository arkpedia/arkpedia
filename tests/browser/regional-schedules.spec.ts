import { unpackPageProps } from '../../lib/content/pageRows';
import { restoreBacklogPage } from '../../lib/pulls/backlogPageRows';
import { restoreRewardPage } from '../../lib/pulls/rewardTrackerPage';
import { restoreSkinPage } from '../../lib/skins/skinPageRows';
import { restoreSchedulePage } from '../../lib/schedule/schedulePageRows';
import { restoreSimulatorPage } from '../../lib/gacha/simulatorPageData';
import { test, expect } from '@playwright/test';
import regional from '../../data/regional-schedules.json';
import type { UpcomingBanner } from '../../lib/pulls/pulls';
const NAME = '[Celebration] Sealed With Time';
const EVENT = '[Celebration] Critical Phase Transition';
const EVENT_LINK = `a.events-row-main[href="/events/${encodeURIComponent(EVENT)}"]`;
test.beforeEach(async ({ page }) => {
  // These scenarios deliberately move the reader clock, including into 2030.
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
});
async function expectClock(page: import('@playwright/test').Page, text: string) {
  const clock = page.locator('.site-nav-clock:visible').first();
  const menu = page.getByRole('button', { name: 'Open navigation menu', exact: true });
  const opened = await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true';
  if (opened) {
    // A route change closes the drawer before its exit transition hides the clock.
    // Identify the mobile layout from the menu button, not that transient clock.
    await expect(clock).toBeHidden();
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(clock).toContainText(text);
  if (opened) {
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(clock).toBeHidden();
  }
}
async function account(page: import('@playwright/test').Page, server: string) {
  await page.evaluate(server => { localStorage.setItem('arkpediaAccount', JSON.stringify({ version: 1, server, importedAt: '2026-10-16T00:00:00Z', doctor: 'Regional QA', operators: [], skins: [], cleared: [] }));window.dispatchEvent(new Event('arkpediaAccountChanged')); }, server);
}

async function simulatorProps(page: import('@playwright/test').Page) {
  const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
  return restoreSimulatorPage(unpackPageProps(data.props.pageProps));
}

async function upcomingBanners(page: import('@playwright/test').Page, server: 'en' | 'jp' | 'kr') {
  const category = page.getByRole('combobox', { name: 'Banner category' });
  if (await category.isVisible()) await expect(category).toHaveText('Upcoming');
  else await expect(page.getByRole('button', { name: 'Upcoming', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const list = page.getByRole('region', { name: 'Banners' });
  const first = list.locator('.gacha-banner-sidebar-item').first();
  await expect(first.locator('.gacha-banner-sidebar-date')).toContainText((server === 'en' ? 'Global' : server.toUpperCase()) + ' ·');
  // The virtual list follows the selection from the server clock. Return to
  // the live rows on the pinned reader clock without leaving Upcoming.
  await list.evaluate(element => { element.scrollTop = 0; });
  await expect(first).toContainText('LIVE NOW');
  return list;
}

test('regional banner closes before Global and same-page account changes update live status', async ({ page }) => {
  const closing = new Date(regional.servers.jp.banners[NAME].endAt);
  await page.clock.setFixedTime(new Date(closing.getTime() - 60_000));
  await page.goto("/gacha-simulator");await account(page, 'jp');
  // Use the real record's stable name, independently of translated visible lineup text.
  const sidebar = await upcomingBanners(page, 'jp');
  const pool = sidebar.getByTitle(NAME, { exact: true });
  await expect(pool).toContainText('LIVE NOW');
  const props = await simulatorProps(page);
  expect(props.__contentTables?.['regional-schedules']?.servers.jp?.banners?.[NAME].endAt).toBe(closing.toISOString());
  await page.clock.setFixedTime(closing);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await upcomingBanners(page, 'jp');
  await expect(pool).toHaveCount(0);
  await account(page, 'en');
  await upcomingBanners(page, 'en');
  await expect(pool).toContainText('LIVE NOW');
  await account(page, 'kr');
  await upcomingBanners(page, 'kr');
  await expect(pool).toHaveCount(0);
});

test('Saileach uses the local rate-up list or stays pending on a dates-only release', async ({ page }) => {
  const name = '[Limited-Time] Saileach on the Hill';
  await page.goto('/gacha-simulator?banner=' + encodeURIComponent(name));
  for (const server of ['jp', 'kr'] as const) {
    await account(page, server);
    await expect(page.locator('html')).toHaveAttribute('data-site-server', server);
    await expect(page.locator('.gacha-featured-section h2')).toContainText(name);
    const window = regional.servers[server].banners[name];
    if ('lineup' in window && window.lineup) {
      await expect(page.locator('.gacha-featured-name')).toHaveText(['Saileach', 'Mulberry', 'Liskarm']);
      await expect(page.locator('.gacha-action-single')).toBeEnabled();
    } else {
      await expect(page.locator('.gacha-action-single')).toBeDisabled();
      await expect(page.locator('.gacha-lineup-pending')).toBeVisible();
    }
  }
});

test('an undated regional Limited deep link exposes no off-rate pool or Global date', async ({ page }) => {
  const server = 'kr';
  // A served release can have additional local dates beyond the checked-out fixtures.
  await page.goto('/gacha-simulator');
  const props = await simulatorProps(page);
  const local = props.__contentTables?.['regional-schedules']?.servers[server]?.banners;
  expect(local).toBeDefined();
  const absent = props.banners.find(row => row.pull_type === 'limited' && !(row.name in local!)
    && /^\[(?:Carnival|Celebration|Festival)\]/.test(row.name))?.name;
  test.skip(!absent, 'All local Limited pools now have dates');
  await page.goto('/gacha-simulator?banner=' + encodeURIComponent(absent!));
  await account(page, server);
  await expect(page.getByTitle(absent!, { exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.gacha-featured-section .gacha-banner-date')).toHaveText('KR date unknown');
  await expect(page.locator('.gacha-featured-name')).toHaveCount(0);
  await expect(page.locator('.gacha-action-single')).toBeDisabled();
});

/** A compact row links to the event across both columns. The Plan link must
 *  still own the space below the poster, even when the translated title wraps. */
async function expectCompactPlan(page: import('@playwright/test').Page) {
  const row = page.locator('.events-row:not(.is-live):has(.events-row-plan)').first();
  await row.scrollIntoViewIfNeeded();
  const layout = await row.evaluate(row => {
    const event = row.querySelector('.events-row-main')!;
    const link = row.querySelector('.events-row-plan')!;
    const plan = link.getBoundingClientRect();
    const poster = event.querySelector('.events-row-poster-wrap')!.getBoundingClientRect();
    const info = event.querySelector('.events-row-info')!.getBoundingClientRect();
    const date = event.querySelector('.events-row-date')!.getBoundingClientRect();
    const target = (box: DOMRect) => document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('a, button');
    const titles = row.parentElement!.querySelectorAll('.events-row:not(.is-live) .events-row-name');
    return {
      titlesAligned: Array.from(titles).every(title => Math.abs(title.getBoundingClientRect().left - info.left) <= 1),
      belowPoster: plan.top >= poster.bottom && Math.abs(plan.left - poster.left) <= 1 && Math.abs(plan.right - poster.right) <= 1,
      clearOfDetails: plan.right <= Math.min(info.left, date.left) && link.scrollWidth <= link.clientWidth + 1,
      eventTappable: target(poster) === event && target(date) === event,
      planTappable: target(plan) === link,
    };
  });
  expect(layout).toEqual({ titlesAligned: true, belowPoster: true, clearOfDetails: true, eventTappable: true, planTappable: true });
}

test('JP and KR retain event forecasts but show only locally timed banners', async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date('2026-10-21T12:00:00Z'));
  const names = (selector: string, attribute?: string) => page.locator(selector).evaluateAll((nodes, attribute) => nodes.map(node => attribute ? node.getAttribute(attribute) : node.textContent?.trim()), attribute);
  await page.goto('/schedule');await account(page, 'en');
  await expect(page.locator('.events-row-name').first()).toBeVisible();
  // Event links retain the canonical key even when the visible title is regional.
  const identities = () => page.locator('a.events-row-main').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('href') ?? node.querySelector('.events-row-name')?.textContent?.trim()));
  const global = await identities();
  expect(global.length).toBeGreaterThan(5);
  // A CN-based prediction is among them, and stays one on JP and KR.
  const qualifier = 'Estimated (CN)';
  const predicted = page.locator('.events-row').filter({ hasText: qualifier }).first();
  await expect(predicted).toBeVisible();
  const predictedName = (await predicted.locator('.events-row-name').textContent())!;
  for (const server of ['jp', 'kr'] as const) {
    await account(page, server);
    await expect(page.locator('html')).toHaveAttribute('data-site-server', server);
    await expect.poll(identities).toEqual(global);
    const link = page.locator(EVENT_LINK);
    await expect(link.locator('.events-row-name')).toHaveText(regional.servers[server].events[EVENT].localName);
    await expect(page.locator('.events-row').filter({ has: page.locator('.events-row-name', { hasText: predictedName }) }).first()).toContainText(qualifier);
    if (isMobile) await expectCompactPlan(page);
  }
  await page.goto("/gacha-simulator");await account(page, 'en');
  const schedules = (await simulatorProps(page)).__contentTables?.['regional-schedules']?.servers;
  const sidebar = '.gacha-banner-sidebar-item';
  await expect(page.locator(sidebar).first()).toBeVisible();
  // Compare the measured virtual window, rather than its initial SSR batch.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))));
  const banners = await names(sidebar, 'title');
  expect(banners.length).toBeGreaterThan(3);
  for (const server of ['jp', 'kr'] as const) {
    await account(page, server);
    await expect(page.locator('html')).toHaveAttribute('data-site-server', server);
    const own = Object.values(schedules?.[server]?.banners ?? {}).filter(window => Date.parse(window.endAt) > Date.parse('2026-10-21T12:00:00Z'));
    const list = await upcomingBanners(page, server);
    const pool = list.getByTitle(NAME, { exact: true });
    await expect(pool).toBeVisible();
    await expect(pool).toContainText('LIVE NOW');
    await expect(pool.locator('.gacha-banner-sidebar-date')).toContainText(server.toUpperCase() + ' ·');
    await expect(list).not.toContainText('Global · Estimated');
    const visible = await names(sidebar, 'title');
    expect(visible.length).toBeLessThanOrEqual(own.length);
  }
});

test('selected-server Supplies use the reset weekday and actual sniper-chip rotation', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-17T18:59:00Z')); // JP Saturday 03:59 Sunday wall clock.
  await page.goto('/stages/supplies');await account(page,'jp');
  await expect(page.getByRole('button',{name:'Saturday, today',exact:true})).toHaveAttribute('aria-pressed','true');
  const sniper = page.locator('a.supply-card[href="/stages/content/weekly_2"]');
  await expect(sniper).toHaveClass(/open/);
  await page.clock.setFixedTime(new Date('2026-10-17T19:00:00Z'));await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button',{name:'Sunday, today',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(sniper).toHaveClass(/shut/);
  await account(page,'en');
  await expect(page.getByRole('button',{name:'Saturday, today',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(sniper).toHaveClass(/open/);
});

test('regional event and shop deadlines stay distinct on schedule and skin planner', async ({page})=>{
  const closing = new Date(regional.servers.jp.events[EVENT].endAt);
  await page.clock.setFixedTime(new Date(closing.getTime()-60_000));
  await page.goto('/schedule');await account(page,'jp');
  const event = page.locator(EVENT_LINK);
  await expect(event).toBeVisible();
  await expect(event.locator('.events-row-name')).toHaveText(regional.servers.jp.events[EVENT].localName);
  await page.clock.setFixedTime(closing);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(event).toHaveCount(0);
  await account(page,'en');await expect(event).toBeVisible();
  const shop = regional.servers.kr.skinWindows.find(window=>window.event===EVENT && window.label==='New outfits')!;
  await page.clock.setFixedTime(new Date(Date.parse(shop.endAt)-60_000));await page.goto('/skin-planner');await account(page,'kr');
  // Global's own collection (its CN-projected main shop), moved onto KR's sale of the same outfits.
  const collection=page.getByRole('region',{name:`${EVENT.replace(/^\[[^\]]*\]\s*/, '')} · Main shop`,exact:true});await expect(collection).toBeVisible();
  await page.clock.setFixedTime(new Date(shop.endAt));await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(collection).toHaveCount(0);
});


test('a saved Global deadline cannot keep a JP/KR goal reserved after its regional close', async ({ page }) => {
  const name = 'Regional banner fixture';
  const close = new Date('2030-10-30T19:00:00Z');
  const globalDay = '2030-10-31';
  const globalEnd = '2030-10-31T11:00:00Z';
  const banner: UpcomingBanner = {
    name, category: 'Limited', start: '2030-10-17', end: globalDay, startAt: '2030-10-17T11:00:00Z', endAt: globalEnd,
    days: 14, sixStars: ['Saria'], alsoRatedUp: [], image: null, event: null, rerun: false,
    op: 0, opSource: 'none', cnAct: null, inBacklog: false, poolId: null, ruleType: null,
    freeDaily: 1, freeTicket: 10, freePulls: 24, wishActId: null, wishDays: 0, wishOrundum: 0, hasShop: false,
  };
  // The server retires expired banners on its own clock. Give the client navigation
  // an isolated banner with fixed closing times for all three servers.
  const response = await page.request.get('/pull-planner');
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  const { props: data } = JSON.parse(html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)![1]);
  data.pageProps = restoreBacklogPage(restoreSkinPage(unpackPageProps(data.pageProps)));
  data.pageProps.scheduledBanners = [banner];
  data.pageProps.bannerOdds = {};
  for (const server of ['jp', 'kr']) {
    data.pageProps.__contentTables['regional-schedules'].servers[server].banners = {
      [name]: { startAt: '2030-10-16T19:00:00Z', endAt: close.toISOString(), status: 'announced' },
    };
  }
  await page.route(/\/_next\/data\/[^/]+\/(?:pull-planner|pulls)\.json(?:\?|$)/, route => route.fulfill({ json: data }));
  const plan = { version: 1, orundum: '12345', originite: '60', permits: '10', reservedOP: '42', until: globalDay, manualEventDate: '', bannerName: '', monthlyCard: true, includeBacklog: false, annihilationDone: false, doneEvents: [], doneKeys: [], clearedReruns: [], future: {}, goals: [{ banner: name, spendOn: globalDay, bannerEndAt: globalEnd, pulls: 80, ticketUsed: true, targets: [{ name: 'Saria', copies: 2 }] }] };
  await page.addInitScript(plan => localStorage.setItem('arkpedia.pull-plan.v1', JSON.stringify(plan)), plan);
  await page.clock.setFixedTime(new Date(close.getTime() - 60_000));
  await page.goto('/stages/supplies');
  await account(page, 'jp');
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<boolean> } } }).next.router.push('/pull-planner'));
  await expect(page.getByRole('heading',{name:/Your banners 1/})).toBeVisible();
  await expectClock(page, '03:59');
  const before = await page.evaluate(()=>JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!));
  await page.clock.setFixedTime(close);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Closed',{exact:true})).toBeVisible();
  await account(page,'en');await expect(page.getByText('Closed',{exact:true})).toHaveCount(0);
  await account(page,'kr');await expect(page.getByText('Closed',{exact:true})).toBeVisible();
  const after = await page.evaluate(()=>JSON.parse(localStorage.getItem('arkpedia.pull-plan.v1')!));
  for (const key of ['orundum','originite','permits','reservedOP','until','goals']) expect(after[key]).toEqual(before[key]);
});

test('regional reward labels use the server calendar and manual claims survive closing and switching', async ({ page }) => {
  const id = 'free:regional-browser-fixture';
  const close = new Date('2030-10-31T19:00:00Z');
  // The server retires expired monthly rewards. Inject this isolated catalogue
  // through real client navigation, so the regression survives October ending
  // without changing SSR markup or depending on the current upstream month.
  const response = await page.request.get("/reward-tracker");
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  const data = JSON.parse(html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)![1]).props;
  data.pageProps = restoreRewardPage(unpackPageProps(data.pageProps));
  const props = data.pageProps;
  props.freeRewards = [...props.freeRewards.filter((reward: { startAt?: number; endAt?: number }) => !reward.startAt && !reward.endAt), {
    id, group: 'Monthly sign-in', name: 'Regional monthly claim', forecast: false,
    startAt: Date.parse('2030-10-01T11:00:00Z'), endAt: close.getTime() + 16 * 3600000,
    rewards: [{ id: '4003', name: 'Orundum', count: 100, orundum: 100 }],
  }];
  for (const server of ['jp', 'kr']) props.__contentTables['regional-schedules'].servers[server].rewardWindows[id] = {
    startAt: '2030-09-30T19:00:00Z', endAt: close.toISOString(), timingSource: 'https://example.test/regional-monthly-fixture',
  };
  await page.route('**/_next/data/**/reward-tracker.json*', route => route.fulfill({ json: data }));
  const progress = { doneKeys: [id, 'manual:regional-qa'], doneEvents: ['manual:event'], annihilationDone: true, ticksFrom: '2026-10-16T00:00:00Z', importedDoneKeys: [] };
  await page.addInitScript(progress => localStorage.setItem('arkpedia.past-rewards.v1', JSON.stringify(progress)), progress);
  await page.clock.setFixedTime(new Date(close.getTime() - 60_000));
  await page.addInitScript(savedAt => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt })), close.getTime() - 60_000);
  await page.goto('/stages/supplies');await account(page, 'jp');
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
  const mobileMenu = page.getByRole('button', { name: 'Open navigation menu', exact: true });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  const tools = page.getByRole('button', { name: 'Tools', exact: true });
  if (await tools.getAttribute('aria-expanded') !== 'true') await tools.click();
  await page.evaluate(() => {
    Reflect.set(window, 'regionalNavigationComplete', false);
    const events = Reflect.get(window, 'next').router.events;
    const complete = () => { Reflect.set(window, 'regionalNavigationComplete', true); events.off('routeChangeComplete', complete); };
    events.on('routeChangeComplete', complete);
  });
  await page.locator('a[href="/reward-tracker"]:visible').click();
  await page.waitForFunction(() => Reflect.get(window, 'regionalNavigationComplete') === true);
  if (await mobileMenu.isVisible()) await expect(mobileMenu).toHaveAttribute('aria-expanded', 'false');
  await expectClock(page, '03:59');
  await page.getByRole('tab', { name: 'Free rewards', exact: true }).click();
  await page.getByRole('group', { name: 'Free rewards status' }).getByRole('button', { name: 'Claimed', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search free rewards' }).fill('Regional monthly claim');
  await page.getByText('Monthly sign-in', { exact: true }).click();
  const reward = page.getByRole('checkbox', { name: 'Regional monthly claim', exact: true });
  await expect(reward).toBeChecked();
  await expect(page.locator('.free-reward-meta')).toHaveText('Until 2030-11-01');
  await page.clock.setFixedTime(close);await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(reward).toHaveCount(0);
  await account(page, 'en');
  await expect(reward).toBeChecked();
  await account(page, 'kr');await expect(reward).toHaveCount(0);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.past-rewards.v1')!));
  for (const key of ['doneKeys', 'doneEvents', 'annihilationDone']) expect(after[key]).toEqual(progress[key as keyof typeof progress]);
});

test('a row that is live only on the reader\'s saved server keeps its height', async ({ page }) => {
  // A live event is a poster tile, and JP and KR start hours before Global: drawn from the saved
  // server, which arrives after the HTML's first paint, the row grew by 173px under the reader.
  const response = await page.request.get('/schedule');
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  const script = /(<script id="__NEXT_DATA__" type="application\/json"[^>]*>)([\s\S]*?)(<\/script>)/;
  const data = JSON.parse(html.match(script)![2]);
  data.props.pageProps = restoreSchedulePage(unpackPageProps(data.props.pageProps));
  const props = data.props.pageProps;
  const { eventRows }: { eventRows: {
    name: string; bannerName?: string; modeId?: string; isPredicted?: boolean; start?: number;
  }[] } = props;
  const next = eventRows.find(row =>
    !row.bannerName && !row.modeId && !row.isPredicted && (row.start ?? 0) > props.now + 60_000);
  test.skip(!next, 'this build lists no confirmed event ahead');
  const name = next!.name;
  // Isolate one newly live row. Other events and banners may already have
  // ended on JP while their Global poster tiles are still in the HTML.
  const { en, jp } = props.__contentTables['regional-schedules'].servers;
  const at = (ms: number) => new Date(props.now + ms).toISOString();
  jp.events = { ...en.events, [name]: { startAt: at(-3_600_000), endAt: at(10 * 86_400_000), status: 'announced' } };
  jp.banners = en.banners;
  await page.clock.setFixedTime(new Date(props.now));
  await page.addInitScript(() => localStorage.setItem('arkpedia-site-server', 'jp'));
  const body = html.replace(script, (_, open, _json, close) => open + JSON.stringify(data).replace(/</g, '\\u003c') + close);
  await page.route(url => url.pathname === '/schedule', route => route.fulfill({ response, body }));
  await page.goto('/schedule');
  const row = page.locator('.events-row').filter({ has: page.locator(`a[href="/events/${encodeURIComponent(name)}"]`) });
  await expect(row.locator('.badge-live')).toBeVisible();
  await expect(row).not.toHaveClass(/is-live/);
  await expect(page.locator('.events-row.is-live')).toHaveCount(html.split('class="events-row is-live"').length - 1);
});
