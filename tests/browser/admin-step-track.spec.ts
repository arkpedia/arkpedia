import { expect, test, type Page } from '@playwright/test';
import { openAdmin, pickAdminView } from './admin-shell';

/* Admin's step track (components/dashboard/admin/AdminKit StepTrack): a step the editor has
   just finished draws its line on to the next; opening another record draws nothing, and the
   line takes no room. */
const kept = { id: 'announcement-kept', title: 'Kept draft', body: 'Already written.', major: false, images: [], revision: 1, publishedAt: null };

async function openAnnouncements(page: Page) {
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/releases', route => route.fulfill({ json: { entries: [], previewSource: null, readySource: null, publicationEnabled: false } }));
  await page.route('**/api/dashboard/site-updates*', route => {
    const { searchParams } = new URL(route.request().url());
    if (route.request().method() === 'GET') return route.fulfill({ json: searchParams.get('id') ? kept : [kept] });
    const { content } = route.request().postDataJSON();
    return route.fulfill({ json: { ...content, id: 'announcement-new', revision: 1, publishedAt: null } });
  });
  await page.route('**/api/site-updates*', route => route.fulfill({ json: [] }));
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { stepsDrawn: string[] }).stepsDrawn = seen;
    document.addEventListener('animationstart', event => { if (event.animationName === 'admin-step-draw') seen.push((event.target as Element).textContent ?? ''); });
  });
  // A push sent while the first page is still hydrating can be undone by its own route update.
  await expect(async () => {
    await openAdmin(page, '?tab=releases');
    await expect(page.locator('[data-admin-current]')).toHaveText('Release queue', { timeout: 5000 });
    await page.waitForTimeout(500);
    await expect(page.locator('[data-admin-current]')).toHaveText('Release queue', { timeout: 1 });
  }).toPass({ timeout: 60000 });
  await pickAdminView(page, 'Announcements');
}
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { stepsDrawn: string[] }).stepsDrawn.length);

test('a step just finished draws its line, and opening another announcement draws none', async ({ page }) => {
  await openAnnouncements(page);
  const queue = page.getByRole('region', { name: 'Draft queue' });
  const steps = page.locator('ol:has([data-admin-step-mark]) > li');
  await queue.getByRole('button', { name: kept.title }).click();
  await expect(steps.nth(1)).toHaveAttribute('data-state', 'done');
  await queue.getByRole('button', { name: 'New draft', exact: true }).click();
  await expect(steps.nth(0)).toHaveAttribute('data-state', 'current');
  expect(await drawn(page)).toBe(0);

  const boxes = () => steps.locator('[data-admin-step-mark]').evaluateAll(marks => marks.map(mark => { const { width, height, x } = mark.getBoundingClientRect(); return [x, width, height]; }));
  const before = await boxes();
  await page.getByRole('textbox', { name: 'Title' }).fill('A new note');
  await page.getByRole('textbox', { name: 'Update notes' }).fill('Something changed.');
  await expect(steps.nth(0)).toHaveAttribute('data-state', 'done');
  await expect.poll(() => drawn(page)).toBe(1);
  await page.getByRole('button', { name: 'Save draft', exact: true }).first().click();
  await expect(steps.nth(1)).toHaveAttribute('data-state', 'done');
  await expect.poll(() => drawn(page)).toBe(2);
  expect(await boxes()).toEqual(before);

  await queue.getByRole('button', { name: kept.title }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(kept.title);
  await expect(steps.nth(1)).toHaveAttribute('data-state', 'done');
  expect(await drawn(page)).toBe(2);
  await expect(page.locator('[data-admin-step-draw], [data-admin-step-land]')).toHaveCount(0);
});

test('with reduced motion a finished step changes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAnnouncements(page);
  await page.getByRole('region', { name: 'Draft queue' }).getByRole('button', { name: 'New draft', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('A new note');
  await page.getByRole('textbox', { name: 'Update notes' }).fill('Something changed.');
  const steps = page.locator('ol:has([data-admin-step-mark]) > li');
  await expect(steps.nth(0)).toHaveAttribute('data-state', 'done');
  await page.waitForTimeout(200);
  expect(await drawn(page)).toBe(0);
});
