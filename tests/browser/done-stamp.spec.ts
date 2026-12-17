import { expect, test, type Page } from '@playwright/test';
import { readOnly } from './census-routes';

/* The stamp a finished plan or list earns (components/ui/DoneStamp): it lands once, on the
   reader's own edit, and is drawn still on a load, a tab and a filter. */

test.use({ reducedMotion: 'no-preference' });

declare global { interface Window { stampLandings: number } }

/** Seeds this browser's storage once, and counts every landing from the first paint on. */
async function start(page: Page, url: string, seed: Record<string, unknown>) {
  await readOnly(page);
  await page.addInitScript((seed) => {
    if (!sessionStorage.getItem('seeded')) {
      for (const key in seed) localStorage.setItem(key, JSON.stringify(seed[key]));
      sessionStorage.setItem('seeded', '1');
    }
    window.stampLandings = 0;
    document.addEventListener('animationstart', (event) => { if ((event.target as Element).matches('.done-stamp')) window.stampLandings += 1; });
  }, seed);
  await page.goto(url);
}
const stamp = (page: Page) => page.locator('.done-stamp');
const landings = (page: Page) => page.evaluate(() => window.stampLandings);

const goal = { elite: 0, level: 20, skillLevel: 1, masteryTargets: {}, moduleStageTargets: {}, startingElite: 0, startingLevel: 1, startingSkillLevel: 1, startingMasteryLevels: {}, startingModuleStages: {} };
const plannerState = { selectedNames: ['Exusiai'], builderStates: { Exusiai: goal } };

test('a plan the saved depot covers is stamped still, and the stock that covers one lands it', async ({ page }) => {
  await start(page, '/operator-planner', { plannerState, plannerDepot: { 'Strategic Battle Record': 900, LMD: 9_000_000 } });
  await expect(stamp(page)).toHaveText('Covered');
  expect(await landings(page)).toBe(0);

  await page.evaluate(() => localStorage.setItem('plannerDepot', JSON.stringify({ 'Strategic Battle Record': 900 })));
  await page.reload();
  await page.getByRole('tab', { name: 'Experimental', exact: true }).click();
  await page.getByRole('button', { name: 'Open depot', exact: true }).click();
  await expect(stamp(page)).toHaveCount(0);
  const stock = page.locator('input[aria-label="LMD"]').first();
  await stock.evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - innerHeight / 2, behavior: 'instant' }));
  const top = () => stock.evaluate((node) => node.getBoundingClientRect().top);
  const held = await top();
  await stock.fill('9000000');
  await expect(stamp(page)).toBeVisible();
  // The list above collapses to one line; the field the reader is typing in stays put.
  expect(Math.abs(await top() - held)).toBeLessThanOrEqual(1);
  await expect.poll(() => landings(page)).toBe(1);
  await page.getByRole('tab', { name: 'Simple', exact: true }).click();
  await expect(stamp(page)).toBeVisible();
  expect(await landings(page)).toBe(1);
});

test('All claimed, the first press after a filter, lands the stamp and leaves the page its length', async ({ page }) => {
  await start(page, '/reward-tracker', {});
  const list = page.locator('.pulls-past-page');
  // Nothing is claimed, so Unclaimed lists the same rows as All and the list's size does not change.
  await list.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name: 'Unclaimed', exact: true }).click();
  const all = list.getByRole('button', { name: 'All claimed', exact: true });
  await all.evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - 120, behavior: 'instant' }));
  const place = () => all.evaluate((node) => [document.documentElement.scrollHeight, Math.round(window.scrollY), Math.round(node.getBoundingClientRect().top)]);
  const before = await place();
  await all.click();
  await expect(stamp(page)).toHaveText('Claimed');
  expect(await place()).toEqual(before);
});

test('claiming the last reward lands the stamp without moving the list, and a filter, a tab or a load shows it still', async ({ page }) => {
  await start(page, '/reward-tracker', {});
  const list = page.locator('.pulls-past-page');
  const filter = list.getByRole('group', { name: 'Show', exact: true });
  const open = async () => {
    await page.getByRole('tab', { name: 'Annihilation', exact: true }).click();
    await filter.getByRole('button', { name: 'Unclaimed', exact: true }).click();
  };
  await open();
  const boxes = list.locator('.pulls-past-list input[type="checkbox"]');
  await expect(boxes.first()).toBeVisible();
  await expect(stamp(page)).toHaveCount(0);
  const size = () => page.evaluate(() => [document.documentElement.scrollHeight, Math.round(window.scrollY)]);
  while (await boxes.count() > 1) await boxes.first().click();
  await boxes.first().scrollIntoViewIfNeeded();
  const before = await size();
  await boxes.first().click();
  await expect(stamp(page)).toHaveText('Claimed');
  expect(await size()).toEqual(before);
  await expect.poll(() => landings(page)).toBe(1);

  await page.getByRole('tab', { name: 'Events', exact: true }).click();
  await page.getByRole('tab', { name: 'Annihilation', exact: true }).click();
  await filter.getByRole('button', { name: 'All', exact: true }).click();
  await filter.getByRole('button', { name: 'Unclaimed', exact: true }).click();
  await expect(stamp(page)).toBeVisible();
  expect(await landings(page)).toBe(1);

  await page.reload();
  await open();
  await expect(stamp(page)).toBeVisible();
  expect(await landings(page)).toBe(0);
});
