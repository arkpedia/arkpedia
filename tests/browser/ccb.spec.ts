import { expect, test, type Page } from '@playwright/test';
import { inflateRawSync } from 'node:zlib';
import { setTheme } from './overlay-checks';

const searchOperators = (page: Page) => page.getByRole('combobox', { name: 'Search operators', exact: true });
const operatorTable = (page: Page, name: string) => page.getByRole('table', { name: `${name} stat comparison`, exact: true });
const statCells = (page: Page, name: string, stat: string) => operatorTable(page, name)
  .getByRole('row').filter({ has: page.getByRole('rowheader', { name: stat, exact: true }) }).getByRole('cell');
const editBuild = (page: Page, name: string) => page.getByRole('button', { name: `Edit ${name} build`, exact: true }).click();
const teamTable = (page: Page) => page.getByRole('table', { name: 'Team stat comparison', exact: true });
const teamRow = (page: Page, name: string) => teamTable(page).getByRole('row').filter({ has: page.getByRole('button', { name: `Edit ${name} build`, exact: true }) });

async function addOperator(page: Page, name: string) {
  await searchOperators(page).fill(name);
  await page.getByRole('option', { name, exact: true }).click();
}

async function selectArclight(page: Page) {
  const battlefields = page.getByRole('region', { name: 'Battlefields', exact: true });
  await battlefields.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: /Arclight/ }).click();
  await battlefields.getByRole('button', { name: /Suspended Focus/ }).click();
}

const presetsDialog = (page: Page) => page.getByRole('dialog', { name: 'Presets', exact: true });
const presetsTrigger = (page: Page) => page.getByRole('button', { name: 'Presets', exact: true });

async function savePreset(page: Page, name: string, scope: string) {
  const dialog = presetsDialog(page);
  if (!await dialog.isVisible()) await presetsTrigger(page).click();
  await dialog.getByRole('tab', { name: 'Save current' }).click();
  await dialog.getByRole('textbox', { name: 'Preset name' }).fill(name);
  await dialog.getByRole('button', { name: scope, exact: true }).click();
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click();
  await expect(dialog.getByRole('button', { name: `Load ${name}`, exact: true })).toBeFocused();
}

async function loadPreset(page: Page, name: string) {
  if (!await presetsDialog(page).isVisible()) await presetsTrigger(page).click();
  await presetsDialog(page).getByRole('button', { name: `Load ${name}`, exact: true }).click();
  await expect(presetsTrigger(page)).toBeFocused();
}

