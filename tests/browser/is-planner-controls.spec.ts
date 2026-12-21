import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name });
const go = async (page: Page, season: number) => {
  await page.goto('/game-modes/is?season=' + season);
  await expect(button(page, new RegExp('IS' + season + ' ·'))).toHaveAttribute('aria-pressed', 'true');
};

test('IS6 settings search by effect, preserve choices and clear only the current section', async ({ page }) => {
  await go(page, 6);
  await button(page, 'Run settings').click();
  const search = page.getByRole('searchbox', { name: 'Search by name or effect' });
  await tab(page, /Hours of Sui/).click();
  await search.fill('DP Cost +2');
  await button(page, /Ssu-Nung · Dim/).click();
  await tab(page, /Tongbao/).click();
  await search.fill('extra +35%');
  await button(page, /Risk-Southern Mounts/).click();
  await search.fill('Bal-Wood to Fire');
  await expect(button(page, /Bal-Wood to Fire/)).toContainText('Partly calculated');
  await search.press('Enter');
  await search.fill('Bal-Cold');
  await expect(button(page, /Bal-Cold/)).toContainText('Reference only');
  await button(page, /Selected · 2/).click();
  await expect(search).toHaveValue('');
  await expect(button(page, /Risk-Southern Mounts/)).toHaveAttribute('aria-pressed', 'true');
  await button(page, /Bal-Wood to Fire/).click();
  await expect(button(page, /Bal-Wood to Fire/)).toHaveCount(0);
  await button(page, 'Clear all').click();
  await expect(button(page, /Risk-Southern Mounts/)).toHaveAttribute('aria-pressed', 'false');
  await tab(page, /Hours of Sui/).click();
  await expect(button(page, /Ssu-Nung · Dim/)).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, /Ssu-Nung · Clear/)).toHaveCount(0);
  await button(page, /Ssu-Nung · Awakened/).click();
  await expect(button(page, /Ssu-Nung · Dim/)).toHaveAttribute('aria-pressed', 'false');
  const dialog = page.getByRole('dialog');
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await button(page, 'Done').click();
  await expect(button(page, 'Run settings')).toBeFocused();
});

test('Play cards, starting squads, Light levels and ingot status are clear in light mode', async ({ page }) => {
  await go(page, 2);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await button(page, 'Run settings').click();
  const search = page.getByRole('searchbox', { name: 'Search by name or effect' });
  await search.fill('Spearhead');
  await button(page, /Spearhead Squad/).click();
  await tab(page, /Play/).click();
  await search.fill('Frost Buck');
  await button(page, /^'Frost Buck/).click();
  await expect(button(page, /^'Frost Buck/)).toContainText('Calculated');
  await page.keyboard.press('Escape');
  await button(page, 'Artifacts').click();
  await search.fill('Golden Chalice');
  await button(page, /Golden Chalice/).click();
  await expect(button(page, /Golden Chalice/)).toContainText('Needs ingot count');
  await page.getByRole('spinbutton', { name: 'Ingots' }).fill('25');
  await expect(button(page, /Golden Chalice/)).toContainText('Calculated');
  await button(page, 'Done').click();
  await button(page, /IS3 · Mizuki/).click();
  await button(page, 'Run settings').click();
  await tab(page, /Light/).click();
  await button(page, /Extinguished/).click();
  await button(page, /Dim · 1–49/).click();
  await expect(button(page, /Extinguished/)).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, /Dim · 1–49/)).toHaveAttribute('aria-pressed', 'true');
});

test('IS4 alternate fights require Braving Nature 12 without leaving archive or changing the run', async ({ page }) => {
  await go(page, 4);
  await button(page, 'Archive').click();
  const search = page.getByRole('searchbox', { name: 'Search by name or effect' });
  await search.fill('Ice-Cold');
  const fight = button(page, /Ice-Cold Image/);
  await expect(fight).toBeDisabled();
  await expect(fight).toContainText('Requires Braving Nature 12');
  await fight.click({ force: true });
  await expect(search).toHaveValue('Ice-Cold');
  await button(page, /Back to run/).click();
  const difficulty = page.getByRole('combobox', { name: 'Difficulty', exact: true });
  await expect(difficulty).toContainText('0');
  await difficulty.click();
  await page.getByRole('option', { name: 'Braving Nature 12', exact: true }).click();
  await button(page, 'Archive').click();
  await search.fill('Ice-Cold');
  await fight.click();
  await expect(page.getByRole('heading', { name: 'Ice-Cold Image' })).toBeVisible();
});

test('a phone pins only the floor row under the site header', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phones only');
  await go(page, 6);
  const floors = page.getByRole('group', { name: 'Floor' });
  await page.getByRole('heading', { name: 'Operator team' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 200));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(400);
  const navBottom = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')));
  expect(navBottom).toBeGreaterThan(0);
  await expect.poll(async () => Math.round((await floors.boundingBox())!.y)).toBeLessThanOrEqual(Math.ceil(navBottom) + 1);
  await expect(button(page, 'Run settings')).not.toBeInViewport();
  const { height } = (await floors.boundingBox())!;
  expect(navBottom + height).toBeLessThan(page.viewportSize()!.height * 0.16);
});
