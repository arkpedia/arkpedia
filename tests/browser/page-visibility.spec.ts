import { expect, test } from '@playwright/test';
import { defaultPageVisibility, managedPages, publicPageVisibility, type PageVisibilitySetting } from '../../lib/page-visibility/settings';
import { defaultNavigation, type NavigationSettings } from '../../lib/nav/navigationSettings';
import { adminNotices, pushAdmin } from './admin-shell';
import { setTheme } from './overlay-checks';

const { href, title } = managedPages.ccb;

test('unlisted DPS Calculator opens by direct link and stays out of public discovery', async ({ page }, info) => {
  const { href, title } = managedPages.dps;
  await page.goto(href);
  await expect(page.getByRole('heading', { name: `${title} Beta`, level: 1 })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  const sitemap = await page.request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).not.toContain(`${href}</loc>`);

  const guides = page.getByRole('button', { name: 'Guides', exact: true });
  const openGuides = async () => {
    if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await guides.click();
  };
  await page.goto('/about');
  await openGuides();
  await expect(page.getByRole('link', { name: 'Farming', exact: true })).toBeVisible();
  await expect(page.locator(`a[href="${href}"]`)).toHaveCount(0);

  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed: ['dps'], refreshAfterMs: 60_000 } }));
  await page.goto('/about');
  await openGuides();
  await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
  await page.goto('/search');
  await page.getByRole('main').getByRole('searchbox', { name: 'Search Arkpedia' }).fill(title);
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
});

test('the Game Modes page rows for CCB and the Matrix appear only once each page is listed', async ({ page }) => {
  const rows = page.locator('.terminal-row-name');
  await page.goto('/game-modes');
  await expect(rows.filter({ hasText: 'Stronghold Protocol' })).toBeVisible();
  await expect(rows.filter({ hasText: managedPages.ccb.title })).toHaveCount(0);
  await expect(rows.filter({ hasText: managedPages.matrix.title })).toHaveCount(0);

  let reads = 0;
  await page.route('**/api/page-visibility', route => {
    reads++;
    return route.fulfill({ json: { listed: ['ccb', 'matrix'], refreshAfterMs: 60_000 } });
  });
  await page.goto('/game-modes');
  for (const id of ['ccb', 'matrix'] as const) {
    const row = page.getByRole('link', { name: new RegExp(`^${managedPages[id].title}`) });
    await expect(row).toHaveAttribute('href', managedPages[id].href);
    // Its own emblem, drawn: a mark that fails to load leaves the mask empty.
    const mark = row.locator('.mode-mark');
    await expect(mark).toBeVisible();
    await expect.poll(() => mark.evaluate(element => getComputedStyle(element).maskImage || getComputedStyle(element).webkitMaskImage)).toContain(id === 'ccb' ? 'contingency-contract.svg' : 'holographic-combat-matrix.svg');
  }
  // The header, open search and game directory all use the same listing.
  await page.getByRole('button', { name: 'Search Arkpedia' }).click();
  await page.getByRole('combobox', { name: 'Search Arkpedia' }).fill(managedPages.ccb.title);
  await expect(page.getByRole('option').filter({ hasText: managedPages.ccb.title }).first()).toBeVisible();
  expect(reads).toBe(1);
});

