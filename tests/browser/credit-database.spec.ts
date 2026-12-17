import { expect, test, type Page } from '@playwright/test';
import { uncolouredLinks } from './layout-checks';
import { setTheme } from './overlay-checks';
import { closeFilters, openFilters } from './census-routes';

/*
 * /artists and /voice-actors (components/operators/CreditDatabase.tsx). The owner's
 * screenshot of /voice-actors, 2026-10-22: a group titled "-" (the voice tables' placeholder
 * for "no actor on record") listed as a person, operator names in the browser's own blue and
 * visited purple, and a thousand collapsed name accordions with no filter. The layout census
 * never saw the links: they were inside closed accordions. Every person's operators now show
 * at load, so the census's link-colour check reaches them; this holds the rest.
 * Both projects (1440 and 390), both themes.
 */

test.setTimeout(120000);

const people = (page: Page) => page.locator('main .credit-person');
const names = (page: Page) => page.locator('main .credit-person h3').allInnerTexts();
/** How many people the summary line says match. */
const total = async (page: Page) => parseInt(await page.locator('main .credit-summary').innerText(), 10) || 0;

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(people(page).first()).toBeVisible();
}

/** The address's query once the debounced write has landed. */
async function query(page: Page, key: string, value: string | null) {
  await expect.poll(() => new URL(page.url()).searchParams.get(key)).toBe(value);
}

