import { expect, test } from '@playwright/test';
import { pendingSpecialBanner } from './pending-banner';

for (const [event, banner, title] of [
  ['[Side Story ‐ Crossover] Sur le lac lune vivante', '[Crossover · Persona 3 Reload] Some Evening of White and Mystic Blue', 'Some Evening of White and Mystic Blue'],
  ['[Celebration] Critical Phase Transition', '[Celebration] Sealed With Time', 'Sealed With Time'],
]) test(`the Operators section opens the simulator for ${title}`, async ({ page, context }) => {
  await page.goto(`/events/${encodeURIComponent(event)}`);
  const operators = page.locator('#event-section-panel-banner');
  const link = operators.getByRole('link', { name: /^Open in Gacha Simulator/ });
  const destination = `/gacha-simulator?banner=${encodeURIComponent(banner)}`;
  await expect(link).toHaveAttribute('href', destination);
  await expect(link).toHaveAttribute('target', '_blank');
  const [simPage] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await expect(simPage).toHaveURL(url => url.pathname === '/gacha-simulator' && url.searchParams.get('banner') === banner);
  await expect(simPage.locator('.gacha-main-col').getByRole('heading', { name: new RegExp(title) })).toBeVisible();
  const dates = simPage.locator('.gacha-main-col .gacha-banner-date');
  await expect(dates).toHaveText(/^Global · (?:Confirmed|Datamined|Estimated(?: \(CN\))?) · \d{4}\//);
  await expect(simPage.locator('.gacha-banner-sidebar-item.active .gacha-banner-sidebar-date')).toHaveText((await dates.textContent())!);
  await simPage.close();
});

test('Limited navigation groups crossover banners while historical links retain crossover rules', async ({ page }, info) => {
  await page.goto("/gacha-simulator?banner=" + encodeURIComponent('[Crossover] Attack, Defence, Tactical Collide'));
  await expect(page.getByText('Crossover guarantee (120)', { exact: true })).toBeVisible();
  await expect(page.locator('.gacha-main-col').getByText('Limited guarantee', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pull ten operators', exact: true }).click();
  await expect(page.locator('.gacha-main-col')).toContainText('10');
  if (info.project.name === 'mobile') {
    const category = page.getByRole('combobox', { name: 'Banner category' });
    await category.click();
    await expect(page.getByRole('option', { name: 'Crossover', exact: true })).toHaveCount(0);
    await page.getByRole('option', { name: 'Limited', exact: true }).click();
  } else {
    await expect(page.getByRole('button', { name: 'Crossover', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Limited', exact: true }).click();
  }
  await expect(page.getByRole('region', { name: 'Banners' })).toBeVisible();
  await page.goto("/gacha-simulator?banner=" + encodeURIComponent('[Celebration] Sealed With Time'));
  await expect(page.locator('.gacha-main-col').getByText('Limited guarantee', { exact: true })).toBeVisible();
  await page.goto("/gacha-simulator?banner=" + encodeURIComponent('[Crossover] Attack, Defence, Tactical Collide'));
  await expect(page.getByText('Crossover guarantee (120)', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Crossover guarantee (120)', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/gacha-limited-${info.project.name}.png`, fullPage: false });
});


test('datamined current pools show the same dates in the picker, heading and details', async ({ page }) => {
  await page.goto("/gacha-simulator?banner=" + encodeURIComponent('Standard Pool #178 (Global)'));
  const expected = 'Global · Datamined · 2026/10/23–2026/11/06';
  await expect(page.locator('.gacha-main-col .gacha-banner-date')).toHaveText(expected);
  await expect(page.locator('.gacha-banner-sidebar-item.active .gacha-banner-sidebar-date')).toHaveText(expected);
  await expect(page.locator('.gacha-main-col')).toContainText('Ines');
  await expect(page.locator('.gacha-main-col')).toContainText('Zuo Le');
  await page.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Banner details' }).locator('.gacha-pull-preview-rarity')).toHaveText(expected);
});

test('Orienteering forecasts keep the lineup separate from the date', async ({ page }) => {
  // A pending special banner in the pinned data (pending-banner.ts): its Global date is never
  // labelled datamined, and its lineup awaits confirmation.
  const pending = await pendingSpecialBanner(page);
  test.skip(!pending, 'no special banner in the pinned data awaits its Global lineup');
  await page.goto("/gacha-simulator?banner=" + encodeURIComponent(pending!));
  await expect(page.getByText('Awaiting Global lineup confirmation.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pull one operator', exact: true })).toBeDisabled();
  await expect(page.locator('.gacha-main-col')).not.toContainText('Datamined');
});

test('banner guides explain both selection milestones and the other special formats', async ({ page }, info) => {
  await page.addInitScript((theme) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, savedAt: Date.now(), analytics: false, externalMedia: false, analyticsChosen: true, externalMediaChosen: true,
    }));
  }, info.project.name === 'mobile' ? 'light' : 'dark');
  const guides = [
    ['Standard Pool #178 (Global)', 'Standard Selection counts every pull'],
    ['Kernel #63 (Global)', 'Kernel Selection counts every pull'],
    ['The Front That Was #4', 'featured trio shares 45%'],
    ['[Crossover] Attack, Defence, Tactical Collide', 'within 120 pulls, once on this banner'],
  ];
  for (const [name, rule] of guides) {
    await page.goto('/gacha-simulator?banner=' + encodeURIComponent(name));
    await page.getByRole('button', { name: 'How does this work?', exact: true }).click();
    const guide = page.locator('.gacha-guide-modal');
    await guide.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(guide).toContainText(rule);
    if (rule.includes('Selection')) {
      await expect(guide).toContainText('After 300 total pulls, your next 6★ is the other one');
      await expect(guide).toContainText('resets when this banner ends');
      await guide.screenshot({ path: info.outputPath(name + '.png') });
    }
    await guide.getByRole('button', { name: /Next/ }).click();
    await expect(guide.locator('.gacha-tutorial-progress')).toContainText('2 /');
    await guide.getByRole('button', { name: /Previous/ }).click();
    await expect(guide).toContainText(rule);
  }
});

test('Kernel Celebration offers its historical roster and reopens it after the first missing 6★', async ({ page }) => {
  await page.goto('/gacha-simulator?banner=' + encodeURIComponent('Celebration - Kernel #1'));
  const picker = page.locator('.gacha-owned-grid');
  const roster = page.locator('.gacha-roster-section');
  await expect(page.locator('.gacha-category-row [aria-pressed="true"]')).toHaveText('Celebration');
  await expect(picker.getByRole('button')).toHaveCount(23);
  await expect(picker).not.toContainText('Weedy');
  await picker.getByRole('button', { name: 'Suzuran', exact: true }).click();
  await expect(picker.getByRole('button', { pressed: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Confirm selection' }).click();
  await expect(roster).toContainText('Available 6★');
  await expect(roster).not.toContainText('Absinthe');
  await expect(roster.locator('.gacha-featured-name')).toHaveText(['Suzuran']);
  // Force the next rarity roll to 6★ without relying on random luck or hitting pity.
  await page.evaluate(() => { Math.random = () => 0; });
  await page.getByRole('button', { name: 'Pull one operator' }).click();
  await expect(page.locator('.gacha-pull-grid').getByRole('button', { name: 'Suzuran, 6 stars' })).toBeVisible();
  await expect(roster.locator('.gacha-featured-name')).toHaveCount(23);
});

test('a mixed ten-pull keeps every rarity in the same size frame throughout the reveal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/gacha-simulator?banner=' + encodeURIComponent('Kernel #63 (Global)'));
  await expect(page.locator('.gacha-featured-section h2')).toContainText('Kernel #63');
  const samples = await page.getByRole('button', { name: 'Pull ten operators' }).evaluate(async button => {
    const original = Math.random;
    const rolls = [.9, .2, .05, 0, .9, .2, .05, 0, .9, .2].flatMap(roll => [roll, .65]);
    Math.random = () => rolls.shift() ?? original();
    try { (button as HTMLButtonElement).click(); } finally { Math.random = original; }
    await Promise.resolve();
    const grid = document.querySelector('.gacha-pull-grid')!;
    const tiles = Array.from(grid.querySelectorAll('button'));
    const animations = grid.getAnimations({ subtree: true });
    for (const animation of animations) animation.pause();
    return [0, 150, 400, 1000].map(ms => {
      for (const animation of animations) animation.currentTime = ms;
      return tiles.map(tile => {
        const box = tile.getBoundingClientRect();
        const face = tile.querySelector('.gacha-pull-face')!.getBoundingClientRect();
        const style = getComputedStyle(tile);
        return { rarity: tile.dataset.rarity, size: [box.width, box.height, face.width, face.height],
          border: style.borderColor, shadow: style.boxShadow, overflow: style.overflow };
      });
    });
  });
  expect(samples[0]).toHaveLength(10);
  expect(new Set(samples[0].map(tile => tile.rarity))).toEqual(new Set(['3', '4', '5', '6']));
  expect(new Set(samples[0].map(tile => tile.border)).size).toBe(1);
  for (const sample of samples) for (const tile of sample) {
    // A second, protruding rarity frame can enlarge a tile even when its DOM box is unchanged.
    expect(tile.overflow).toBe('hidden');
    expect(tile.shadow).toBe('none');
    tile.size.forEach((side, i) => expect(Math.abs(side - samples[0][0].size[i])).toBeLessThan(0.1));
  }
});

test('searching preserves a session and choosing a banner starts a fresh one', async ({ page }) => {
  await page.goto('/gacha-simulator?banner=' + encodeURIComponent('Kernel #63 (Global)'));
  const title = page.locator('.gacha-featured-section h2');
  const results = page.locator('.gacha-pull-grid');
  await expect(title).toContainText('Kernel #63');
  await page.evaluate(() => document.fonts.ready);
  const height = await results.evaluate(grid => grid.getBoundingClientRect().height);
  await page.getByRole('button', { name: 'Pull ten operators' }).click();
  await expect(results.locator('.gacha-result-caption')).toHaveCount(10);
  expect(await results.evaluate(grid => grid.getBoundingClientRect().height)).toBe(height);

  const search = page.getByRole('searchbox', { name: 'Search banners or operators' });
  await search.fill('definitely-no-such-banner');
  await expect(page.getByText('No matching banners.')).toBeVisible();
  await search.fill('Logos');
  const match = page.locator('.gacha-banner-sidebar-item').first();
  await expect(match).toContainText('Logos');
  await expect(title).toContainText('Kernel #63');
  await expect(results.getByRole('button')).toHaveCount(10);
  await match.click();
  await expect(search).toHaveValue('');
  await expect(title).not.toContainText('Kernel #63');
  await expect(results.getByRole('button')).toHaveCount(0);

  const current = await title.innerText();
  await page.getByRole('button', { name: 'Next banner', exact: true }).click();
  await expect(title).not.toHaveText(current, { useInnerText: true });
  await page.getByRole('button', { name: 'Previous banner', exact: true }).click();
  await expect(title).toHaveText(current, { useInnerText: true });
});