async function checkPresetsFit(page: Page) {
  expect(await presetsDialog(page).evaluate(dialog => dialog.scrollWidth - dialog.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

const riskDialog = (page: Page) => page.getByRole('dialog', { name: 'Risks', exact: true });
const riskCanvas = (page: Page) => page.getByRole('region', { name: 'Expanded contract canvas', exact: true });

async function openRisks(page: Page) {
  const button = page.getByRole('button', { name: 'Risks', exact: true });
  if (await button.isVisible()) await button.click();
}

async function closeRisks(page: Page) {
  if (await riskDialog(page).isVisible()) await page.keyboard.press('Escape');
  else if (await riskCanvas(page).isVisible()) {
    await riskCanvas(page).getByRole('button', { name: '« Back to map', exact: true }).click();
    // Back hands focus to the category's View button a frame later (BattleplanWorkspace,
    // onBack); typing into the search before that frame lost the search's suggestions.
    await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
  }
}

async function activeRisksSurface(page: Page) {
  if (await riskDialog(page).isVisible()) return riskDialog(page);
  return riskCanvas(page);
}

test('touching a team search result adds only that operator', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Requires genuine touch input');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/game-modes/ccb');
  const search = searchOperators(page);

  for (const name of ['Thorns', 'SilverAsh', 'Exusiai']) {
    await search.fill(name);
    await expect(page.getByRole('option', { name, exact: true })).toBeVisible();
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(teamRow(page, name)).toBeVisible();
  }

  await search.evaluate(input => input.scrollIntoView({ block: 'center' }));
  await search.fill('Angelina');
  const result = page.getByRole('option', { name: 'Angelina', exact: true });
  const underneath = page.getByRole('button', { name: 'Edit Thorns build', exact: true });
  await expect(result).toBeVisible();
  const resultBox = (await result.boundingBox())!;
  const buttonBox = (await underneath.boundingBox())!;
  const left = Math.max(resultBox.x, buttonBox.x);
  const right = Math.min(resultBox.x + resultBox.width, buttonBox.x + buttonBox.width);
  const top = Math.max(resultBox.y, buttonBox.y);
  const bottom = Math.min(resultBox.y + resultBox.height, buttonBox.y + buttonBox.height);
  expect(right).toBeGreaterThan(left);
  expect(bottom).toBeGreaterThan(top);
  await result.tap({ position: { x: (left + right) / 2 - resultBox.x, y: (top + bottom) / 2 - resultBox.y } });

  await expect(teamRow(page, 'Angelina')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await underneath.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(operatorTable(page, 'Thorns')).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`CC contracts change enemy stats, add the whole-group bonus, and keep each battlefield's selection (${theme})`, async ({ page }, info) => {
    if (info.project.name === 'mobile' && theme === 'dark') await page.setViewportSize({ width: 320, height: 680 });
    await page.goto('/game-modes/ccb');
    await setTheme(page, theme);
    await selectArclight(page);
    const comparison = page.getByRole('table', { name: 'Enemy stat comparison' });
    await expect(comparison.getByRole('columnheader', { name: 'Interval (s)' })).toBeAttached();
    if (info.project.name === 'mobile') {
      const hound = comparison.getByRole('row', { name: /Military Hound/ });
      await expect(hound.getByRole('cell')).toHaveCount(9);
      await expect(hound.locator('small:empty:visible')).toHaveCount(0);
      for (const [stat, value] of [['Interval', /[\d.]+s/], ['Phys', /100%/], ['Arts', /100%/]] as const) {
        await expect(hound.getByRole('cell').filter({ hasText: stat })).toContainText(value, { useInnerText: true });
      }
    }
    const score = page.getByLabel('Contract score', { exact: true });
    await openRisks(page);
    const risks = riskDialog(page);
    const phone = await risks.isVisible();
    const categoryList = phone ? risks : page.getByRole('region', { name: 'Contract board' });
    const checkbox = categoryList.getByRole('checkbox', { name: 'Select Hostile Forces contracts' });
    const inspect = categoryList.getByRole('button', { name: 'View Hostile Forces contracts' });
    await inspect.click();
    const surface = phone ? risks : riskCanvas(page);
    const hostile = surface.getByRole('region', { name: 'Hostile Forces', exact: true });
    await expect(hostile).toBeFocused();
    await expect(hostile).toHaveAttribute('aria-current', 'true');
    await expect(hostile.getByRole('heading', { name: 'Hostile Forces', exact: true })).toBeInViewport();
    if (phone) {
      await expect(risks.getByRole('button', { name: 'Close Risks', exact: true })).toBeInViewport({ ratio: 1 });
    } else {
      await expect(surface.getByRole('button', { name: '« Back to map', exact: true })).toBeInViewport({ ratio: 1 });
    }
    await expect(hostile.getByRole('button', { name: /, \d+$/ })).toHaveCount(6);
    await expect(surface.getByRole('region', { name: 'Restrictions', exact: true })).toHaveCount(1);
    await hostile.getByRole('button', { name: /ATK.*, 30$/ }).click();
    await expect(hostile).toHaveAttribute('aria-current', 'true');
    expect(await hostile.locator('.mode-mark').first().evaluate(el => getComputedStyle(el).maskImage)).toMatch(/contingency-contract\/runeicon\//);
    if (phone) {
      await risks.getByRole('button', { name: 'Categories', exact: true }).click();
      await expect(inspect).toHaveAttribute('aria-current', 'true');
    } else {
      await closeRisks(page);
      await expect(inspect).toBeFocused();
    }
    await expect(checkbox).toHaveJSProperty('indeterminate', true);
    await closeRisks(page);
    await expect(score).toHaveText('▲ 30');
    await page.locator('#ccb-enemies').getByRole('button', { name: 'Military Hound', exact: true }).click();
    const enemy = page.getByRole('table', { name: 'Military Hound stat comparison' });
    const atk = enemy.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'ATK', exact: true }) });
    await expect(atk.getByRole('cell')).toHaveText(['290', '464', '+174']);
    await page.keyboard.press('Escape');

    await page.getByRole('group', { name: 'Rotating sites' }).getByRole('button').first().click();
    await expect(score).toHaveText('▲ 0');
    await selectArclight(page);
    await expect(score).toHaveText('▲ 30');

    await openRisks(page);
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await closeRisks(page);
    await expect(score).toHaveText('▲ 110');
    await openRisks(page);
    await checkbox.click();
    await expect(checkbox).not.toBeChecked();
    await closeRisks(page);
    await expect(score).toHaveText('▲ 0');

    const stage = page.getByRole('region', { name: 'Suspended Focus: Stage', exact: true });
    await expect(stage.getByRole('img', { name: /^Tile map for / })).toBeVisible();
    // Embedded map sits on a dark inset ground with a subtly visible padded void grid in both themes.
    expect(await stage.locator('.stage-map-area').evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(15, 21, 27)');
    expect(await stage.locator('.stage-tile-void').first().evaluate(el => getComputedStyle(el).stroke)).not.toBe('none');
    await expect(stage.getByRole('button', { name: 'Paths', exact: true })).toBeVisible();
    await expect(stage.getByRole('button', { name: 'Legend', exact: true })).toBeVisible();
    await expect(stage.getByRole('button', { name: 'Next wave', exact: true })).toBeVisible();
    await expect(stage.getByRole('heading', { name: 'Enemies', exact: true })).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`ccb-${theme}.png`) });
  });

  test(`CC operator build controls update comparison without writing account data (${theme})`, async ({ page }, info) => {
    await page.goto('/game-modes/ccb');
    await setTheme(page, theme);
    const before = await page.evaluate(() => localStorage.getItem('arkpediaAccount'));
    const search = page.getByRole('combobox', { name: 'Search operators' });
    await search.fill('Thorns');
    const option = page.getByRole('option', { name: 'Thorns', exact: true });
    await expect(option.locator('img')).toBeVisible();
    await option.click();
    await editBuild(page, 'Thorns');
    const table = page.getByRole('table', { name: 'Thorns stat comparison' });
    await expect(table).toBeVisible();
    // Thorns stands on ground only, so there is no tile choice to make.
    await expect(page.getByRole('group', { name: 'Deployment tile' })).toHaveCount(0);
    const hp = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'HP', exact: true }) }).getByRole('cell').first();
    const original = await hp.innerText();
    await page.getByRole('combobox', { name: 'Operator promotion' }).click();
    await page.getByRole('option', { name: 'Elite 2', exact: true }).click();
    await page.getByRole('spinbutton', { name: 'Operator level', exact: true }).fill('90');
    await expect(hp).not.toHaveText(original);
    await page.getByRole('spinbutton', { name: 'Operator trust', exact: true }).fill('200');
    await expect(page.getByRole('combobox', { name: 'Operator module' })).toBeEnabled();
    expect(await page.evaluate(() => localStorage.getItem('arkpediaAccount'))).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await table.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`ccb-build-${theme}.png`) });
    await page.getByRole('button', { name: 'Reset to E0 Lv 1', exact: true }).click();
    await expect(hp).toHaveText(original);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Edit Thorns build' })).toBeFocused();
    // A Push Stroker can stand on either tile type, so the choice appears.
    await search.fill('Weedy');
    await page.getByRole('option', { name: 'Weedy', exact: true }).click();
    await editBuild(page, 'Weedy');
    await expect(page.getByRole('table', { name: 'Weedy stat comparison' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Deployment tile' })).toBeVisible();
  });
}