test('unlisted CCB opens by direct link and stays out of the sitemap', async ({ page }) => {
  await page.goto(href);
  await expect(page.getByRole('heading', { level: 1, name: 'Contingency Contract', exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  const sitemap = await page.request.get('/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  expect(xml).toContain('/about</loc>');
  expect(xml).not.toContain(href);
  expect((await page.request.get('/api/dashboard/page-visibility')).status()).toBe(403);
  expect((await page.request.put('/api/dashboard/page-visibility', { data: { id: 'ccb' } })).status()).toBe(403);
});

test('admin can schedule a page to appear and disappear from public discovery', async ({ page }, info) => {
  const start = Date.UTC(2026, 11, 1, 16);
  let serverTime = start;
  let setting: PageVisibilitySetting = { id: 'ccb', mode: 'unlisted', showAt: null, hideAt: null, revision: 0 };
  await page.addInitScript(({ theme, savedAt }) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt,
    }));
  }, { theme: info.project.name === 'mobile' ? 'light' : 'dark', savedAt: start });
  await page.clock.install({ time: start });
  await page.route('**/api/page-visibility', route => route.fulfill({ json: publicPageVisibility([setting], serverTime) }));
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/page-visibility', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [
      setting, { ...setting, id: 'dps' }, { ...setting, id: 'home-screen' },
      // The server may have shipped a new managed page before the dashboard was refreshed.
      { ...setting, id: 'future-page' },
    ] });
    const draft: PageVisibilitySetting = route.request().postDataJSON();
    expect(draft.revision).toBe(setting.revision);
    setting = { ...draft, revision: draft.revision + 1 };
    return route.fulfill({ json: setting });
  });
  await page.goto('/game-modes', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { next: { router: { push: (url: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=visibility'));
  await expect(page.getByRole('form', { name: managedPages.dps.title }).getByText('Unlisted now', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Home Screen' })).toHaveAttribute('href', 'https://www.arkpedia.net/home-screen');
  await expect(page.getByRole('link', { name: 'Open future-page' })).toHaveAttribute('href', 'https://www.arkpedia.net/future-page');
  const editor = page.getByRole('form', { name: title });
  await expect(editor.getByRole('link', { name: `Open ${title}` })).toHaveAttribute('href', `https://www.arkpedia.net${href}`);
  const save = editor.getByRole('button', { name: 'Save visibility' });
  const chooseListing = async (name: string) => {
    await editor.getByRole('combobox', { name: 'Listing' }).click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  await expect(editor.getByText('Unlisted now', { exact: true })).toBeVisible();
  await chooseListing('Listed');
  await save.click();
  await expect(editor.getByText('Listed now', { exact: true })).toBeVisible();
  await chooseListing('Unlisted');
  await save.click();
  await expect(editor.getByText('Unlisted now', { exact: true })).toBeVisible();
  await chooseListing('Scheduled');
  await expect(save).toBeDisabled();
  await editor.getByLabel('Show at (UTC)').fill('2026-12-01T16:01');
  await editor.getByLabel('Hide at (UTC)').fill('2026-12-01T16:00');
  await expect(save).toBeDisabled();
  await editor.getByLabel('Hide at (UTC)').fill('2026-12-01T16:02');
  await save.click();
  await expect(editor.getByRole('status')).toHaveText('Page visibility saved.');
  // Each save is announced from the server's answer, newest first; a refused draft adds none.
  expect(await adminNotices(page)).toEqual([`${title}: schedule saved`, `${title} is unlisted`, `${title} is listed`]);
  expect(setting.showAt).toBe(start + 60_000);
  expect(setting.hideAt).toBe(start + 120_000);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

  const firstRead = page.waitForResponse('**/api/page-visibility');
  await page.goto('/game-modes', { waitUntil: 'domcontentloaded' });
  await firstRead;
  const link = page.getByRole('link', { name: new RegExp(title) });
  await expect(link).toHaveCount(0);
  serverTime = start + 60_000;
  await page.clock.fastForward(60_000);
  await expect(link).toBeVisible();

  await page.goto('/whats-new', { waitUntil: 'domcontentloaded' });
  await expect(link).toBeVisible();
  await page.goto('/search', { waitUntil: 'domcontentloaded' });
  await page.getByRole('main').getByRole('searchbox', { name: 'Search Arkpedia' }).fill('CCB');
  await expect(link).toBeVisible();

  serverTime = start + 120_000;
  await page.clock.fastForward(60_000);
  await expect(link).toHaveCount(0);
  await page.goto('/game-modes', { waitUntil: 'domcontentloaded' });
  await expect(link).toHaveCount(0);
});

for (const theme of ['dark', 'light'] as const) test(`Admin navigation updates the reader menu (${theme})`, async ({ page }, info) => {
  let navigation: NavigationSettings = { layout: defaultNavigation, revision: 0 };
  const settings = new Map<string, PageVisibilitySetting>();
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/navigation', route => {
    if (route.request().method() === 'PUT') {
      const draft: NavigationSettings = route.request().postDataJSON();
      expect(draft.revision).toBe(navigation.revision);
      navigation = { ...draft, revision: draft.revision + 1 };
    }
    return route.fulfill({ json: navigation });
  });
  await page.route('**/api/dashboard/page-visibility', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [...settings.values()] });
    const draft: PageVisibilitySetting = route.request().postDataJSON();
    expect(draft.revision).toBe(settings.get(draft.id)?.revision ?? 0);
    const saved = { ...draft, revision: draft.revision + 1 };
    settings.set(draft.id, saved);
    return route.fulfill({ json: saved });
  });
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { ...publicPageVisibility([...settings.values()], Date.now()),
    ...(navigation.revision && { navigation: navigation.layout }),
  } }));
  await page.goto('/game-modes');
  await setTheme(page, theme);
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/campaigns?tab=navigation'));
  const editor = page.getByRole('region', { name: 'Navigation menu', exact: true });
  await editor.getByLabel('Menu label').fill('Archive');
  await editor.getByRole('button', { name: 'Move menu later' }).click();
  await editor.getByRole('button', { name: 'Operators', exact: true }).click();
  await editor.getByLabel('Page label').fill('Operator index');
  await editor.getByRole('combobox', { name: 'Move to menu' }).click();
  await page.getByRole('option', { name: 'Guides', exact: true }).click();
  await editor.getByRole('button', { name: 'Move page up' }).click();
  await editor.getByRole('button', { name: 'Save navigation' }).click();
  await expect(editor.getByText('Navigation saved.', { exact: true })).toBeVisible();
  expect(await adminNotices(page)).toEqual(['Menu layout saved']);
  expect(navigation.layout.groups[1].label).toBe('Archive');
  expect(navigation.layout.items.find(row => row.href === '/operators')).toMatchObject({ label: 'Operator index', group: 'guides' });
  const visibility = page.getByRole('form', { name: 'Operators', exact: true });
  const changeListing = async (name: 'Listed' | 'Unlisted') => {
    await visibility.getByRole('combobox', { name: 'Listing' }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await visibility.getByRole('button', { name: 'Save visibility' }).click();
    await expect(visibility.getByText(`${name} now`, { exact: true })).toBeVisible();
  };
  await changeListing('Unlisted');
  await expect(visibility.getByRole('link', { name: 'Open Operators' })).toHaveAttribute('href', 'https://www.arkpedia.net/operators');
  await editor.getByRole('button', { name: 'Farming', exact: true }).click();
  await editor.getByRole('button', { name: 'Operator index', exact: true }).click();
  await expect(visibility.getByText('Unlisted now', { exact: true })).toBeVisible();
  await changeListing('Listed');
  expect(await adminNotices(page)).toEqual(['Operators is listed', 'Operators is unlisted', 'Menu layout saved']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('button', { name: 'Archive', exact: true })).toBeVisible();
  const guides = page.getByRole('button', { name: 'Guides', exact: true });
  if (await guides.getAttribute('aria-expanded') !== 'true') await guides.click();
  await expect(page.getByRole('link', { name: 'Operator index', exact: true })).toHaveAttribute('href', '/operators');
});

