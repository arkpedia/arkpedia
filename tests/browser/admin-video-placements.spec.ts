import { test, expect } from '@playwright/test';
import { createVideoPlacementsDemo } from '../../components/dashboard/videoPlacementsDemo';
import { adminNotices } from './admin-shell';

for (const theme of ['dark', 'light']) {
  test('edit and move a video to an exact seasonal placement (' + theme + ')', async ({ page, isMobile }) => {
    if (isMobile && theme === 'light') await page.setViewportSize({ width: 320, height: 640 });
    const demo = createVideoPlacementsDemo();
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.route('**/_next/data/**/dashboard/campaigns.json*', route =>
      route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
    await page.route('**/api/dashboard/videos*', async route => {
      const request = route.request();
      const result = demo(new URL(request.url()), { method: request.method(), body: request.postData() });
      await route.fulfill({ status: result.status, json: await result.json() });
    });
    await page.route('https://www.youtube.com/oembed*', route =>
      route.fulfill({ json: { title: 'Stage walkthrough', author_name: 'Guide creator' } }));
    await page.goto('/polls');
    await expect(page.getByRole('heading', { name: 'Pull or Skip' })).toBeVisible();
    await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
      .next.router.push('/dashboard/campaigns?tab=videos'));

    const panel = page.getByRole('region', { name: 'Video placements', exact: true });
    const dialog = page.getByRole('dialog');
    await expect(panel.getByRole('link', { name: /The Era of Casters/ })).toBeVisible();
    // A thumbnail and reorder actions must leave room for the title, even on a narrow phone.
    const row = panel.getByRole('listitem').filter({ hasText: 'The Era of Casters' });
    await expect(row.locator('img')).toHaveAttribute('src', /zr5CyrJvnq8/);
    expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await row.getByRole('link').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(80);
    await panel.getByRole('button', { name: 'Add video' }).click();
    await expect(dialog.getByLabel('YouTube URL')).toBeFocused();
    await dialog.getByLabel('YouTube URL').fill('https://youtu.be/jNQXAC9IVRw?t=1m30s');
    await expect(dialog.getByLabel('Title', { exact: true })).toHaveValue('Stage walkthrough');
    await expect(dialog.getByLabel('Creator')).toHaveValue('Guide creator');
    await dialog.getByLabel('Title', { exact: true }).fill('Seasonal guide');
    await dialog.getByRole('button', { name: 'Save video' }).click();
    await expect(panel.getByRole('link', { name: /Seasonal guide/ })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=jNQXAC9IVRw&t=90s');

    await panel.getByRole('button', { name: 'Edit Seasonal guide' }).click();
    await expect(dialog.getByLabel('YouTube URL')).toHaveJSProperty('readOnly', true);
    await dialog.getByLabel('Title', { exact: true }).fill('Revised guide');
    await dialog.getByRole('button', { name: 'Save video' }).click();
    await expect(panel.getByRole('link', { name: /Revised guide/ })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=jNQXAC9IVRw&t=90s');
    await expect(panel.getByRole('link', { name: /Seasonal guide/ })).toHaveCount(0);

    await panel.getByRole('button', { name: 'Edit Revised guide' }).click();
    await dialog.getByRole('button', { name: 'Change placement' }).click();
    await dialog.getByRole('combobox', { name: 'Destination section' }).click();
    await page.getByRole('listbox', { name: 'Destination section' }).getByRole('option', { name: 'Contingency Contract', exact: true }).click();
    const destination = dialog.getByRole('combobox', { name: 'Destination', exact: true });
    await destination.fill('#4 Federal Prison');
    await expect(dialog.getByRole('option', { name: 'CCB #4 · Federal Prison' })).toBeVisible();
    await destination.press('ArrowDown');
    await destination.press('Enter');
    await dialog.getByRole('combobox', { name: 'Category' }).click();
    await page.getByRole('listbox', { name: 'Category' }).getByRole('option', { name: 'Guide', exact: true }).click();
    await dialog.getByRole('button', { name: 'Move video' }).click();
    await expect(panel.getByRole('heading', { name: 'CCB #4 · Federal Prison' })).toBeVisible();
    await expect(panel.getByRole('link', { name: /Revised guide/ })).toBeVisible();

    await panel.getByRole('button', { name: 'Edit Revised guide' }).click();
    await dialog.getByRole('button', { name: 'Remove from placement' }).click();
    await page.getByRole('button', { name: 'Remove video' }).click();
    await expect(panel.getByRole('link', { name: /Revised guide/ })).toHaveCount(0);
    await panel.getByRole('checkbox', { name: /Show removed/ }).check();
    await panel.getByRole('button', { name: 'Restore Revised guide' }).click();
    await expect(dialog.getByLabel('YouTube URL')).toHaveJSProperty('readOnly', true);
    await dialog.getByRole('button', { name: 'Restore video' }).click();
    await expect(panel.getByRole('button', { name: 'Edit Revised guide' })).toBeVisible();
    await expect(panel.getByRole('listitem').filter({ hasText: 'Revised guide' }).getByText('Edited', { exact: true })).toBeVisible();
    expect(await adminNotices(page)).toEqual(['Video restored', 'Video removed', 'Video moved to CCB #4 · Federal Prison', 'Video saved', 'Video saved']);

    const placement = panel.getByRole('combobox', { name: 'Placement', exact: true });
    await placement.fill('#1 Federal Prison');
    await placement.press('ArrowDown');
    await placement.press('Enter');
    await expect(panel.getByRole('link', { name: /Federal Prison 200 Score/ })).toBeVisible();
    await placement.click();
    await panel.getByRole('option', { name: 'CCB #1 · Federal Prison' }).click();
    await expect(panel.getByRole('link', { name: /Federal Prison 200 Score/ })).toBeVisible();
    await expect(panel.getByRole('link', { name: /Revised guide/ })).toHaveCount(0);

    await panel.getByRole('combobox', { name: 'Placement section' }).click();
    await page.getByRole('listbox', { name: 'Placement section' }).getByRole('option', { name: 'YouTube / Community', exact: true }).click();
    await expect(panel.getByRole('link', { name: /The Era of Casters/ })).toBeVisible();
    await expect(panel.getByRole('link', { name: /Revised guide/ })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Add video' }).click();
    await dialog.getByLabel('YouTube URL').fill('zr5CyrJvnq8');
    await expect(dialog.getByLabel('Title', { exact: true })).toHaveValue('Stage walkthrough');
    await dialog.getByRole('button', { name: 'Save video' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(/already exists/);
    await dialog.getByRole('button', { name: 'Discard edits and reload' }).click();
    await expect(panel.getByRole('link', { name: /The Era of Casters/ })).toBeVisible();
    // A save the server refused announces nothing.
    expect(await adminNotices(page)).toHaveLength(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}
