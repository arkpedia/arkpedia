import { expect, test, type Page } from '@playwright/test';
import { adminNotices, expectAdminView, openAdmin, pickAdminView } from './admin-shell';
import { setTheme } from './overlay-checks';
import { announcementLines } from '@/lib/site-updates/translations';
import type { SiteUpdate, UpdateDraft } from '@/lib/site-updates/types';

const ccbUrl = 'https://www.arkpedia.net/game-modes/ccb';
const matrixUrl = 'https://www.arkpedia.net/game-modes/hcm';

async function openMenu(page: Page, name: string) {
  const drawer = page.getByRole('button', { name: 'Open navigation menu', exact: true });
  const openingDrawer = await drawer.isVisible() && await drawer.getAttribute('aria-expanded') !== 'true';
  if (openingDrawer) await drawer.click();
  const button = page.getByRole('button', { name, exact: true });
  if (openingDrawer && await button.evaluate(el => el.classList.contains('current'))) {
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  } else if (await button.getAttribute('aria-expanded') !== 'true') await button.click();
  return button;
}

for (const theme of ['dark', 'light'] as const) {
  test(`the Intro tours the site in four steps and shows the Tools menu (${theme})`, async ({ page }) => {
    await page.goto('/intro');
    await setTheme(page, theme);
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await next.click();
    await expect(page.getByRole('heading', { name: 'See what is on your server' })).toBeFocused();
    await next.click();
    await expect(page.getByRole('heading', { name: 'Plan your pulls and operators' })).toBeFocused();
    await expect(page.getByRole('img', { name: /Tools menu|expand Tools/ })).toBeVisible();
    const player = page.getByRole('button', { name: 'Expand player', exact: true });
    if (await player.isVisible()) {
      const [action, playerToggle] = await Promise.all([next.boundingBox(), player.boundingBox()]);
      expect(action && playerToggle && action.x < playerToggle.x + playerToggle.width &&
        action.x + action.width > playerToggle.x && action.y < playerToggle.y + playerToggle.height &&
        action.y + action.height > playerToggle.y).toBe(false);
    }
    await next.click();
    await expect(page.getByRole('heading', { name: 'Bring in your account' })).toBeFocused();
    await expect(page.getByRole('link', { name: 'Import an account', exact: true })).toHaveAttribute('href', '/account');
    const secondStep = page.getByRole('button', { name: /See what is on your server/ });
    await secondStep.press('Enter');
    await expect(secondStep).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('heading', { name: 'See what is on your server' })).toBeFocused();
    await page.getByRole('button', { name: /Bring in your account/ }).click();
    await expect(page.getByRole('link', { name: 'Finish Intro', exact: true })).toHaveAttribute('href', '/');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Plan your pulls and operators' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });

  test(`Guides and Tools list the right destinations (${theme})`, async ({ page }) => {
    await page.goto('/whats-new');
    await setTheme(page, theme);
    await openMenu(page, 'Guides');
    await expect(page.getByRole('link', { name: 'Farming', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Gacha Simulator', exact: true })).toHaveCount(0);
    await openMenu(page, 'Tools');
    const gacha = page.getByRole('link', { name: 'Gacha Simulator', exact: true });
    await expect(gacha).toHaveAttribute('href', '/gacha-simulator');
    await expect(page.getByRole('link', { name: 'Pull Planner', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Game Modes', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Game Modes', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/whats-new$/);
    await expect(page.getByRole('heading', { name: "What's new", exact: true })).toBeVisible();
    await openMenu(page, 'About');
    await expect(page.getByRole('link', { name: 'About Arkpedia', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });

  test(`a published major notice shows the right screenshot and remembers dismissal (${theme})`, async ({ page }, info) => {
    const update: SiteUpdate = {
      id: 'tools-and-guides',
      title: 'The Planner menu is now Tools',
      body: `Game Modes and Gacha Simulator are under Tools.\n\nThe previous Tools menu is now Guides. Open [CCB](${ccbUrl}).`,
      major: true,
      publishedAt: Date.parse('2026-11-27T12:00:00Z'),
      images: [
        { src: '/site-updates/tools-menu-desktop.png', alt: 'Desktop navigation example', device: 'desktop' },
        { src: '/site-updates/tools-menu-mobile.png', alt: 'Mobile navigation example', device: 'mobile' },
      ],
    };
    await page.route('**/api/site-updates*', route => route.fulfill({ json: [update] }));
    await page.goto('/game-modes');
    await setTheme(page, theme);
    const notice = page.getByRole('dialog', { name: update.title, exact: true });
    await expect(notice).toBeVisible();
    const image = notice.getByRole('img', { name: info.project.name === 'mobile' ? 'Mobile navigation example' : 'Desktop navigation example' });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(notice.getByRole('link', { name: 'CCB', exact: true })).toHaveAttribute('href', ccbUrl);
    await expect(notice.getByRole('link', { name: 'All updates', exact: true })).toBeVisible();
    await notice.getByRole('button', { name: 'Got it', exact: true }).click();
    await expect(notice).toHaveCount(0);
    await Promise.all([page.waitForResponse('**/api/site-updates?latest=1'), page.reload()]);
    await expect(notice).toHaveCount(0);
    await page.goto('/whats-new');
    const entry = page.locator('main .changelog-entry').filter({ hasText: update.title });
    await expect(entry.getByRole('heading', { name: 'Changed' })).toBeVisible();
    const item = entry.getByRole('listitem').filter({ hasText: update.title });
    await expect(item.getByText(update.title, { exact: true })).toBeVisible();
    await expect(item).toContainText('The previous Tools menu is now Guides.');
    await expect(item.getByRole('img')).toHaveCount(0);
    await expect(entry.locator('time')).toHaveAttribute('datetime', new Date(update.publishedAt).toISOString());
    const dates = await page.locator('main .changelog-entry time').evaluateAll(items => items.map(item => (item as HTMLTimeElement).dateTime));
    expect(dates).toEqual([...dates].sort().reverse());
  });
}

test.describe('first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a first visit is welcomed in place on the home page, and the Intro stays in About', async ({ page, request }) => {
    await page.goto('/');
    const welcome = page.getByRole('region', { name: 'Welcome to Arkpedia', exact: true });
    // Decided before the first paint, so it is there with the page, not a dialog over it.
    await expect(welcome).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Welcome to Arkpedia' })).toHaveCount(0);
    await page.getByRole('region', { name: 'Music playback choice' }).getByRole('button', { name: 'No thanks', exact: true }).click();
    await page.getByRole('region', { name: 'Usage statistics choice' }).getByRole('button', { name: 'No thanks', exact: true }).click();
    await expect(welcome.getByRole('link', { name: /Import an account/ })).toHaveAttribute('href', '/account');
    await welcome.getByRole('button', { name: 'Japan', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
    await page.reload();
    await expect(welcome).toBeVisible();
    await welcome.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(welcome).toBeHidden();
    await page.reload();
    await expect(welcome).toBeHidden();
    // A fresh page for the menu: right after a reload the browser puts the old scroll back a
    // moment later, and on a phone that scroll closes the drawer the menu opens in.
    await page.goto('/whats-new');
    // Hydrated once the image-arrival watch is on (pages/_app.tsx): a press before then is lost.
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-image-arrivals'));
    await openMenu(page, 'About');
    await expect(page.getByRole('link', { name: 'Intro', exact: true })).toHaveAttribute('href', '/intro');
    expect((await request.get('/intro')).status()).toBe(200);
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    expect(await sitemap.text()).not.toContain('/intro</loc>');
  });

  test('a returning reader who chose privacy before the welcome shipped never gets it', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, analyticsChosen: true, externalMediaChosen: true, savedAt: 0 }));
        sessionStorage.setItem('seeded', '1');
      }
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Events', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Welcome to Arkpedia', exact: true })).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('arkpedia:welcome-v1'))).toBeNull();
  });
});

