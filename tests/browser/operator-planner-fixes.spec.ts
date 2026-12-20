import { expect, test, type Page } from '@playwright/test';
import { unpackPageProps } from '../../lib/content/pageRows';
import type { RosterOperator } from '../../lib/operators/operatorTypes';
import { plannerExperimental } from './census-routes';

async function controls(page: Page, mobile: boolean) {
  if (!mobile) return page;
  await page.getByRole('button', { name: /^Filters/ }).click();
  return page.getByRole('dialog', { name: 'Filters', exact: true });
}
for (const theme of ['dark', 'light']) {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
  });
  test(`Show CN adds to the filtered operator search (${theme})`, async ({ page }, info) => {
    const mobile = info.project.name === 'mobile';
    const toggle = async (name: string) => {
      const scope = await controls(page, mobile);
      await scope.getByRole('button', { name, exact: true }).click();
      if (mobile) await scope.getByRole('button', { name: 'Done', exact: true }).click();
    };
    // Before Angelina the Mellow Wish's Global release window.
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/operators');
    await page.locator('[name=operator-search]').fill('angelina');
    const names = page.locator('.roster-card .op-name');
    await expect(names).toHaveText(['Angelina']);
    await toggle('Show CN');
    await expect(names).toHaveText(['Angelina', 'Angelina the Mellow Wish']);
    await expect.poll(() => new URL(page.url()).searchParams.get('cn')).toBe('1');
    await page.reload();
    await expect(names).toHaveText(['Angelina', 'Angelina the Mellow Wish']);
    await toggle('Specialist');
    await expect(names).toHaveText(['Angelina the Mellow Wish']);
    await toggle('Show CN');
    await expect(names).toHaveCount(0);
    await toggle('Specialist');
    await expect(names).toHaveText(['Angelina']);
  });
  test(`Show CN puts unreleased operators first (${theme})`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    // Koromaru is a 1-star CN operator: under the rarity sort it sits near the end of the roster.
    await page.goto('/operators?cn=1');
    await expect(page.locator('.roster-card .op-name', { hasText: /^Koromaru$/ })).toHaveCount(1);
    // The unreleased operators run latest release first (their own date, else the forecast;
    // none at all counts as latest), so the block ends with the next to reach Global and the
    // Global roster follows it.
    type Op = { name: string; isFuture?: boolean; releaseAt?: string; releaseEstimate?: string; releaseForecast?: string };
    const data = JSON.parse((await page.locator('#__NEXT_DATA__').textContent())!);
    const { operators } = unpackPageProps<{ operators: Op[] }>(data.props.pageProps);
    const order = await page.evaluate(ops => {
      const byName = new Map(ops.map(op => [op.name, op]));
      const now = Date.now();
      const names = [...document.querySelectorAll('.roster-card')].map(card => decodeURIComponent(card.getAttribute('href')!.split('/').pop()!));
      const key = (op: Op) => Date.parse(op.releaseAt ?? op.releaseEstimate ?? op.releaseForecast ?? '') || Infinity;
      const unreleased = (op: Op) => op.releaseAt ? Date.parse(op.releaseAt) > now : !!op.isFuture;
      const shown = names.map(name => byName.get(name)!);
      const block = shown.findIndex(op => !unreleased(op));
      return {
        cn: shown.slice(0, block).map(op => ({ name: op.name, at: key(op), forecast: !!op.releaseForecast })),
        laterCn: shown.slice(block).filter(unreleased).map(op => op.name),
      };
    }, operators);
    expect(order.cn.length, 'the CN operators come first').toBeGreaterThan(1);
    expect(order.laterCn, 'no CN operator after the first Global one').toEqual([]);
    expect(order.cn.some(op => op.forecast), 'some operator is placed by a forecast').toBe(true);
    for (let i = 1; i < order.cn.length; i++) expect(order.cn[i].at, `${order.cn[i - 1].name} before ${order.cn[i].name}`).toBeLessThanOrEqual(order.cn[i - 1].at);
  });
  test(`operator filters retain multiple choices, checkbox selections and bookmarks (${theme})`, async ({ page }, info) => {
    test.setTimeout(120000);
    const mobile = info.project.name === 'mobile';
    await page.goto('/operators');
    await page.evaluate(theme => { localStorage.setItem('theme', theme); document.documentElement.setAttribute('data-theme', theme); }, theme);
    let scope = await controls(page, mobile);
    for (const name of ['6-star', '5-star', 'Guard', 'Sniper']) await scope.getByRole('button', { name, exact: true }).click();
    for (const name of ['6-star', '5-star', 'Guard', 'Sniper']) await expect(scope.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await scope.getByRole('button', { name: 'Filter by subclass', exact: true }).click();
    const subclasses = page.getByRole('dialog', { name: 'Filter by subclass', exact: true });
    await subclasses.getByRole('checkbox', { name: 'Liberator', exact: true }).check();
    await subclasses.getByRole('checkbox', { name: 'Lord', exact: true }).check();
    await expect(subclasses.getByRole('checkbox', { name: 'Liberator', exact: true })).toBeChecked();
    await page.waitForTimeout(180);
    await page.screenshot({ path: info.outputPath(`subclass-filters-${theme}.png`) });
    await page.keyboard.press('Escape');
    const trigger = scope.getByRole('button', { name: 'Filter by faction', exact: true });
    await trigger.click();
    const menu = page.getByRole('dialog', { name: 'Filter by faction', exact: true });
    await menu.getByRole('checkbox', { name: 'Rhodes Island', exact: true }).check();
    await menu.getByRole('checkbox', { name: 'Kazimierz', exact: true }).check();
    await expect(menu.getByRole('checkbox', { name: 'Rhodes Island', exact: true })).toBeChecked();
    await expect(menu.getByRole('checkbox', { name: 'Kazimierz', exact: true })).toBeChecked();
    await page.waitForTimeout(180);
    await page.screenshot({ path: info.outputPath(`multi-filters-${theme}.png`) });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(scope.getByRole('button', { name: 'Filter by subclass', exact: true })).toContainText('Liberator');
    await scope.getByRole('button', { name: 'Filter by how obtained', exact: true }).click();
    const obtainMenu = page.getByRole('dialog', { name: 'Filter by how obtained', exact: true });
    await obtainMenu.getByRole('checkbox', { name: 'Standard headhunting', exact: true }).check();
    await obtainMenu.getByRole('checkbox', { name: 'Recruitment', exact: true }).check();
    await expect(obtainMenu.getByRole('checkbox', { name: 'Standard headhunting', exact: true })).toBeChecked();
    await page.keyboard.press('Escape');
    if (mobile) await scope.getByRole('button', { name: 'Done', exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('rarity')).toBe('6,5');
    await expect.poll(() => new URL(page.url()).searchParams.get('faction')).toBe('Rhodes Island,Kazimierz');
    await expect.poll(() => new URL(page.url()).searchParams.get('branch')).toBe('Liberator,Lord');
    await expect(page.locator('.roster-card').filter({ hasText: 'Młynar' })).toBeVisible();
    await page.reload();
    scope = await controls(page, mobile);
    for (const name of ['6-star', '5-star', 'Guard', 'Sniper']) await expect(scope.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await scope.getByRole('button', { name: 'Guard', exact: true }).click();
    await expect(scope.getByRole('button', { name: 'Sniper', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await scope.getByRole('button', { name: 'Filter by subclass', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Filter by subclass', exact: true }).getByRole('checkbox', { name: 'Liberator', exact: true })).toBeChecked();
    await expect(page.getByRole('dialog', { name: 'Filter by subclass', exact: true }).getByRole('checkbox', { name: 'Lord', exact: true })).toBeChecked();
    await page.keyboard.press('Escape');
    await scope.getByRole('button', { name: '6-star', exact: true }).click();
    await expect(scope.getByRole('button', { name: '5-star', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(scope.getByRole('button', { name: 'Sniper', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
  test(`bookmarked multi-filters survive both operator return paths (${theme})`, async ({ page }) => {
    test.setTimeout(120000);
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/operators?rarity=6%2C5&class=Guard%2CSniper&branch=Liberator%2CLord');
    const card = page.locator('a.roster-card').filter({ hasText: 'Młynar' });
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(/\/operators\//);
    await page.goBack();
    await expect(card).toBeVisible();
    const choices = { rarity: '6,5', class: 'Guard,Sniper', branch: 'Liberator,Lord' };
    for (const [key, value] of Object.entries(choices)) expect(new URL(page.url()).searchParams.get(key)).toBe(value);
    await card.click();
    await expect(page).toHaveURL(/\/operators\//);
    await page.getByRole('link', { name: 'Operator roster', exact: true }).click();
    await expect(card).toBeVisible();
    for (const [key, value] of Object.entries(choices)) await expect.poll(() => new URL(page.url()).searchParams.get(key)).toBe(value);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
  test(`calendar estimates never become confirmed availability (${theme})`, async ({ page }, info) => {
    test.setTimeout(120000);
    // Freeze the forecast fixture, not the live calendar: an official date update
    // must not make this regression require an obsolete estimate.
    const html = await (await page.request.get('/operators')).text();
    const payload = JSON.parse(html.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)![1]);
    const props = unpackPageProps<{ operators: RosterOperator[] }>(payload.props.pageProps);
    const fixture = { ...props, now: Date.parse('2026-10-30T20:00:00Z'),
      operators: props.operators.map(op => op.name === 'Violet Mizutsune Orchid'
        ? { ...op, releaseAt: undefined, availableUntil: undefined, releaseEstimate: '2026-11-16', releaseTiming: 'cn-estimate', isFuture: true,
          characterInfo: { 'Release Date': '' } } : op) };
    await page.route('**/_next/data/**/operators.json*', route => route.fulfill({ json: { pageProps: fixture, __N_SSG: true } }));
    await page.clock.setFixedTime(new Date('2026-10-30T20:00:00Z'));
    await page.goto('/cookies');
    await expect.poll(() => page.evaluate(() => (
      window as unknown as { next?: { router?: { isReady: boolean } } }
    ).next?.router?.isReady)).toBe(true);
    await page.evaluate(() => (window as unknown as { next: { router: { push: (url: string) => Promise<boolean> } } }).next.router.push('/operators?q=Violet%20Mizutsune%20Orchid'));
    await expect(page.getByRole('heading', { name: 'Operator roster', exact: true })).toBeVisible();
    await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
    const card = page.locator('.roster-card').filter({ hasText: 'Violet Mizutsune Orchid' });
    await expect(card).toHaveCount(0);
    await page.clock.setFixedTime(new Date('2026-11-10T07:00:00Z'));
    await expect(card).toContainText('CN estimate · in 6 days');
    await expect(card).not.toContainText('Now Available');
    const decline = page.getByRole('button', { name: 'No thanks', exact: true });
    if (await decline.isVisible()) await decline.click();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator('img').first().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath(`calendar-estimate-${theme}.png`) });
    await page.clock.setFixedTime(new Date('2026-11-18T07:00:00Z'));
    await expect(card).toHaveCount(0);
    const scope = await controls(page, info.project.name === 'mobile');
    await scope.getByRole('button', { name: 'Show CN', exact: true }).click();
    if (info.project.name === 'mobile') await scope.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(card).toContainText('Upcoming');
    await expect(card).not.toContainText('Now Available');
  });
  test(`two Dualchip craft toggles update one catalyst row (${theme})`, async ({ page }, info) => {
    test.setTimeout(120000);
    await page.goto('/operator-planner');
    const state = { elite: 2, level: 1, skillLevel: 7, masteryTargets: {}, moduleStageTargets: {}, startingElite: 1, startingLevel: 80, startingSkillLevel: 7, startingMasteryLevels: {}, startingModuleStages: {} };
    await plannerExperimental(page, {
      plannerState: { selectedNames: ['Surtr', 'Exusiai'], builderStates: { Surtr: state, Exusiai: state } },
      plannerRoster: { Surtr: { elite: 1, level: 80, skillLevel: 7, masteries: {} }, Exusiai: { elite: 1, level: 80, skillLevel: 7, masteries: {} } },
      plannerDepot: { LMD: 5000000, 'Strategic Battle Record': 500 },
    });
    await page.evaluate(theme => { localStorage.setItem('theme', theme); document.documentElement.setAttribute('data-theme', theme); }, theme);
    const panel = page.locator('.plan-panel').filter({ has: page.getByRole('heading', { name: 'Still needed', exact: true }) });
    const catalysts = panel.locator('.need-card').filter({ has: page.locator('.need-card-who > b').filter({ hasText: /^Chip Catalyst$/ }) });
    await panel.getByRole('checkbox', { name: 'Craft Guard Dualchip', exact: true }).check();
    await expect(catalysts).toHaveCount(1);
    await expect(catalysts.locator('.need-card-count b')).toHaveText('4');
    await panel.getByRole('checkbox', { name: 'Craft Sniper Dualchip', exact: true }).check();
    await expect(catalysts).toHaveCount(1);
    await expect(catalysts.locator('.need-card-count b')).toHaveText('8');
    await catalysts.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`shared-catalysts-${theme}.png`) });
    await panel.getByRole('checkbox', { name: 'Craft Guard Dualchip', exact: true }).uncheck();
    await expect(catalysts).toHaveCount(1);
    await expect(catalysts.locator('.need-card-count b')).toHaveText('4');
  });
}

test('the empty planner offers six operators, and one picked by key hands focus to the form and back', async ({ page }) => {
  await page.goto('/operator-planner');
  const starters = page.getByRole('group', { name: 'Who are you building?', exact: true }).getByRole('button');
  await expect(starters).toHaveCount(6);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await starters.filter({ hasText: 'Exusiai' }).press('Enter');
  const form = page.getByRole('dialog', { name: /^Exusiai/ });
  await expect(form).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThanOrEqual(height);
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(page.locator('#planner-search')).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Exusiai', exact: true })).toBeVisible();
});
