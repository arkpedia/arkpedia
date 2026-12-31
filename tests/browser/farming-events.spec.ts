import { expect, test } from '@playwright/test';

test('event farming keeps distant stages searchable and links to the matching drops', async ({ page }) => {
  // The schedule has Act or Die in January and Ato in February. Both should
  // be discoverable from December, even with a different event coming first.
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.parse('2026-12-12T11:00:00Z'),
    }));
  });
  await page.goto('/farming');
  await page.getByRole('tab', { name: 'Event stages' }).click();
  const search = page.getByLabel('Material, event or stage', { exact: true });
  await search.fill('AT-6');
  const first = page.locator('.farming-opportunities').first();
  await expect(first.locator('dt')).toHaveText('Orirock Cluster');
  await expect(first.getByRole('link').first()).toContainText('Ato');
  await search.fill('no such material');
  await expect(page.getByText('No matching stages.')).toBeVisible();
  await search.fill('AD-6');
  await expect(first.locator('dt')).toHaveText('Integrated Device');
  await expect(page).toHaveURL(/q=AD-6/);
  await first.getByRole('link', { name: /Act or Die/ }).click();
  await expect(page).toHaveURL(/#stages$/);
  const panel = page.locator('#event-section-panel-stages');
  await expect(page.locator('#event-section-tab-stages')).toHaveText('Materials');
  await expect(panel.getByRole('heading', { name: 'Materials', exact: true })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Integrated Device' })).toBeVisible();
  await expect(panel.locator('dt').filter({ hasText: 'AD-6' })).toHaveCount(1);
  await expect.poll(() => panel.evaluate(el =>
    el.getBoundingClientRect().top - document.querySelector('.event-detail-sticky-nav')!.getBoundingClientRect().bottom,
  )).toBeGreaterThanOrEqual(0);
  await page.goBack();
  await expect(search).toHaveValue('AD-6');
});
