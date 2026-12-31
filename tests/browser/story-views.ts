import type { Page } from '@playwright/test';

// These siteHeaderOnly workspaces use the full viewport below the site header.
export const STORY_WORKSPACES = ['/story', '/story/read', '/story/people', '/manga'];

// Full-size neighboring tiles and moving holograms need the normal device
// budget. Four-core runners otherwise exercise the shared sheet fallback.
export function standardTerraDevice() {
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
  Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
  Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', saveData: false } });
}

// Narrow map toolbars collect the two alternate views in the reading menu.
export async function switchFromTerra(page: Page, name: 'Diagram' | 'Full List') {
  const button = page.getByRole('button', { name, exact: true });
  if (!await button.isVisible()) await page.getByRole('button', { name: 'More reading options' }).click();
  await button.click();
}
