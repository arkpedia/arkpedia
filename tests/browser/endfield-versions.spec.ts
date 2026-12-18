import { test, expect } from '@playwright/test';
import catalogue from '../../data/endfield-tier-list.json';
import { versionPath } from '../../endfield/lib/versions';
import { readRecord } from '../../endfield/lib/files';

const path = (version: string) => `/endfield${versionPath(version)}`;

test('the home poster opens the selected update, with separate art and neighboring versions', async ({ page }) => {
  const defaultIndex = catalogue.patches.findIndex(p => p.version === catalogue.dataVersion);
  const previous = catalogue.patches[defaultIndex - 1];
  await page.goto('/endfield');
  const poster = page.locator('main a[href^="/endfield/versions/"]');
  await expect(poster).toHaveAttribute('href', path(catalogue.dataVersion));
  await page.getByRole('button', { name: 'Previous version' }).click();
  await expect(poster).toHaveAttribute('href', path(previous.version));
  await poster.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(previous.title);
  await expect(page.getByRole('link', { name: 'View version artwork' }))
    .toHaveAttribute('href', `/endfield/archive?section=patches&item=${previous.id}`);
  await page.getByRole('link', { name: /^Next version/ }).click();
  await expect(page).toHaveURL(url => url.pathname === path(catalogue.dataVersion));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(catalogue.patches[defaultIndex].title);
  expect(await page.evaluate(() => {
    const heading = document.querySelector('h1')!.getBoundingClientRect();
    const trail = document.querySelector('.page-header .eyebrow')!.getBoundingClientRect();
    return heading.top >= trail.bottom && document.documentElement.scrollWidth <= innerWidth;
  })).toBe(true);
  expect((await page.request.get(path('unknown'))).status()).toBe(404);
});

test('a version links to that update’s calendar dialog and launch collections can expand', async ({ page }) => {
  test.skip(!readRecord('endfield-patches.json') || !readRecord('endfield-events.json'), 'Earlier snapshot');
  await page.goto(path('1.0'));
  await page.getByText('More operators', { exact: true }).click();
  await expect(page.locator('main details[open] a[href^="/endfield/operators/"]').last()).toBeVisible();
  await page.goto(path('1.7'));
  await expect(page.locator('main a[href="/endfield/operators/kay"]')).toBeVisible();
  await expect(page.locator('main a[href="/endfield/operators/rossi"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Bolete Prince/ })).toBeVisible();
  const event = page.locator('main a[href^="/endfield/calendar?version=1.7&item="]').first();
  const name = (await event.locator('strong').innerText()).split(' · ')[0];
  await event.click();
  await expect(page.getByRole('dialog').first()).toContainText(name, { ignoreCase: true });
});
