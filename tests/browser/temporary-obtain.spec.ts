import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unpackPageProps, type PackedPage } from '../../lib/content/pageRows';
import type { RosterOperator } from '../../lib/operators/rosterSort';
import { temporarySearchEntry, type TemporaryIdentity, type TemporaryRosterRow } from '../../lib/operators/temporaryOperators';
import { closeFilters, fixturePageProps, openFilters, waitForHydration } from './census-routes';
import { censusWidth } from './layout-checks';
import { setTheme } from './overlay-checks';

test.setTimeout(120_000);

// The browser pin predates temporary-operators.json and the Global IS7 debut.
// Supply those forms and Mechanist's confirmed release on older snapshots.
// Keep the pin's real obtain methods and leave current builds unmodified.
const needsForms = !existsSync('data/temporary-operators.json');
test.beforeEach(async ({ page }) => {
  if (!needsForms) return;
  const forms: TemporaryIdentity[] = [
    { id: 'char_508_aguard', name: 'Sharp', rarity: 5, profession: 'Guard', branch: 'Dreadnought', group: 'elite', mode: 'Integrated Strategies' },
    { id: 'char_509_acast', name: 'Pith', rarity: 5, profession: 'Caster', branch: 'Splash Caster', group: 'elite', mode: 'Integrated Strategies' },
    { id: 'char_615_acspec', name: 'Misery', rarity: 6, profession: 'Specialist', branch: 'Executor', group: 'elite', mode: 'Stronghold Protocol' },
    { id: 'char_610_acfend', name: 'Mechanist', rarity: 6, profession: 'Defender', branch: 'Protector', group: 'elite', mode: 'Stronghold Protocol' },
    { id: 'char_614_acsupo', name: 'Raidian', rarity: 6, profession: 'Supporter', branch: 'Decel Binder', group: 'elite', mode: 'Stronghold Protocol' },
  ];
  type Roster = { operators: RosterOperator[]; temporaryOperators: TemporaryRosterRow[] };
  await fixturePageProps<Roster | PackedPage>(page, '/operators', wire => {
    const props = unpackPageProps<Roster>(wire);
    const mechanist = props.operators.find(op => op.name === 'Mechanist');
    if (mechanist?.isFuture) Object.assign(mechanist, { isFuture: false, releaseAt: '2026-12-23T12:30:00.000Z' });
    props.temporaryOperators = forms.map(form => ({ ...form, max: { hp: 1, atk: 1, def: 1, res: 0, dp: 1, block: 1, redeploy: 1, interval: 1 } }));
    Object.assign(wire, props, { __rowFields: [] });
  });
  await page.route('**/operator-search.json', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), temporary: forms } });
  });
  await page.route('**/site-search.json', async route => {
    const response = await route.fetch();
    const index = await response.json();
    index.entries.push(...forms.map(temporarySearchEntry));
    await route.fulfill({ response, json: index });
  });
});

for (const theme of ['dark', 'light'] as const) {
  test(`Temporary is an Obtain method alongside Welfare (${theme})`, async ({ page }) => {
    await censusWidth(page);
    await page.goto('/operators', { waitUntil: 'domcontentloaded' });
    await waitForHydration(page, 15_000);
    await setTheme(page, theme);
    const temporary = page.getByRole('region', { name: 'Temporary operators' });
    const obtain = page.getByRole('button', { name: 'Filter by how obtained' });
    const checkbox = (name: string) => page.getByRole('checkbox', { name, exact: true });
    await openFilters(page);
    await expect(page.getByRole('button', { name: 'Temporary', exact: true })).toHaveCount(0);
    await obtain.press('Enter');
    await checkbox('Temporary').check();
    await page.keyboard.press('Escape');
    await expect(obtain).toBeFocused();
    await closeFilters(page);
    await expect(page).toHaveURL(/[?&]obtain=temporary/);
    await expect(temporary.locator('a[href="/operators/Sharp"]')).toBeVisible();
    await expect(temporary.locator('a[href*="Mechanist"], a[href*="Raidian"]')).toHaveCount(0);

    await openFilters(page);
    await expect(page.locator('.roster-count .filter-chip-count')).toHaveText(String(await temporary.locator('a.roster-card').count()));
    await obtain.click();
    await checkbox('Welfare').check();
    await expect(checkbox('Temporary')).toBeChecked();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Banner type or welfare source' }).click();
    await checkbox('IS, RA, Main Story').check();
    await page.keyboard.press('Escape');
    await closeFilters(page);
    await expect.poll(() => new URL(page.url()).searchParams.get('obtain-type')).toBe('welfare:IS, RA, Main Story');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(temporary).toBeVisible();
    for (const name of ['Shalem', 'Highmore', 'Valarqvin', 'Tin Man', 'Raidian', 'Mechanist']) {
      await expect(page.locator(`main a.roster-card[href="/operators/${encodeURIComponent(name)}"] .roster-obtain-note`)).toBeVisible();
    }
    await expect(temporary.locator('a[href*="Mechanist"], a[href*="Raidian"]')).toHaveCount(0);
    await openFilters(page);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await closeFilters(page);
    await expect(page).toHaveURL(/\/operators$/);
    await expect(temporary).toHaveCount(0);
  });
}

test('collectible operators lead overlapping searches on the roster, in the jump field and across the site', async ({ page }) => {
  await page.route('**/api/search-feeds', route => route.fulfill({ json: { entries: [] } }));
  await page.goto('/operators?q=Pi', { waitUntil: 'domcontentloaded' });
  const roster = page.locator('main a.roster-card');
  await expect(roster.first()).toHaveAttribute('href', '/operators/Pinecone');
  await expect(roster.filter({ hasText: 'Pith' }).first()).toBeVisible();
  await roster.first().click();
  const jump = page.getByRole('combobox', { name: 'Search operators' });
  await jump.fill('Mis');
  const suggestions = page.getByRole('option');
  await expect(suggestions.first()).toContainText(/Miss\.Christine|Misumi Uika/);
  await expect(suggestions.filter({ hasText: 'Misery' })).toHaveCount(1);
  await jump.fill('Sharp');
  await expect(suggestions.first()).toContainText('Fang the Fire-Sharpened');
  await expect(suggestions.nth(1)).toContainText(/^Sharp/);
  await jump.fill('IS Sharp');
  await expect(suggestions).toHaveCount(1);
  await expect(suggestions.first()).toContainText('Sharp · Integrated Strategies');
  await jump.press('Escape');
  await page.getByRole('button', { name: 'Search Arkpedia' }).click();
  const field = page.getByRole('combobox', { name: 'Search Arkpedia' });
  await field.fill('IS Sharp');
  await expect(suggestions.first().locator('.site-search-title')).toHaveText('Sharp');
  await field.fill('Pi');
  await expect(suggestions.first().locator('.site-search-title')).toHaveText('Pinecone');
  await field.press('Enter');
  await page.waitForURL('/search?s=Pi', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.site-search-page-row[href^="/operators/"]').first()).toHaveAttribute('href', '/operators/Pinecone');
});