for (const theme of ['dark', 'light'] as const) test(`Admin can list and unlist each game’s planner independently (${theme})`, async ({ page }) => {
  const settings = new Map<string, PageVisibilitySetting>([
    ['is', defaultPageVisibility('is')],
    ['endfield-operator-build', defaultPageVisibility('endfield-operator-build')],
  ]);
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/page-visibility', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [...settings.values()] });
    const draft: PageVisibilitySetting = route.request().postDataJSON();
    expect(draft.revision).toBe(settings.get(draft.id)?.revision);
    const saved = { ...draft, revision: draft.revision + 1 };
    settings.set(draft.id, saved);
    return route.fulfill({ json: saved });
  });
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  const openVisibility = async () => {
    // The client router must finish hydrating the starting page before it can navigate.
    const discovery = page.waitForResponse('**/api/page-visibility');
    await page.goto('/game-modes');
    await discovery;
    await pushAdmin(page, '?tab=visibility');
  };
  await openVisibility();
  const games = page.getByRole('group', { name: 'Game', exact: true });
  const is = page.getByRole('form', { name: managedPages.is.title });
  const build = page.getByRole('form', { name: managedPages['endfield-operator-build'].title });
  await expect(is.getByText('Unlisted now')).toBeVisible();
  await expect(is.getByRole('link')).toHaveAttribute('href', 'https://www.arkpedia.net/game-modes/is');
  await is.getByRole('combobox', { name: 'Listing' }).click();
  await page.getByRole('option', { name: 'Listed', exact: true }).click();
  await games.getByRole('button', { name: 'Endfield' }).click();
  await expect(is).toHaveCount(0);
  await expect(build.getByText('Unlisted now')).toBeVisible();
  await expect(build.getByText('Opens by direct link only.')).toBeVisible();
  await expect(build.getByRole('link')).toHaveAttribute('href', 'https://www.arkpedia.net/endfield/operator-build');
  await build.getByRole('combobox', { name: 'Listing' }).click();
  await page.getByRole('option', { name: 'Listed', exact: true }).click();
  await build.getByRole('button', { name: 'Save visibility' }).click();
  await expect(build.getByText('Listed now')).toBeVisible();
  await expect(build.getByRole('link')).toHaveAttribute('href', 'https://www.arkpedia.net/endfield/operator-build');
  expect(settings.get('is')?.mode).toBe('unlisted');
  await games.getByRole('button', { name: 'Arknights' }).click();
  await is.getByRole('button', { name: 'Save visibility' }).click();
  await expect(is.getByText('Listed now')).toBeVisible();
  await expect(is.getByRole('link')).toHaveAttribute('href', 'https://www.arkpedia.net/game-modes/is');
  await openVisibility();
  await games.getByRole('button', { name: 'Endfield' }).click();
  await expect(build.getByText('Listed now')).toBeVisible();
  await build.getByRole('combobox', { name: 'Listing' }).click();
  await page.getByRole('option', { name: 'Unlisted', exact: true }).click();
  await build.getByRole('button', { name: 'Save visibility' }).click();
  await expect(build.getByText('Unlisted now')).toBeVisible();
  await expect(build.getByText('Opens by direct link only.')).toBeVisible();
  expect(settings.get('is')?.mode).toBe('listed');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