test('the draft queue publishes only the update confirmed by the editor', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 780 });
  const original: UpdateDraft = {
    id: 'announcement-waiting', title: 'Announcement waiting for review', body: 'This update stays queued.',
    major: true, images: [], revision: 1, publishedAt: null,
  };
  const rows = new Map([[original.id, original]]);
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/releases', route => route.fulfill({
    json: { entries: [], previewSource: null, readySource: null, publicationEnabled: false },
  }));
  await page.route('**/api/dashboard/site-updates*', route => {
    const id = new URL(route.request().url()).searchParams.get('id');
    if (route.request().method() === 'GET') return route.fulfill({ json: id ? rows.get(id) : [...rows.values()] });
    const { action, content, id: editedId, revision } = route.request().postDataJSON();
    const next: UpdateDraft = action === 'save'
      ? { ...content, id: editedId ?? 'fixture-note', revision: revision + 1, publishedAt: null }
      : { ...rows.get(editedId)!, revision: revision + 1, publishedAt: Date.now() };
    rows.set(next.id, next);
    return route.fulfill({ json: next });
  });
  await page.route('**/api/site-updates*', route => {
    const latest = new URL(route.request().url()).searchParams.has('latest');
    return route.fulfill({ json: [...rows.values()].filter(row => row.publishedAt !== null && (!latest || row.major)) });
  });

  const openDashboard = (query: string) => page.evaluate(query => (window as unknown as {
    next: { router: { push: (path: string) => Promise<void> } };
  }).next.router.push('/dashboard/campaigns?' + query), query);
  const whatsNew = () => Promise.all([page.waitForResponse('**/api/site-updates'), page.goto('/whats-new')]);
  await page.goto('/game-modes');
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  await openDashboard('tab=releases');
  // Announcements is its own entry in Admin's sidebar, beside the Release queue.
  await expectAdminView(page, 'Release queue');
  await pickAdminView(page, 'Announcements');
  await expect(page).toHaveURL(/tab=releases&view=announcements$/);
  const queue = page.getByRole('region', { name: 'Draft queue' });
  const title = 'A routine update for the planner';
  await expect(queue.getByRole('button', { name: original.title })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Update notes' })).toHaveCount(0);
  await queue.getByRole('button', { name: 'New draft', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  const notes = page.getByRole('textbox', { name: 'Update notes' });
  await expect(notes).toHaveAccessibleDescription(/\[label\]\(https:\/\/example\.com\)/);
  await notes.fill(`Click Here: [CCB](${ccbUrl}) and [HCM](${matrixUrl}). Bare URL: (${ccbUrl}).

[Unfinished](${matrixUrl}
[Unsafe](javascript:alert(2)) <script>alert(1)</script>`);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const preview = page.getByRole('dialog', { name: title, exact: true });
  const previewCcb = preview.getByRole('link', { name: 'CCB', exact: true });
  await expect(previewCcb).toHaveAttribute('href', ccbUrl);
  await expect(preview.getByRole('link', { name: 'HCM', exact: true })).toHaveAttribute('href', matrixUrl);
  await expect(preview.getByRole('link', { name: ccbUrl, exact: true })).toHaveAttribute('href', ccbUrl);
  await expect(preview.getByRole('link')).toHaveCount(3);
  await expect(preview).toContainText(`[Unfinished](${matrixUrl}`);
  await expect(preview).toContainText('[Unsafe](javascript:alert(2)) <script>alert(1)</script>');
  await page.context().route(ccbUrl, route => route.fulfill({ contentType: 'text/html', body: '<title>CCB fixture</title>' }));
  const [destination] = await Promise.all([page.waitForEvent('popup'), previewCcb.press('Enter')]);
  await expect(destination).toHaveURL(ccbUrl);
  await destination.close();
  await preview.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await pickAdminView(page, 'Release queue');
  await expect(page.getByRole('heading', { name: 'Release queue', exact: true })).toBeVisible();
  await pickAdminView(page, 'Announcements');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(queue.getByRole('button', { name: title })).toHaveAttribute('aria-pressed', 'true');
  // A save is announced once the server has answered; a preview and a view change are not.
  expect(await adminNotices(page)).toEqual(['Draft saved']);

  await whatsNew();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: original.title })).toHaveCount(0);
  // The old address of the view still opens it.
  await openDashboard('tab=updates');
  await expectAdminView(page, 'Announcements');
  const saved = queue.getByRole('button', { name: title });
  await saved.focus();
  await saved.press('Enter');
  await expect(saved).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Publish update', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Publish this update?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(saved).toBeVisible();
  expect(await adminNotices(page)).toEqual(['Draft saved']);
  await page.getByRole('button', { name: 'Publish update', exact: true }).click();
  await confirm.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Published update', exact: true })).toBeFocused();
  expect(await adminNotices(page)).toEqual(['Announcement published', 'Draft saved']);
  await expect(saved).toHaveCount(0);
  await expect(queue.getByRole('button', { name: original.title })).toBeVisible();
  await page.getByText('Published updates', { exact: true }).click();
  const archived = page.getByRole('button', { name: title });
  await expect(archived).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Close editor' }).click();
  await expect(page.getByRole('textbox', { name: 'Update notes' })).toHaveCount(0);
  await expect(queue.getByRole('heading', { name: 'Draft queue' })).toBeFocused();
  await archived.click();
  await expect(page.getByRole('textbox', { name: 'Update notes' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await whatsNew();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  const published = page.locator('main').getByRole('listitem').filter({ hasText: title });
  await expect(published.getByRole('link', { name: 'CCB', exact: true })).toHaveAttribute('href', ccbUrl);
  await expect(published.getByRole('link', { name: 'HCM', exact: true })).toHaveAttribute('href', matrixUrl);
  await expect(published.getByRole('link', { name: ccbUrl, exact: true })).toHaveAttribute('href', ccbUrl);
  await expect(published.getByRole('link')).toHaveCount(3);
  await expect(page.getByText(original.title, { exact: true })).toHaveCount(0);
});


test('Admin stores announcement text by language and readers keep the English for empty fields', async ({ page }, info) => {
  const update: UpdateDraft = {
    id: 'fixture-announcement', title: 'Announcement source title', body: 'Announcement source notes.',
    major: false, images: [], revision: 2, publishedAt: Date.parse('2026-12-09T23:00:00Z'),
  };
  const localizedTitle = 'Sample localized title';
  let stored = '';
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/languages', route => route.fulfill({ json: { available: true, languages: [{ code: 'ja', name: 'Japanese' }] } }));
  await page.route('**/api/dashboard/site-updates*', route => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has('id') && route.request().method() === 'GET') return route.fulfill({ json: [update] });
    if (!url.searchParams.has('language') && route.request().method() === 'GET') return route.fulfill({ json: update });
    const lines = announcementLines(update, []);
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      expect(body).toEqual({ action: 'translate', id: update.id, revision: 2, language: 'ja', edits: [{ key: lines[0].key, value: localizedTitle }] });
      stored = body.edits[0].value;
    }
    lines[0].value = stored;
    return route.fulfill({ json: { lines } });
  });
  await page.route('**/api/site-text?lang=ja&preview=1', route => route.fulfill({ json: { lang: 'ja', name: 'Japanese', messages: {} } }));
  await page.route('**/api/site-updates*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('latest')) return route.fulfill({ json: [] });
    const localized = url.searchParams.get('lang') === 'ja' && url.searchParams.get('preview') === '1';
    return route.fulfill({ json: [{ ...update, title: localized ? stored : update.title, titleLang: localized ? 'ja' : 'en', bodyLang: 'en' }] });
  });

  await openAdmin(page, '?tab=updates', '/whats-new');
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  await expectAdminView(page, 'Announcements');
  await page.getByText('Published updates', { exact: true }).click();
  await page.getByRole('button', { name: update.title }).click();
  await page.getByRole('button', { name: 'Translations', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Announcement translations' });
  await editor.getByRole('combobox', { name: 'Translation language' }).click();
  await editor.getByRole('option', { name: 'Japanese' }).click();
  await expect(editor.getByText(update.body, { exact: true })).toBeVisible();
  await editor.getByRole('textbox', { name: 'Title', exact: true }).fill(localizedTitle);
  await editor.getByRole('button', { name: 'Save translations', exact: true }).click();
  await expect(editor.getByText('Translations saved', { exact: true })).toBeVisible();
  expect(await editor.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await editor.screenshot({ path: info.outputPath('announcement-translations.png') });
  await editor.getByRole('button', { name: 'Close', exact: true }).click();

  await page.goto('/whats-new?lang=ja');
  await expect(page.getByText(localizedTitle, { exact: true })).toHaveAttribute('lang', 'ja');
  await expect(page.getByText(update.body, { exact: true })).toHaveAttribute('lang', 'en');
  await page.goto('/whats-new?lang=en');
  await expect(page.getByText(update.title, { exact: true })).toBeVisible();
  await expect(page.getByText(localizedTitle, { exact: true })).toHaveCount(0);
});
