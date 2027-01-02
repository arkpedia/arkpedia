import type { Page } from '@playwright/test';

/** Opt into browsing the full script, including lines the reader hasn't reached. */
export async function showFullScript(page:Page) {
  await page.getByRole('button', { name:'Reading settings', exact:true }).click();
  const dialog = page.getByRole('dialog', { name:'Reading settings' });
  const summary = dialog.getByText('Script view', { exact:true });
  const toggle = dialog.getByRole('checkbox', { name:'Show full script in story order' });
  if (!await toggle.isVisible()) await summary.click();
  await toggle.check();
  await page.keyboard.press('Escape');
}