for (const route of ['/artists', '/voice-actors']) {
  test(`${route}: operator links take the site's colour in both themes`, async ({ page }) => {
    await open(page, route);
    // The first person's operators are on screen at load, as links.
    await expect(people(page).first().locator('a.credit-op').first()).toBeVisible();
    for (const theme of ['dark', 'light'] as const) {
      await setTheme(page, theme);
      expect(await uncolouredLinks(page), `${route} ${theme}`).toEqual([]);
      // And not the old underline either.
      const deco = await people(page).first().locator('a.credit-op').first().evaluate(el => getComputedStyle(el).textDecorationLine);
      expect(deco, `${route} ${theme}`).toBe('none');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no sideways scroll').toBeLessThanOrEqual(0);
  });

  test(`${route}: rarity, class and server filters narrow every card and reach the address`, async ({ page }) => {
    await open(page, route);
    const before = await total(page);
    // On a phone the filters are in the Filters sheet, applied as they are pressed.
    await openFilters(page);
    await page.getByRole('button', { name: '6-star', exact: true }).click();
    await query(page, 'rarity', '6');
    await page.getByRole('button', { name: 'Sniper', exact: true }).click();
    await query(page, 'class', 'Sniper');
    // Every tile left is a 6-star Sniper (a 6-star tile carries the tier-6 edge).
    const tiles = page.locator('main .credit-person .credit-op');
    await expect(tiles.first()).toBeVisible();
    expect(await page.locator('main .credit-person .credit-op-art:not(.tier-6)').count()).toBe(0);
    expect(await total(page)).toBeLessThan(before);
    // CN only: every tile left says so.
    await page.getByRole('group', { name: 'Server' }).getByRole('button', { name: 'CN only', exact: true }).click();
    await query(page, 'server', 'cn');
    const count = await tiles.count();
    if (count) expect(await page.locator('main .credit-person .credit-op-cn').count()).toBe(count);
    // Reset clears every filter from the address at once.
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await query(page, 'rarity', null);
    await query(page, 'class', null);
    await query(page, 'server', null);
    await expect(page.getByRole('button', { name: '6-star', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await closeFilters(page);
  });

  test(`${route}: a shared address opens on its filters, and the letter and order apply`, async ({ page }) => {
    await open(page, `${route}?letter=S&sort=count`);
    await openFilters(page);
    await expect(page.getByRole('group', { name: 'First letter' }).getByRole('button', { name: 'S', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Sort by' }).getByRole('button', { name: 'Most operators', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await closeFilters(page);
    const shown = await names(page);
    expect(shown.length).toBeGreaterThan(0);
    for (const name of shown) expect(name.normalize('NFKD').charAt(0).toUpperCase()).toBe('S');
    // Most operators first: the counts never rise down the list.
    const counts = await page.locator('main .credit-person').evaluateAll(rows => rows.map(row => row.querySelectorAll('.credit-op').length));
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    await openFilters(page);
    await page.getByRole('group', { name: 'Sort by' }).getByRole('button', { name: 'Name', exact: true }).click();
    await query(page, 'sort', null);
    await query(page, 'letter', 'S');
  });

  test(`${route}: filtering from the toolbar does not move the toolbar`, async ({ page }) => {
    await open(page, route);
    // On a phone the letter row is in the Filters sheet, over the page: filter-sheet.spec.ts
    // holds the page still under it.
    test.skip(await page.locator('.filter-bar-open').isVisible(), 'the phone toolbar has no letter row');
    // Put the letter row at the top of the screen, a long list under it, then narrow the
    // list to one letter's handful: the page may not clamp the reader upward.
    const row = page.getByRole('group', { name: 'First letter' });
    await row.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
    await page.waitForTimeout(300);
    const top = await row.evaluate(el => el.getBoundingClientRect().top);
    const last = (await row.getByRole('button').evaluateAll(bs => bs.filter(b => !(b as HTMLButtonElement).disabled).map(b => b.textContent ?? ''))).at(-1)!;
    await row.getByRole('button', { name: last, exact: true }).click();
    await page.waitForTimeout(300);
    expect(Math.abs(await row.evaluate(el => el.getBoundingClientRect().top) - top)).toBeLessThan(4);
  });
}

test('/voice-actors: no person is a placeholder, and the "-" credits sit under Uncredited', async ({ page }) => {
  await open(page, '/voice-actors');
  expect(await names(page)).not.toContain('-');
  // The operators of the old "-" group, found by operator: their real actors are people,
  // the missing ones a labelled Uncredited group at the end.
  await page.getByRole('searchbox').fill('Miss.Christine');
  const uncredited = page.locator('#credits-uncredited');
  await expect(uncredited).toBeVisible();
  await expect(uncredited.getByRole('heading', { name: 'Uncredited' })).toBeVisible();
  await expect(uncredited.locator('a.credit-op', { hasText: 'Miss.Christine' })).toContainText('Japanese · Mandarin');
  expect(await names(page)).not.toContain('-');
  // It is the last group on the page.
  expect(await page.locator('main .credit-group').last().getAttribute('id')).toBe('credits-uncredited');
  for (const theme of ['dark', 'light'] as const) {
    await setTheme(page, theme);
    expect(await uncolouredLinks(page), theme).toEqual([]);
  }
});

test('/voice-actors: the language filter keeps only that language, and reaches the address', async ({ page }) => {
  await open(page, '/voice-actors');
  await openFilters(page);
  await page.getByRole('combobox', { name: 'Filter by language' }).click();
  await page.getByRole('option', { name: /^Korean/ }).click();
  await query(page, 'lang', 'Korean');
  await closeFilters(page);
  const credits = await page.locator('main .credit-person .credit-op-credit').allInnerTexts();
  expect(credits.length).toBeGreaterThan(0);
  for (const text of credits) expect(text.replace(/ · CN only$/, '')).toBe('Korean');
  await page.reload();
  await openFilters(page);
  await expect(page.getByRole('combobox', { name: 'Filter by language' })).toContainText('Korean');
});

test('/artists: the credit filter keeps outfits, and a search by operator keeps its artists', async ({ page }) => {
  await open(page, '/artists?credit=outfit');
  await openFilters(page);
  await expect(page.getByRole('combobox', { name: 'Filter by credit' })).toContainText('Outfits');
  await closeFilters(page);
  const credits = await page.locator('main .credit-person .credit-op-credit').allInnerTexts();
  expect(credits.length).toBeGreaterThan(0);
  for (const text of credits) expect(text).not.toMatch(/(^|· )(Base|E1|E2|Design)( ·|$)/);
  await page.goto('/artists');
  await page.getByRole('searchbox').fill('Thorns');
  await query(page, 'q', 'Thorns');
  const tiles = await page.locator('main .credit-op-name').allInnerTexts();
  expect(tiles.length).toBeGreaterThan(0);
  for (const name of tiles) expect(name).toMatch(/Thorns/);
});

test('each credited person is one card: joined credits split, case variants merged', async ({ page }) => {
  // The list shows forty cards at a time, so each case is found by searching its operator.
  const cases = [
    ['/artists', 'Bellone', ['Lowro', 'Studio Montagne']],
    ['/artists', 'Esperanta', ['海猫络合物', '唯@W', 'Studio Montagne']],
    ['/artists', 'Blaze the Igniting Spark', ['百慕大飞鱼', 'Mag42', '唯@W']],
    ['/artists', 'Lappland the Decadenza', ['幻象黑兔', 'Mag42']],
    ['/artists', 'Makoto Yuki', ['〇亻']],
    ['/artists', 'Surtr', ['Ask']],
    ['/artists', 'Bagpipe', ['u介']],
    ['/voice-actors', 'Passenger', ['Stephen Spencer', 'Georgia Cudby']],
  ] as const;
  // The heading's text, not its rendered capitals.
  const cards = (page: Page) => page.locator('main .credit-person h3').allTextContents();
  let at = '';
  for (const [route, search, people] of cases) {
    if (route !== at) await open(page, (at = route));
    await page.getByRole('searchbox').fill(search);
    await expect.poll(() => cards(page), `${route} ${search}`).toEqual(expect.arrayContaining([...people]));
    const shown = (await cards(page)).map(name => name.trim());
    expect(shown.filter(name => /&|[,，、]|\(|\s\/\s/.test(name)), `${route} ${search}: joined or annotated names`).toEqual([]);
    const keys = shown.map(name => name.toLowerCase());
    expect(keys.filter((key, i) => keys.indexOf(key) !== i), `${route} ${search}: case-only duplicates`).toEqual([]);
  }
});

test('credit filters stay one control high and bounded faction lists remain keyboard navigable', async ({ page }) => {
  for (const route of ['/artists', '/voice-actors']) {
    await page.goto(route);
    if ((page.viewportSize()?.width ?? 1440) <= 720) await expect(page.locator('.filter-bar-open').first()).toBeVisible();
    await openFilters(page);
    const label = route === '/artists' ? 'Filter by credit' : 'Filter by language';
    const control = page.getByRole('combobox', { name: label, exact: true });
    if ((page.viewportSize()?.width ?? 1440) >= 1440) {
      // Keep search + rarity + class together, like the operator roster. Merely
      // checking dropdown height missed menus squeezing the chips into two rows.
      const search = (await page.getByRole('searchbox').boundingBox())!;
      const chips = await page.getByRole('group', { name: /^(Rarity|Class)$/ }).getByRole('button').all();
      for (const chip of chips) {
        const box = (await chip.boundingBox())!;
        expect(Math.abs(box.y - search.y), `${route}: chips align with search`).toBeLessThanOrEqual(1);
      }
      const creditBox = (await control.boundingBox())!;
      expect(creditBox.y - search.y - search.height, `${route}: next row is compact`).toBeGreaterThanOrEqual(8);
      expect(creditBox.y - search.y - search.height).toBeLessThanOrEqual(16);
      for (const item of [
        page.getByRole('combobox', { name: 'Filter by faction', exact: true }),
        page.getByRole('group', { name: 'Server', exact: true }),
      ]) {
        expect(Math.abs((await item.boundingBox())!.y - creditBox.y), `${route}: secondary controls align`).toBeLessThanOrEqual(1);
      }
      const lettersBox = (await page.getByRole('group', { name: 'First letter', exact: true }).boundingBox())!;
      const sortBox = (await page.getByRole('group', { name: 'Sort by', exact: true }).boundingBox())!;
      expect(Math.abs(sortBox.y - lettersBox.y), `${route}: sorting stays beside the alphabet`).toBeLessThanOrEqual(1);
      expect(sortBox.y - creditBox.y - creditBox.height, `${route}: sorting is one row below filters`).toBeGreaterThanOrEqual(8);
      expect(sortBox.y - creditBox.y - creditBox.height).toBeLessThanOrEqual(16);
    }
    const height = await control.evaluate(element => ({ actual: element.getBoundingClientRect().height, expected: parseFloat(getComputedStyle(element).minHeight) }));
    expect(height.actual).toBeLessThanOrEqual(height.expected + 1);
    const faction = page.getByRole('combobox', { name: 'Filter by faction', exact: true });
    await faction.click();
    const menu = page.getByRole('listbox', { name: 'Filter by faction', exact: true });
    expect((await menu.boundingBox())!.height).toBeLessThanOrEqual(281);
    const last = (await menu.getByRole('option').last().innerText()).trim();
    await faction.press('End'); await faction.press('Enter');
    await expect(faction).toContainText(last);
  }
});

for (const path of ['/artists', '/voice-actors'] as const) {
  test(`${path}: the list keeps its place under the summary as a filter goes on, and the empty state's Reset hands focus on`, async ({ page }) => {
    const top = () => page.evaluate(async () => {
      await document.fonts.ready;
      return document.querySelector('main .credit-group')!.getBoundingClientRect().top + window.scrollY;
    });
    await open(page, path);
    const unfiltered = await top();
    await open(page, `${path}?rarity=6`);
    expect(await top()).toBeCloseTo(unfiltered, 0);
    await open(page, `${path}?q=zzzzzz`);
    await page.locator('main').getByRole('button', { name: 'Reset filters' }).press('Enter');
    await expect(page.locator('main .credit-summary')).toBeFocused();
  });
}
