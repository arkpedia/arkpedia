import { test, expect } from '@playwright/test';

test('rerun furniture shows dorm preview and collapsible furniture checklist', async ({ page }) => {
  const route = `/events/${encodeURIComponent("[Rerun] The Masses' Travels Rerun")}#furniture`;
  await page.goto(route);
  const panel = page.locator('#event-section-panel-furniture');
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toBeVisible();
  const stage = panel.locator('.event-dorm-stage-3d, .event-dorm-stage').first();
  await expect(stage).toBeVisible();
  const details = panel.locator('details.event-furniture-details').first();
  await expect(details).not.toHaveAttribute('open', '');
  await details.locator('summary').click();
  await expect(details).toHaveAttribute('open', '');
  await expect(panel.getByText('Storage Rack', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('#event-section-tab-furniture').click();
  await expect(page).toHaveURL(/#furniture$/);
  await page.reload();
  await expect(panel).toBeVisible();
});
