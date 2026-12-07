import { expect, type Page } from '@playwright/test';

/** Opens `/dashboard/campaigns` at `query` the way a signed-in editor arrives: by a
 *  client-side route change from a public page, so the stubbed page data answers it. */
export async function openAdmin(page: Page, query: string, from = '/game-modes') {
  await page.goto(from);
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
