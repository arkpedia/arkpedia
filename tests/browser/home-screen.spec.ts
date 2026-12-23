import { expect, test } from '@playwright/test';
import { homePreviewCatalogue } from '../../lib/home/previews';
import { waitForHydration } from './census-routes';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

for (const mode of ['light', 'dark']) {
  test(`Home Screen mixes independent choices and restores a shared preview (${mode})`, async ({ page }) => {
    test.setTimeout(90_000);
    // Keep HTTP caching enabled. Playwright routing disables it, masking early image loads.
    await page.addInitScript(theme => localStorage.setItem('theme', theme), mode);
    await page.goto('/home-screen');
    await waitForHydration(page, 15_000);
    const viewport = page.locator('.event-persona-viewport');
    await expect(viewport).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(viewport).toBeVisible({ timeout: 20_000 });
    const catalogue = homePreviewCatalogue();
    const radio = (value: string) => page.locator(`input[type="radio"][value="${value}"]`);
    const pick = (value: string) => page.locator('label').filter({ has: radio(value) }).click();
    await expect(radio(catalogue.defaultBackgroundId)).toBeChecked();
    await expect(radio(catalogue.defaultThemeId)).toBeChecked();
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(catalogue.backgrounds.length + catalogue.themes.length + 1);

    await pick('bg_siesta_1');
    await expect(radio(catalogue.defaultThemeId)).toBeChecked();
    await pick('tm_hunter_1');
    await expect(radio('bg_siesta_1')).toBeChecked();
    const selection = () => Object.fromEntries(new URL(page.url()).searchParams);
    await expect.poll(selection).toMatchObject({ background: 'bg_siesta_1', theme: 'tm_hunter_1' });
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (url: string) => { document.body.dataset.copiedUrl = url; } },
      });
    });
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-copied-url', page.url());
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(radio('bg_siesta_1')).toBeChecked();
    await expect(radio('tm_hunter_1')).toBeChecked();
    const background = page.locator('.event-scene-background');
    const hud = page.getByRole('region', { name: 'Hunt home screen', exact: true });
    await expect(background).toHaveAttribute('src', /bg_siesta_1\/background\.webp/);
    await expect(hud.getByAltText('Violet Mizutsune Orchid')).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

    const full = page.getByRole('button', { name: 'Full screen', exact: true });
    await full.click();
    const dialog = page.locator('dialog.event-scene-dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('region', { name: 'Hunt home screen' })).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press('Escape');
    await expect(full).toBeFocused();
    await pick('none');
    await expect.poll(selection).toMatchObject({ background: 'bg_siesta_1', theme: 'none' });
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(radio('none')).toBeChecked();
    await expect(background).toBeVisible();
    await expect(page.locator('.event-persona-viewport')).toHaveCount(0);
  });
}