test('a team shares contracts while build and tile choices reload independently from a local preset', async ({ page }, info) => {
  test.setTimeout(60000);
  await page.goto('/game-modes/ccb');
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  const account = await page.evaluate(() => localStorage.getItem('arkpediaAccount'));
  await selectArclight(page);
  await openRisks(page);
  for (const [category, label] of [
    ['Deterioration', 'All operators on ground tiles: HP -20%, 10'],
    ['Restrictions', 'Sniper / Caster: DP cost ×2, 20'],
  ]) {
    const risks = riskDialog(page);
    const canvas = riskCanvas(page);
    const view = `View ${category} contracts`;
    if (await risks.isVisible()) {
      await risks.getByRole('button', { name: 'Categories', exact: true }).click();
      await risks.getByRole('button', { name: view, exact: true }).click();
    } else if (await canvas.isVisible()) {
      await canvas.getByRole('group', { name: 'Jump to contract category', exact: true }).getByRole('button', { name: new RegExp(`^${category}`) }).click();
    } else {
      await page.getByRole('button', { name: view, exact: true }).click();
    }
    const surface = await activeRisksSurface(page);
    const group = surface.getByRole('region', { name: category, exact: true });
    await expect(group).toBeFocused();
    await expect(surface.locator('section[aria-current="true"]')).toHaveCount(1);
    await expect(group).toHaveAttribute('aria-current', 'true');
    await group.getByRole('button', { name: label, exact: true }).click();
  }
  await closeRisks(page);
  await addOperator(page, 'Thorns');
  await editBuild(page, 'Thorns');
  const thornsHp = statCells(page, 'Thorns', 'HP');
  await expect(thornsHp.nth(2)).toHaveText(/^-/);
  await expect(statCells(page, 'Thorns', 'DP cost').nth(2)).toHaveText('—');
  const defaultHp = await thornsHp.first().innerText();
  await page.getByRole('combobox', { name: 'Operator promotion' }).click();
  await page.getByRole('option', { name: 'Elite 2', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Operator level', exact: true }).fill('90');
  await page.getByRole('spinbutton', { name: 'Operator trust', exact: true }).fill('200');
  await expect(thornsHp.first()).not.toHaveText(defaultHp);
  const builtHp = await thornsHp.first().innerText();

  await page.keyboard.press('Escape');
  await addOperator(page, 'Exusiai');
  await editBuild(page, 'Exusiai');
  await expect(statCells(page, 'Exusiai', 'HP').nth(2)).toHaveText('—');
  await expect(statCells(page, 'Exusiai', 'DP cost').nth(2)).toHaveText(/^\+/);
  await page.keyboard.press('Escape');
  await addOperator(page, 'Weedy');
  await editBuild(page, 'Weedy');
  const weedyHp = statCells(page, 'Weedy', 'HP');
  await expect(weedyHp.nth(2)).toHaveText(/^-/);
  const highTile = page.getByRole('group', { name: 'Deployment tile' }).getByRole('button', { name: 'High tile', exact: true });
  const elapsed = page.getByRole('spinbutton', { name: 'Seconds after deployment', exact: true });
  await highTile.click();
  await elapsed.fill('12');
  await expect(weedyHp.nth(2)).toHaveText('—');
  await page.keyboard.press('Escape');
  for (const name of ['Thorns', 'Exusiai', 'Weedy']) {
    await expect(teamRow(page, name).getByRole('cell')).toHaveCount(8);
  }
  await expect(teamRow(page, 'Thorns').getByRole('cell').first()).toContainText(/-\d/);
  await expect(teamRow(page, 'Exusiai').getByRole('cell').nth(4)).toContainText(/\+\d/);
  await expect(teamRow(page, 'Weedy').getByRole('cell').first()).not.toContainText(/-\d/);

  await savePreset(page, 'Build checks', 'Operators only');
  await page.keyboard.press('Escape');
  await editBuild(page, 'Thorns');
  await page.getByRole('button', { name: 'Reset to E0 Lv 1', exact: true }).click();
  await expect(thornsHp.first()).toHaveText(defaultHp);
  await page.keyboard.press('Escape');
  await editBuild(page, 'Weedy');
  await expect(highTile).toHaveAttribute('aria-pressed', 'true');
  await expect(elapsed).toHaveValue('12');

  await page.reload();
  await loadPreset(page, 'Build checks');
  await expect(page.getByLabel('Contract score', { exact: true })).toHaveText('▲ 0');
  await editBuild(page, 'Thorns');
  await expect(thornsHp.first()).toHaveText(builtHp);
  await expect(page.getByRole('spinbutton', { name: 'Operator level', exact: true })).toHaveValue('90');
  await expect(page.getByRole('spinbutton', { name: 'Operator trust', exact: true })).toHaveValue('200');
  await page.keyboard.press('Escape');
  await editBuild(page, 'Weedy');
  await expect(highTile).toHaveAttribute('aria-pressed', 'true');
  await expect(elapsed).toHaveValue('12');
  expect(await page.evaluate(() => localStorage.getItem('arkpediaAccount'))).toBe(account);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('stage limits and blocked tiles update with the selected contracts', async ({ page }) => {
  await page.goto('/game-modes/ccb');
  await selectArclight(page);
  const stage = page.getByRole('region', { name: 'Suspended Focus: Stage', exact: true });
  const deploy = stage.locator('dt').filter({ hasText: 'Deployment limit' }).locator('..').locator('dd strong');
  const dpRecovery = stage.locator('dt').filter({ hasText: 'DP per second' }).locator('..').locator('dd strong');
  const blockedTiles = stage.locator('dt').filter({ hasText: 'Blocked tiles' }).locator('..');
  const blocked = stage.locator('svg [data-blocked-tile]');

  await expect(stage.locator('svg').first()).toBeVisible();
  await expect(deploy).toHaveText('9');
  await expect(dpRecovery).toHaveText('1');
  await expect(blockedTiles.locator('dd strong')).toHaveText('0');
  await expect(blocked).toHaveCount(0);
  await expect(stage.locator('.stage-hud-limit')).toContainText('9');
  await openRisks(page);
  const board = await riskDialog(page).isVisible() ? riskDialog(page) : page.getByRole('region', { name: 'Contract board' });
  for (const category of ['Deprivation', 'Restrictions']) {
    await board.getByRole('checkbox', { name: `Select ${category} contracts`, exact: true }).check();
  }
  await board.getByRole('button', { name: 'View Deprivation contracts', exact: true }).click();
  const surface = await activeRisksSurface(page);
  await surface.getByRole('button', { name: 'Deployment limit -4, 30', exact: true }).click();
  await closeRisks(page);

  await expect(deploy).toHaveText('5');
  await expect(stage.locator('.stage-hud-limit')).toContainText('5');
  await expect(dpRecovery).toHaveText('0.5');
  await expect(blockedTiles.locator('dd strong')).toHaveText('4');
  await expect(blocked).toHaveCount(4);
});

test('the inline stage replayer applies selected contracts, syncs operator team DP, and charges DP on deployment', async ({ page }, testInfo) => {
  await page.goto('/game-modes/ccb');
  await selectArclight(page);
  await openRisks(page);
  const board = await riskDialog(page).isVisible() ? riskDialog(page) : page.getByRole('region', { name: 'Contract board' });
  // Restrictions bans four ground tiles & doubles Sniper/Caster DP, Arclight promotes the Arc Frontliner, Steel Armor fields the Traffic Towers.
  for (const category of ['Restrictions', 'Arclight', 'Steel Armor']) {
    await board.getByRole('checkbox', { name: `Select ${category} contracts`, exact: true }).check();
  }
  await closeRisks(page);

  const stage = page.getByRole('region', { name: 'Suspended Focus: Stage', exact: true });
  await expect(stage.locator('[data-blocked-tile]')).toHaveCount(4);
  // Embedded stage panel omits duplicate enemies roster and CCB mode badge.
  await expect(stage.getByRole('heading', { name: 'Enemies', exact: true })).toHaveCount(0);
  await expect(stage.getByText('Contingency Contract Battleplan', { exact: true })).toHaveCount(0);

  // Full-width enemy table reflects promoted replacement and fielded enemy.
  const enemies = page.locator('#ccb-enemies');
  await expect(enemies.getByText('Replaced by Arc Frontliner Leader', { exact: true })).toBeVisible();
  const trafficTowerRow = enemies.locator('tbody tr').filter({
    has: page.getByRole('button', { name: /Traffic Tower/ }),
  });
  await expect(trafficTowerRow).not.toHaveAttribute('data-off', 'true');

  // Adding a Supporter to the CCB Operator Team syncs it into the Stage Deploy tray with the doubled contract DP cost.
  await addOperator(page, 'Angelina');
  await stage.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(stage.getByRole('button', { name: 'Team (1)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // In Team mode, operators use their Operator Team builds so the manual E0/E1/E2 switch is hidden.
  await expect(stage.getByRole('group', { name: 'Promotion', exact: true })).toHaveCount(0);
  const angelinaTile = stage.locator('.stage-deploy-op[title*="Angelina"]');
  await expect(angelinaTile).toBeVisible();
  await expect.poll(async () => Number(await angelinaTile.locator('.stage-deploy-op-cost').innerText())).toBeGreaterThanOrEqual(28);
  // Dragging an operator keeps the fixed drag ghost centered directly on the pointer (no transformed-ancestor offset).
  if (testInfo.project.name === 'desktop') {
    await angelinaTile.scrollIntoViewIfNeeded();
    const tileBox = (await angelinaTile.boundingBox())!;
    const cx = tileBox.x + tileBox.width / 2;
    const cy = tileBox.y + tileBox.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 90, cy);
    const ghost = page.locator('.stage-drag-ghost');
    await expect(ghost).toBeVisible();
    await expect.poll(async () => {
      const b = await ghost.boundingBox();
      return b ? Math.max(Math.abs(b.x + b.width / 2 - (cx + 90)), Math.abs(b.y + b.height / 2 - cy)) : Infinity;
    }).toBeLessThanOrEqual(2);
    // Ranged highlight strokes only the raised tile face, never the 3D shadow ledge underneath,
    // and rows render top-to-bottom (highest row index first) for proper 2.5D overlap.
    const highTile = stage.locator('.stage-tile.takes-drag[data-tile-takes="ranged"]').first();
    await expect(highTile).toBeVisible();
    expect(await highTile.locator('rect').first().evaluate(rect => getComputedStyle(rect).stroke)).toBe('none');
    const faceStyle = await highTile.locator('.stage-tile-face').evaluate(rect => {
      const style = getComputedStyle(rect);
      return { stroke: style.stroke, strokeWidth: style.strokeWidth };
    });
    expect(faceStyle.stroke).toMatch(/^rgb\(/);
    expect(faceStyle.stroke).not.toBe('rgb(138, 140, 141)');
    expect(faceStyle.strokeWidth).toBe('1.6px');
    expect(Number(await stage.locator('.stage-tile').first().getAttribute('data-tile-row')))
      .toBeGreaterThan(Number(await stage.locator('.stage-tile').last().getAttribute('data-tile-row')));
    await page.mouse.up();
    await expect(ghost).toHaveCount(0);
  }
  await stage.getByRole('button', { name: 'All', exact: true }).click();
  await expect(stage.getByRole('group', { name: 'Promotion', exact: true })).toBeVisible();

  const dp = stage.locator('.stage-hud-dp-value');
  const before = Number(await dp.innerText());
  const operator = stage.locator('.stage-deploy-op:not(.short)[title*="Vanguard"]').first();
  const cost = Number(await operator.locator('.stage-deploy-op-cost').innerText());
  // A banned tile refuses the drop: no direction picker opens.
  const banned = (await stage.locator('[data-blocked-tile]').first().getAttribute('data-blocked-tile'))!.split(',');
  await operator.click();
  // The tiles that take the armed operator are outlined in a colour that can be seen (a 14% wash once hid it), never a banned one.
  const taking = stage.locator('.stage-tile.takes-drag');
  await expect(taking.first()).toBeVisible();
  expect(await taking.first().locator('rect').last().evaluate(rect => getComputedStyle(rect).stroke)).toMatch(/^rgb\(/);
  await expect(stage.locator(`.stage-tile.takes-drag[data-tile-row="${banned[0]}"][data-tile-col="${banned[1]}"]`)).toHaveCount(0);
  await stage.locator(`.stage-tile[data-tile-row="${banned[0]}"][data-tile-col="${banned[1]}"]`).click({ force: true });
  await expect(stage.locator('.stage-aim-frame')).toHaveCount(0);
  await expect(operator).toHaveAttribute('aria-pressed', 'true');
  // The direction picker is aimed with the pointer at map coordinates, which the phone's scrolled map does not
  // hold still for: the spend and refund are driven at desktop width (and unit-tested in test-deploy-dp.ts).
  if (testInfo.project.name === 'mobile') return;
  // An open ground tile takes it, and the cost leaves the DP until the operator retreats.
  const open = await stage.locator('.stage-tile[data-tile-takes]:not([data-tile-takes="none"]):not([data-tile-takes="ranged"])').evaluateAll((tiles, blocked) => {
    const tile = tiles.find(row => !blocked.includes(`${row.getAttribute('data-tile-row')},${row.getAttribute('data-tile-col')}`))!;
    return [tile.getAttribute('data-tile-row'), tile.getAttribute('data-tile-col')];
  }, await stage.locator('[data-blocked-tile]').evaluateAll(rows => rows.map(row => row.getAttribute('data-blocked-tile'))));
  const openTile = stage.locator(`.stage-tile[data-tile-row="${open[0]}"][data-tile-col="${open[1]}"]`);
  await openTile.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await openTile.click({ force: true });
  const frame = (await stage.locator('.stage-aim-frame').boundingBox())!;
  await page.mouse.click(frame.x + frame.width * 0.85, frame.y + frame.height / 2);
  await expect(dp).toHaveText(String(before - cost));
  await stage.locator('.stage-deployed-hit').click({ force: true });
  await stage.locator('.stage-deployed-off').click({ force: true });
  await expect(dp).toHaveText(String(before));
});

test('mixed blocked tiles keep the overview steady beside larger enemy portraits', async ({ page }, info) => {
  await page.goto('/game-modes/ccb');
  await selectArclight(page);
  await page.getByRole('region', { name: 'Battlefields', exact: true }).getByRole('button', { name: /Cursed Bonefield/ }).click();
  const stage = page.getByRole('region', { name: 'Cursed Bonefield: Stage', exact: true });
  const enemies = page.getByRole('region', { name: 'Enemies on this map', exact: true });
  const portrait = enemies.getByRole('button', { name: 'Bloodborn Spawn', exact: true });
  const team = page.locator('#ccb-squad');
  await expect(portrait).toBeVisible();
  await expect(stage.locator('svg').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const stageBefore = (await stage.boundingBox())!;
  const teamBefore = (await team.boundingBox())!;
  expect((await portrait.boundingBox())!.width).toBeGreaterThanOrEqual(40);

  await openRisks(page);
  const board = await riskDialog(page).isVisible() ? riskDialog(page) : page.getByRole('region', { name: 'Contract board' });
  await board.getByRole('button', { name: 'View Test criteria contracts', exact: true }).click();
  const surface = await activeRisksSurface(page);
  await surface.getByRole('button', { name: '3 map tiles become unavailable for deployment, 20', exact: true }).first().click();
  await closeRisks(page);
  await expect(stage.getByText('1 ground, 2 high', { exact: true })).toBeVisible();
  const stageAfter = (await stage.boundingBox())!;
  const teamAfter = (await team.boundingBox())!;
  expect(stageAfter.height).toBeCloseTo(stageBefore.height, 0);
  expect(teamAfter.y - stageAfter.y).toBeCloseTo(teamBefore.y - stageBefore.y, 0);
  if (info.project.name === 'desktop') {
    const enemyBox = (await enemies.boundingBox())!;
    expect(enemyBox.y).toBeGreaterThanOrEqual(stageAfter.y + stageAfter.height - 1);
    expect(enemyBox.width).toBeCloseTo((await team.boundingBox())!.width, 0);
  }
});

test('Blood-Soaked Earth labels pollution separately from contract blocks', async ({ page }) => {
  await page.goto('/game-modes/ccb');
  const battlefields = page.getByRole('region', { name: 'Battlefields', exact: true });
  await battlefields.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: /Extinguished Sins/ }).click();
  const stage = page.getByRole('region', { name: 'Blood-Soaked Earth: Stage', exact: true });
  await expect(stage.locator('[data-blocked-tile]')).toHaveCount(0);
  await stage.getByRole('button', { name: 'Legend', exact: true }).click();
  const legend = stage.locator('.stage-legend-overlay.open');
  await expect(legend).toBeVisible();
  await expect(legend.locator('.stage-legend-special').first()).toContainText('Originium Pollution');
  await expect(legend.locator('.stage-legend-special').first()).toContainText('reduces their SP recovery');
  await expect(legend.locator('.stage-legend')).toContainText('Blocked by a contract');
  await stage.getByRole('button', { name: 'Legend', exact: true }).click();
  await expect(legend).toHaveCount(0);

  const ingameButton = stage.getByRole('button', { name: 'In-game view', exact: true });
  await expect(ingameButton).toBeVisible();
  await ingameButton.click();
  await expect(ingameButton).toHaveAttribute('aria-pressed', 'true');
  await expect(stage.locator('.stage-briefing-art img[alt^="In-game view of "]')).toBeVisible();
  await ingameButton.click();
  await expect(ingameButton).toHaveAttribute('aria-pressed', 'false');
  await expect(stage.getByRole('img', { name: /^Tile map for / })).toBeVisible();
});

test('a team above 13 can be shared, imported, and loaded with its battlefield and contracts', async ({ page, context }, info) => {
  test.setTimeout(70000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/game-modes/ccb');
  await setTheme(page, info.project.name === 'mobile' ? 'dark' : 'light');
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 390, height: 715 });
  const dialog = presetsDialog(page);
  const score = page.getByLabel('Contract score', { exact: true });
  await selectArclight(page);
  await openRisks(page);
  const risks = await riskDialog(page).isVisible() ? riskDialog(page) : page.getByRole('region', { name: 'Contract board' });
  await risks.getByRole('checkbox', { name: 'Select Hostile Forces contracts' }).click();
  await closeRisks(page);
  await expect(score).not.toHaveText('▲ 0');
  const savedScore = await score.innerText();
  const names = ['Thorns', 'Weedy', 'Exusiai', 'Amiya', 'Specter', 'Saria', 'Siege', 'Hoshiguma', 'SilverAsh', 'Ifrit', 'Eyjafjalla', 'Shining', 'Nightingale', 'Texas'];
  await addOperator(page, names[0]);
  await searchOperators(page).fill(names[0]);
  await expect(page.getByRole('option', { name: names[0], exact: true })).toHaveCount(0);
  for (const name of names.slice(1)) await addOperator(page, name);
  const team = teamTable(page);
  await expect(team.getByRole('button', { name: /^Edit .+ build$/ })).toHaveCount(14);
  await expect(team.getByRole('cell')).toHaveCount(14 * 8);
  await savePreset(page, 'Équipe 墨', 'Risks + operators');
  await dialog.getByRole('button', { name: 'Share Équipe 墨', exact: true }).click();
  await expect(dialog.getByText('This preset will be shared as Anonymous.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Copy code', exact: true }).click();
  const code = await dialog.getByRole('textbox', { name: 'Share code', exact: true }).inputValue();
  await expect(dialog.getByRole('status')).toHaveText('Preset code copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  expect(code.length).toBeLessThan(2000);
  await checkPresetsFit(page);
  await savePreset(page, 'Hostile Forces', 'Risks only');
  await dialog.getByRole('button', { name: 'Remove preset Équipe 墨', exact: true }).click();
  await page.reload();
  await presetsTrigger(page).click();
  await dialog.getByRole('tab', { name: 'Import code' }).click();
  const input = dialog.getByRole('textbox', { name: 'Preset code', exact: true });
  await input.fill('ccb1.invalid');
  await dialog.getByRole('button', { name: 'Import preset', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('invalid');
  await input.fill(code);
  await dialog.getByRole('button', { name: 'Import preset', exact: true }).click();
  await expect(dialog.getByText('Imported from Anonymous', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Load Équipe 墨', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(team).toHaveCount(0);
  await expect(score).toHaveText('▲ 0');

  await addOperator(page, 'Amiya');
  await loadPreset(page, 'Hostile Forces');
  await expect(score).toHaveText(savedScore);
  await expect(team.getByRole('button', { name: /^Edit .+ build$/ })).toHaveCount(1);
  await page.getByRole('group', { name: 'Rotating sites' }).getByRole('button').first().click();
  await expect(score).toHaveText('▲ 0');
  await loadPreset(page, 'Équipe 墨');
  await expect(score).toHaveText(savedScore);
  await expect(team.getByRole('button', { name: /^Edit .+ build$/ })).toHaveCount(14);
  await expect(team.getByRole('cell')).toHaveCount(14 * 8);
  await editBuild(page, 'Texas');
  await expect(operatorTable(page, 'Texas')).toBeVisible();
});

test('an Arkpedia username travels with a code only when the creator opts in', async ({ page }, info) => {
  const profile = { username: 'TestCreator#1234', friendTag: null, friendServer: null };
  await page.route('**/api/cloud-account', route => route.fulfill({ json: {
    user: { id: 'test-creator', name: 'Private Provider Name' }, profile, linkedProviders: ['google'],
    linkedAccounts: [], syncReviewed: true, revision: 0, gameSync: false, personalSync: false,
    historySync: false, paused: false, data: {}, providers: ['google'],
  } }));
  await page.goto('/game-modes/ccb');
  await setTheme(page, info.project.name === 'mobile' ? 'light' : 'dark');
  const dialog = presetsDialog(page);
  await savePreset(page, 'Attribution test', 'Risks only');
  await dialog.getByRole('button', { name: 'Share Attribution test' }).click();
  const consent = dialog.getByRole('checkbox', { name: `Include my Arkpedia name (${profile.username})` });
  await expect(consent).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Copy code', exact: true }).click();
  const output = dialog.getByRole('textbox', { name: 'Share code', exact: true });
  const anonymous = await output.inputValue();
  expect(JSON.parse(inflateRawSync(Buffer.from(anonymous.split('.')[1], 'base64url')).toString())).not.toHaveProperty('creator');
  await consent.check();
  await dialog.getByRole('button', { name: 'Copy code', exact: true }).click();
  const named = await output.inputValue();
  const payload = inflateRawSync(Buffer.from(named.split('.')[1], 'base64url')).toString();
  expect(JSON.parse(payload)).toHaveProperty('creator', profile.username);
  expect(payload).not.toContain('Private Provider Name');
  expect(payload).not.toContain('test-creator');
  await dialog.getByRole('tab', { name: 'Import code' }).click();
  await dialog.getByRole('textbox', { name: 'Preset code', exact: true }).fill(named);
  await dialog.getByRole('button', { name: 'Import preset', exact: true }).click();
  await expect(dialog.getByText(`Imported from ${profile.username}`, { exact: true })).toBeVisible();
  await checkPresetsFit(page);
});

test('the old bookmark redirects and a failed catalogue download can be retried', async ({ page }) => {
  let attempts = 0;
  await page.route('**/_ccb/catalogue-*.json', route => {
    if (++attempts === 1) return route.fulfill({ status: 503 });
    return route.continue();
  });
  await page.goto('/ccb#ccb-squad');
  await expect(page).toHaveURL(/\/game-modes\/ccb#ccb-squad$/);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('The battleplan could not load.');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Battlefields' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Search operators' })).toBeInViewport();
});

test('operator suggestions stay visible when the search is at the bottom of the viewport', async ({ page }) => {
  await page.goto('/game-modes/ccb');
  const search = page.getByRole('combobox', { name: 'Search operators' });
  await search.evaluate(input => {
    const { bottom } = input.getBoundingClientRect();
    window.scrollBy(0, bottom - window.innerHeight + 8);
  });
  await search.fill('Thorns');
  const option = page.getByRole('option', { name: 'Thorns', exact: true });
  await expect(option).toBeInViewport();
  await option.click();
  await expect(teamTable(page).getByRole('button', { name: 'Edit Thorns build' })).toBeVisible();
});

for (const route of ['/game-modes/ccb', '/game-modes/hcm']) {
  test(`the map player arrives without moving the operator search on ${route}`, async ({ page }, testInfo) => {
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/stage-detail/*.json', async request => { await held; await request.continue(); });
    await page.goto(route);
    const search = page.getByRole('combobox', { name: 'Search operators' });
    await expect(page.locator('[data-stage-loading]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const top = () => search.evaluate(input => input.getBoundingClientRect().top + window.scrollY);
    const before = await top();
    release();
    await expect(page.locator('.stage-embedded')).toBeVisible();
    await expect(page.locator('[data-stage-loading]')).toHaveCount(0);
    // A phone's map is as tall as its battlefield is, so its room is close rather than exact.
    expect(Math.abs(await top() - before)).toBeLessThanOrEqual(testInfo.project.name === 'mobile' ? 60 : 2);
  });
}

test('switching Matrix indicators on does not resize the board beside its readout', async ({ page }, testInfo) => {
  // One column on a phone: the readout is in the flow there and grows downward under the rows.
  test.skip(testInfo.project.name === 'mobile', 'the readout sits beside the rows only at desktop width');
  await page.goto('/game-modes/hcm');
  const board = page.locator('section[class*="Matrix_board"]');
  await expect(board).toBeVisible();
  // The layout box, not the painted one: the board's entrance (motion.css) transforms it while it plays.
  const layoutHeight = () => board.evaluate(element => (element as HTMLElement).offsetHeight);
  const height = await layoutHeight();
  const tiles = board.locator('button[aria-pressed="false"]:not([disabled])');
  for (let left = await tiles.count(); left > 0; left -= 1) await tiles.first().click();
  await expect(board.getByRole('button', { pressed: true }).first()).toBeVisible();
  expect(Math.abs(await layoutHeight() - height)).toBeLessThanOrEqual(1);
});

test('a Matrix indicator that fields enemies puts them on the inline stage replayer map', async ({ page, request }) => {
  // The map placement needs the importer's renumbered conditional routes (arkpedia-data, 2026-12-02); on records
  // pulled before that release the catalogue says so and the stage view places none.
  const manifest = await (await request.get('/_ccb/manifest.json')).json() as { catalogueUrl: string };
  const catalogue = await (await request.get(manifest.catalogueUrl)).json() as { hiddenSpawnsPlaced: boolean };
  test.skip(!catalogue.hiddenSpawnsPlaced, 'the pulled records predate the renumbered conditional routes');
  await page.goto('/game-modes/hcm');
  await page.locator('button[class*="Matrix_batch"]').filter({ hasText: '#1' }).click();
  await page.locator('button[class*="Matrix_stage"]').filter({ hasText: '7-18' }).click();
  const stage = page.getByRole('region', { name: 'Death of a Patriot: Stage', exact: true });
  const counter = stage.locator('.stage-hud-corner').first();
  // Nothing has arrived at 0:00 under the base indicators.
  await expect(counter).toContainText('0/29');
  // "Guerrilla Herald Leaders and Guerrilla Shieldguard Leaders will appear at start": nine of them, standing on the map.
  await page.locator('section[class*="Matrix_board"]').getByRole('button', { name: /Guerrilla Shieldguard Leaders> will appear at start/ }).click();
  await expect(counter).toContainText('9/38');
  const enemies = page.locator('#ccb-enemies');
  const shieldguardRow = enemies.locator('tbody tr').filter({ has: page.getByRole('button', { name: 'Guerrilla Shieldguard Leader', exact: true }) });
  await expect(shieldguardRow).not.toHaveAttribute('data-off', 'true');
});

test('the 2D replayer steps waves and desktop RiskCanvas jumps between categories', async ({ page }, testInfo) => {
  await page.goto('/game-modes/ccb');
  await selectArclight(page);
  const stage = page.getByRole('region', { name: 'Suspended Focus: Stage', exact: true });
  const clock = stage.locator('.stage-clock');
  await expect(clock).toContainText('0:00');
  await stage.getByRole('button', { name: 'Next wave', exact: true }).click();
  await expect(clock).not.toContainText(/^0:00/);
  await stage.getByRole('button', { name: 'Step forward 5 seconds', exact: true }).click();
  await stage.getByRole('button', { name: 'Step back 5 seconds', exact: true }).click();
  await stage.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(clock).toContainText('0:00');

  if (testInfo.project.name !== 'desktop') return;
  await page.getByRole('button', { name: 'Expand risks canvas', exact: true }).click();
  const canvas = riskCanvas(page);
  await expect(canvas).toBeVisible();
  const restrictionsChip = canvas.getByRole('group', { name: 'Jump to contract category', exact: true }).getByRole('button', { name: /^Restrictions/ });
  await restrictionsChip.click();
  await expect(restrictionsChip).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas.getByRole('region', { name: 'Restrictions', exact: true })).toBeFocused();
  // Smooth cursor-anchored pinch/Ctrl+wheel zoom: small deltaY zooms gently and shifts transform toward cursor.
  await canvas.getByRole('button', { name: 'Reset', exact: true }).click();
  const viewport = canvas.locator('[data-ccb-canvas-viewport]');
  const stageEl = canvas.locator('[data-ccb-canvas-stage]');
  const box = (await viewport.boundingBox())!;
  await viewport.dispatchEvent('wheel', {
    ctrlKey: true,
    deltaY: -10,
    clientX: box.x + box.width * 0.75,
    clientY: box.y + box.height * 0.75,
  });
  await expect.poll(async () => {
    const t = await stageEl.evaluate(el => (el as HTMLElement).style.transform);
    const match = t.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0(?:px)?\)\s*scale\(([-\d.]+)\)/);
    return match ? Number(match[3]) : 1;
  }).toBeGreaterThan(1.01);
  const transformAfter = await stageEl.evaluate(el => (el as HTMLElement).style.transform);
  const parsed = transformAfter.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0(?:px)?\)\s*scale\(([-\d.]+)\)/)!;
  const [, tx, ty, tz] = parsed.map(Number);
  expect(tz).toBeLessThan(1.05);
  expect(tx).toBeLessThan(0);
  expect(ty).toBeLessThan(0);
  await canvas.getByRole('button', { name: '« Back to map', exact: true }).click();
  await expect(canvas).toHaveCount(0);
  await expect(stage).toBeVisible();
});

for (const route of ['/game-modes/ccb', '/game-modes/hcm']) {
  test(`battlefield arrow keys move focus before selection on ${route}`, async ({ page }) => {
    await page.goto(route);
    const buttons = page.locator('#ccb-battlefields > :first-child button');
    await expect(buttons.nth(1)).toBeVisible();
    const before = await buttons.evaluateAll(rows => rows.map(row => row.getAttribute('aria-pressed')));
    await buttons.first().press('ArrowRight');
    await expect(buttons.nth(1)).toBeFocused();
    expect(await buttons.evaluateAll(rows => rows.map(row => row.getAttribute('aria-pressed')))).toEqual(before);
    await page.keyboard.press('ArrowLeft');
    await expect(buttons.first()).toBeFocused();
  });
}
