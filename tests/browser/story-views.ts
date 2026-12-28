import type { Page } from '@playwright/test';

// Narrow map toolbars collect the two alternate views in the reading menu.
export async function switchFromTerra(page: Page, name: 'Diagram' | 'Full List') {
  const button = page.getByRole('button', { name, exact: true });
  if (!await button.isVisible()) await page.getByRole('button', { name: 'More reading options' }).click();
  await button.click();
}
