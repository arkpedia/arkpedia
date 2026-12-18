import { expect, test } from '@playwright/test';
import { LATEST_CHANGE } from '../../lib/changelog/latest';
import { editionChangelog } from '../../lib/changelog/strings';
import { groupChangelogDays } from '../../lib/changelog/group';
import { canonicalPublicHref } from '../../lib/nav/publicRoutes';
import { pageIsDisclosed, type ManagedPage } from '../../lib/page-visibility/settings';
import fs from 'node:fs/promises';

test.use({ timezoneId: 'Asia/Seoul' });

for (const theme of ['dark', 'light']) test(`What’s new groups local dates and categories and marks later same-day releases seen (${theme})`, async ({ page }, info) => {
  // The page leaves out items that link to a managed page Admin has not listed, so the expected
  // days come from the same filter.
  const listed: ManagedPage[] = ['ccb', 'operator-trends'];
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed, refreshAfterMs: 60_000 } }));
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  await page.addInitScript(() => localStorage.setItem('arkpedia.changelog.seen', '2026-10-09T09:56:52Z'));
  await page.goto("/whats-new");
  const entriesForGame = editionChangelog('arknights');
  const disclosed = (items?: typeof entriesForGame[number]['added']) => items?.filter(item => !item.href || pageIsDisclosed(item.href, { listed }));
  const expected = groupChangelogDays(entriesForGame.map(entry => ({
    ...entry, added: disclosed(entry.added), changed: disclosed(entry.changed), fixed: disclosed(entry.fixed),
  })).filter(entry => entry.added?.length || entry.changed?.length || entry.fixed?.length), 'Asia/Seoul');
  const entries = page.locator('main .changelog-entry');
  await expect(entries).toHaveCount(expected.length);
  for (const day of expected) {
    const entry = entries.filter({ has: page.locator(`#changes-${day.day}`) });
    await expect(entry).toHaveCount(1);
    await expect(entry.locator('h2 time')).toHaveAttribute('datetime', day.at);
    for (const kind of ['added', 'changed', 'fixed'] as const) {
      if (!day[kind]?.length) continue;
      await expect(entry.locator(`.is-${kind} h3`)).toHaveCount(1);
      await expect(entry.locator(`.is-${kind} li`)).toHaveCount(day[kind]!.length);
      for (const item of day[kind]!) {
        if (item.href) await expect(entry.getByRole('link', { name: item.title, exact: true })).toHaveAttribute('href', canonicalPublicHref(item.href));
        if (item.detail) await expect(entry).toContainText(item.detail);
      }
    }
  }
  const today = page.locator('#changes-2026-10-09').locator('..');
  await expect(today.getByRole('link', { name: 'Import a Friend', exact: true })).toHaveAttribute('href', '/account?panel=following');
  await expect(today).toContainText('Roaming chibis take a break');
  await expect(today).toContainText('Artwork for regional web events');
  await expect(today).toContainText('Fewer pauses in animated art');
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.changelog.seen'))).toBe(LATEST_CHANGE.arknights);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await fs.mkdir('.cache/changelog-readability-qa', { recursive: true });
  await page.screenshot({ path: `.cache/changelog-readability-qa/${info.project.name}-${theme}.png` });
});

for (const theme of ['dark', 'light']) test(`the two games have separate updates, links and read state (${theme})`, async ({ page }, info) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  const mobile = info.project.name === 'mobile';
  const openAbout = async () => {
    if (mobile) await page.locator('.mobile-nav-menu-btn:visible').click();
    else await page.locator('.site-nav [data-menu="About"]').click();
  };
  const rows = [
    { title: 'Original site announcement' },
    { title: 'Endfield announcement', edition: 'endfield' },
    { title: 'Shared announcement', edition: 'both' },
  ].map(note => ({ ...note, body: 'Update notes.', major: false, images: [], publishedAt: Date.parse('2026-12-20T12:00:00Z') }));
  await page.route('**/api/site-updates*', route => {
    const query = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: query.has('latest') ? [] : rows });
  });
  await page.goto('/endfield/about');
  await openAbout();
  const whatsNew = page.locator('a[href="/endfield/whats-new"]:visible').first();
  await expect(whatsNew.locator('.nav-new-dot')).toBeVisible();
  const request = page.waitForRequest('**/api/site-updates?edition=endfield');
  await whatsNew.click();
  await request;
  const main = page.locator('main');
  await expect(main).toContainText('Endfield announcement');
  await expect(main).toContainText('Shared announcement');
  await expect(main).not.toContainText('Original site announcement');
  await expect(main).not.toContainText('Pull odds for every plan');
  await expect(main).toContainText('Endfield offline events');
  await expect(main.getByRole('link', { name: 'Endfield gacha simulator' })).toHaveAttribute('href', '/endfield/gacha-simulator');
  await expect(main.locator('a.changelog-item-title:not([href^="/endfield"])')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.changelog.seen'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.endfield.changelog.seen'))).toBe(LATEST_CHANGE.endfield);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('endfield-changelog.png') });
  await openAbout();
  await expect(whatsNew.locator('.nav-new-dot')).toHaveCount(0);
  await page.goto('/whats-new');
  await expect(main).toContainText('Original site announcement');
  await expect(main).toContainText('Shared announcement');
  await expect(main).toContainText('Pull odds for every plan');
  await expect(main).not.toContainText('Endfield announcement');
  await expect(main).not.toContainText('Endfield gacha simulator');
  await expect(main.locator('a.changelog-item-title[href^="/endfield"]')).toHaveCount(0);
});

test('an Endfield major update opens its own feed and leaves Arknights notices unread', async ({ page }) => {
  await page.route('**/api/site-updates*', route => {
    const endfield = new URL(route.request().url()).searchParams.get('edition') === 'endfield';
    return route.fulfill({ json: [{ title: endfield ? 'Endfield news' : 'Arknights news', edition: endfield ? 'endfield' : 'arknights',
      body: 'Test announcement.', publishedAt: 1800000000000, images: [], major: true }] });
  });
  await page.goto('/endfield/about');
  const notice = page.getByRole('dialog', { name: 'Endfield news' });
  await notice.getByRole('link', { name: 'All updates' }).click();
  await expect(page).toHaveURL(/\/endfield\/whats-new$/);
  await expect(notice).toHaveCount(0);
  await page.goto('/about');
  await expect(page.getByRole('dialog', { name: 'Arknights news' })).toBeVisible();
});
