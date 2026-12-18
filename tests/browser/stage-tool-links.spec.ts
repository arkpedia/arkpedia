import { expect, test } from '@playwright/test';

const stage = 'isw-no_level_obt_roguelike_ro5_level_rogue5_1-1';
const variant = 'isw-no_level_obt_roguelike_ro5_dlc1_level_rogue5_1-1_dlc1';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed: ['is'], refreshAfterMs: 60_000 } }));
});

test('Battleplan cards open the first playable map, retaining plain details for unavailable maps', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1366, height: 840 });
  await page.goto('/stages/content/crisis_v2_season_1_1');
  await expect(page.locator('.stage-card[href="/stages/browse?s=level_crisis_v2_01-06"]')).toBeVisible();
  await page.locator('.stage-card[href$="map=crisis_v2_01-04_b#ccb-stage"]').click();
  await expect(page).toHaveURL(/\/game-modes\/ccb\?season=crisis_v2_season_2_1&map=crisis_v2_01-04_b#ccb-stage/);
  await expect(page.getByRole('heading', { name: 'Research Base Quarantine Zone' })).toBeInViewport();
  await expect(page.locator('[data-ccb-stage-pane]')).toBeInViewport();
  const stageLink = page.locator('a[href="#ccb-stage"]');
  const enemiesLink = page.locator('a[href="#ccb-enemies"]');
  await expect(stageLink).toHaveAttribute('aria-current', 'location');
  await enemiesLink.click();
  await expect(enemiesLink).toHaveAttribute('aria-current', 'location');
  await stageLink.click();
  await expect(stageLink).toHaveAttribute('aria-current', 'location');
  for (const id of ['ccb-squad', 'ccb-guides', 'ccb-squad']) {
    const link = page.locator(`a[href="#${id}"]`);
    await link.click();
    await expect(page.locator(`#${id}`)).toBeInViewport();
    await expect(link).toHaveAttribute('aria-current', 'location');
  }
  await page.locator('#ccb-stage').evaluate(stage => stage.scrollIntoView());
  await expect(stageLink).toHaveAttribute('aria-current', 'location');
});

test('IS stage search opens its planner and Stage details still opens the browser', async ({ page }) => {
  await page.goto('/stages/all');
  await page.locator('.stage-mode-search input').fill('Whack-A-Mus');
  await page.locator(`.stage-row[href="/game-modes/is?season=6&stage=${stage}"]`).click();
  await expect(page.getByRole('heading', { name: 'Whack-A-Mus' })).toBeVisible({ timeout: 20000 });
  await page.locator(`a[href="/stages/browse?s=${stage}"]`).click();
  await expect(page).toHaveURL(`/stages/browse?s=${stage}`);
  await expect(page.locator(`.stage-row[href$="stage=${stage}"]`)).toBeAttached();
  await page.locator(`.tab[href$="stage=${variant}"]`).click();
  await expect(page.locator(`a[href="/stages/browse?s=${variant}"]`)).toBeVisible();
});

test('the site search stage results use the same destination', async ({ page }) => {
  await page.goto('/search?s=Whack-A');
  await expect(page.locator(`.site-search-page-row[href="/game-modes/is?season=6&stage=${stage}"]`)).toBeVisible();
});

test('search can change Battleplan maps without leaving the tool', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/game-modes/ccb?season=crisis_v2_season_3_1&map=crisis_v2_03-02#ccb-stage');
  await expect(page.getByRole('heading', { name: 'Path of Dust' })).toBeInViewport();
  await page.getByRole('button', { name: 'Search Arkpedia' }).click();
  await page.getByRole('combobox', { name: 'Search Arkpedia' }).fill('CCB#1-4');
  await page.getByRole('option').filter({ hasText: 'CCB#1-4' }).first().click();
  await expect(page.getByRole('heading', { name: 'Research Base Quarantine Zone' })).toBeInViewport();
  await expect(page.locator('[data-ccb-stage-pane]')).toBeInViewport();
  await expect(page.locator('a[href="#ccb-stage"]')).toHaveAttribute('aria-current', 'location');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Path of Dust' })).toBeInViewport();
});

test('enemy appearances point at their IS stage', async ({ page }) => {
  await page.goto('/enemies?e=arrogance_embodied');
  await page.getByRole('tab', { name: 'Stages', exact: true }).click();
  await expect(page.locator('.enemy-appear-stage-code[href="/game-modes/is?season=6&stage=isw-df_level_obt_roguelike_ro5_level_rogue5_b-9-a"]')).toBeVisible();
});
