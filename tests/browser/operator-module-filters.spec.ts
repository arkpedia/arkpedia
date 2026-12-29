import { expect, test, type Page } from '@playwright/test';
import accountMap from '../../data/game-account-map.json';
import { closeFilters, openFilters, seedAccountRecord, waitForHydration } from './census-routes';

test.setTimeout(90_000);

async function waitForRoster(page: Page) {
  await waitForHydration(page, 15_000);
  if (test.info().project.name === 'mobile') {
    await expect(page.locator('.filter-bar-open')).toBeVisible();
    await expect(page.locator('.filter-sheet-inline')).toHaveCount(0);
  }
}

for (const theme of ['dark', 'light']) {
  test(`module filters combine types, intersect rarity and reset (${theme})`, async ({ page }, info) => {
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/operators', { waitUntil: 'domcontentloaded' });
    await waitForRoster(page);
    const trigger = page.getByRole('button', { name: 'Filter by module', exact: true });
    const option = (name: string) => page.getByRole('checkbox', { name, exact: true });
    const selected = () => new URL(page.url()).searchParams.get('module');
    const names = page.locator('.roster-card .op-name');

    await openFilters(page);
    const count = page.locator('.roster-count .filter-chip-count');
    await expect(page.locator('.roster-filter-row .data-link')).toBeVisible();
    await expect(count).toBeVisible();
    if (info.project.name === 'mobile') {
      // Compare edges in one frame, including while the sheet animates in.
      const { row, groups } = await page.locator('.operator-roster-sheet').evaluate(sheet => ({
        row: sheet.querySelector('.roster-filter-row')!.getBoundingClientRect(),
        groups: Array.from(sheet.querySelectorAll('.roster-button-group'), group =>
          Array.from(group.querySelectorAll('button'), button => button.getBoundingClientRect())),
      }));
      expect(groups.map(tiles => tiles.length)).toEqual([6, 8]);
      for (const tiles of groups) {
        expect(new Set(tiles.map(tile => tile.y)).size).toBe(1);
        expect(Math.abs(tiles[0].left - row.x)).toBeLessThan(1);
        expect(Math.abs(tiles.at(-1)!.right - row.x - row.width)).toBeLessThan(1);
      }
    }
    const global = Number(await count.textContent());
    expect(global).toBeGreaterThan(48);
    const cn = page.getByRole('button', { name: 'Show CN', exact: true });
    await cn.click();
    await expect.poll(async () => Number(await count.textContent())).toBeGreaterThan(global);
    await cn.click();
    await expect(count).toHaveText(String(global));
    await trigger.press('Enter');
    await expect(option('Has modules')).toBeFocused();
    await option('Has modules').press('Space');
    await expect.poll(selected).toBe('any');
    await option('IS module').check();
    await option('RA module').check();
    await expect(option('Has modules')).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await closeFilters(page);
    await expect.poll(selected).toBe('is,ra');
    await expect(names).toContainText(['Angelina', 'Eunectes']);
    await expect(names.filter({ hasText: 'Stainless' })).toHaveCount(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRoster(page);
    await expect(names).toContainText(['Angelina', 'Eunectes']);
    if (info.project.name === 'mobile') {
      await page.getByRole('button', { name: 'Remove filter: IS module' }).click();
      await expect.poll(selected).toBe('ra');
      await expect(names.filter({ hasText: 'Angelina' })).toHaveCount(0);
    }
    await openFilters(page);
    await page.getByRole('button', { name: '3-star', exact: true }).click();
    await expect(count).toHaveText('0');
    await closeFilters(page);
    await expect(page.getByRole('heading', { name: 'No operators match' })).toBeVisible();
    await page.locator('main').getByRole('button', { name: 'Reset' }).click();
    await expect(page).toHaveURL(/\/operators$/);
    await expect(names.first()).toBeVisible();
  });

  test(`Show CN includes IS upgrades not yet on Global (${theme})`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/operators?module=is', { waitUntil: 'domcontentloaded' });
    await waitForRoster(page);
    const names = page.locator('.roster-card .op-name');
    const marks: Record<string, string> = accountMap.moduleTypes;
    const global = Object.values(accountMap.chars)
      .filter(op => Object.keys(op.modules).some(id => marks[id]?.startsWith('isw-')))
      .map(op => op.name).sort();
    await expect.poll(async () => (await names.allTextContents()).sort()).toEqual(global);
    await openFilters(page);
    const cn = page.getByRole('button', { name: 'Show CN', exact: true });
    await cn.click();
    await expect(names).toContainText(['Angelina', 'Fiammetta', 'Horn']);
    await cn.click();
    await closeFilters(page);
    await expect.poll(async () => (await names.allTextContents()).sort()).toEqual(global);
  });

  test(`one ownership button cycles through the filtered counts (${theme})`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/operators?module=delta', { waitUntil: 'domcontentloaded' });
    await seedAccountRecord(page, {
      version: 1, server: 'en', importedAt: '2026-10-01T12:00:00.000Z', doctor: null,
      operators: ['Ifrit', 'Ebenholz', 'Aak'], skins: [], cleared: [],
    });
    await waitForRoster(page);
    const names = page.locator('.roster-card .op-name');
    await expect(names).toContainText(['Ebenholz', 'Ifrit']);
    await expect.poll(() => names.count()).toBeLessThan(48);
    const all = await names.allTextContents();

    const cycle = page.locator('.roster-ownership');
    await openFilters(page);
    await expect(cycle).toHaveAccessibleName(`All ${all.length}. Show Owned`);
    await cycle.scrollIntoViewIfNeeded();
    const before = await cycle.boundingBox();
    const cn = (await page.getByRole('button', { name: 'Show CN', exact: true }).boundingBox())!;
    if (test.info().project.name === 'mobile') {
      expect(before).toMatchObject({ y: cn.y, width: cn.width });
    } else {
      const rarity = (await page.locator('.roster-rarity-class-row > :first-child').boundingBox())!;
      const classes = (await page.locator('.roster-class-toggles').boundingBox())!;
      expect(classes.x - rarity.x - rarity.width).toBeCloseTo(20);
    }
    expect(before!.x - cn.x - cn.width).toBeCloseTo(8);
    await cycle.click();
    await expect(cycle).toHaveAccessibleName('Owned 2. Show Not owned');
    await expect(names).toHaveText(['Ebenholz', 'Ifrit']);
    await cycle.press('Space');
    await expect(cycle).toHaveAccessibleName(`Not owned ${all.length - 2}. Show All`);
    expect(await cycle.boundingBox()).toEqual(before);
    await expect(names).toHaveText(all.filter(name => name !== 'Ifrit' && name !== 'Ebenholz'));
    await cycle.press('Enter');
    await expect(cycle).toHaveAccessibleName(`All ${all.length}. Show Owned`);
    await expect(names).toHaveText(all);
    await page.getByRole('button', { name: '3-star', exact: true }).click();
    await cycle.click();
    await expect(cycle).toHaveAccessibleName('Owned 0. Show Not owned');
    await cycle.click();
    await expect(cycle).toHaveAccessibleName('Not owned 0. Show All');
    await cycle.click();
    await expect(cycle).toHaveAccessibleName('All 0. Show Owned');
  });
}

