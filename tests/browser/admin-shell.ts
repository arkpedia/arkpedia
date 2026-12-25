import { expect, type Page } from '@playwright/test';
import { waitForHydration } from './census-routes';

/** Opens `/dashboard/campaigns` at `query` the way a signed-in editor arrives: by a
 *  client-side route change from a public page, so the stubbed page data answers it. */
export async function openAdmin(page: Page, query: string, from = '/game-modes') {
  await page.goto(from);
  // Pushing before the public page hydrates can render Admin against its HTML.
  await waitForHydration(page, 15_000);
  await pushAdmin(page, query);
}

export const pushAdmin = (page: Page, query: string) => page.evaluate(url => (window as unknown as {
  next: { router: { push: (path: string) => Promise<void> } };
}).next.router.push(url), `/dashboard/campaigns${query}`);

/** Picks a view from Admin's sidebar, or from its Sections drawer where the sidebar is
 *  folded away (a phone). */
export async function pickAdminView(page: Page, name: string) {
  const drawer = page.getByRole('button', { name: 'Sections', exact: true });
  if (await drawer.isVisible()) await drawer.click();
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name, exact: true }).click();
  await expectAdminView(page, name);
}

/** The view the sidebar and the top bar name as open, with one panel on screen. */
export async function expectAdminView(page: Page, name: string) {
  await expect(page.locator('#admin-workspace aside a[aria-current="page"]')).toHaveText(name);
  await expect(page.locator('[data-admin-current]')).toHaveText(name);
  await expect(page.locator('[data-admin-view]:visible')).toHaveCount(1);
}

/** What Admin has announced this session, newest first. The bell's list is read rather than
 *  the toast: a toast leaves on a timer, which a fake clock runs past. */
export const adminNotices = (page: Page) => page.evaluate(() =>
  (JSON.parse(sessionStorage.getItem('arkpedia-admin-notices') ?? '[]') as { title: string }[]).map(row => row.title));