test('opening a card before the search debounce keeps the latest filter on Back', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/operators?module=ra', { waitUntil: 'domcontentloaded' });
  await waitForRoster(page);
  const aak = page.locator('a.roster-card[href="/operators/Aak"]');
  await expect(page.locator('a.roster-card[href="/operators/Eunectes"]')).toBeVisible();
  await expect(aak).toHaveCount(0);
  // Freeze the debounce itself. Waiting for the URL before opening the card would hide the bug.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.getByRole('searchbox', { name: 'Search operators' }).fill('Aak');
  await openFilters(page);
  await page.getByRole('button', { name: 'Filter by module' }).click();
  await page.getByRole('checkbox', { name: 'Has modules' }).check();
  await page.keyboard.press('Escape');
  await closeFilters(page);
  await aak.click();
  await expect(page).toHaveURL(/\/operators\/Aak$/);
  await page.clock.resume();
  await page.goBack();
  await expect(aak).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(params.get('module')).toBe('any');
  expect(params.get('q')).toBe('Aak');
});

test('opening a search result immediately keeps search, ownership, modules and sort on both return paths', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/operators?module=delta&owned=owned&sort=releaseDate', { waitUntil: 'domcontentloaded' });
  await seedAccountRecord(page, {
    version: 1, server: 'en', importedAt: '2026-10-01T12:00:00.000Z', doctor: null,
    operators: ['Logos', 'Ifrit'], skins: [], cleared: [],
  });
  await waitForRoster(page);
  const names = page.locator('.roster-card .op-name');
  await expect(names).toHaveText(['Logos', 'Ifrit']);
  const search = page.getByRole('searchbox', { name: 'Search operators' });
  const logos = page.locator('a.roster-card[href="/operators/Logos"]');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await search.fill('Logos');
  await logos.click();
  await expect(page).toHaveURL(/\/operators\/Logos$/);
  await page.clock.resume();
  await page.goBack();
  const verify = async () => {
    await expect(search).toHaveValue('Logos');
    await expect(names).toHaveText(['Logos']);
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
      module: 'delta', owned: 'owned', sort: 'releaseDate', q: 'Logos',
    });
  };
  await verify();
  await logos.click();
  await page.getByRole('link', { name: 'Operator roster', exact: true }).click();
  await verify();
});
