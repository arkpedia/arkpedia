import { expect, test, type Page } from '@playwright/test';

test('searches the full roster and plots SP-ready recasts on the Damage Timeline', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  await add.fill('Adnachiel');
  const marksman = page.getByRole('option', { name: 'Adnachiel', exact: true });
  await expect(marksman).toHaveAccessibleDescription('3★, Marksman');
  await expect(marksman.locator('img')).toHaveAttribute('src', /Adnachiel/);
  await expect(marksman.locator('[role="img"][title="Marksman"]')).toBeVisible();
  await add.press('Escape');

  await add.fill('Ulpianus');
  await page.getByRole('option', { name: 'Ulpianus', exact: true }).click();
  const enemy = page.getByRole('combobox', { name: 'Find enemy', exact: true });
  await enemy.fill('enemy_10009_sggem');
  await page.getByRole('option', { name: /^Crystal/ }).click();
  await enemy.fill('Patriot');
  const patriot = page.getByRole('option', { name: /^Patriot PT/ });
  await expect(patriot.locator('img')).toHaveAttribute('src', /Patriot\.webp/);
  await patriot.click();

  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.getByRole('combobox', { name: 'Patriot fight', exact: true }).click();
  await page.getByRole('option', { name: 'Full fight', exact: true }).click();
  await page.getByRole('combobox', { name: 'Skill timing', exact: true }).click();
  await page.getByRole('option', { name: 'Repeat when ready', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Earliest cast (s)', exact: true }).fill('0');
  const results = page.getByRole('group', { name: 'Damage timeline results' });
  const inspect = page.getByRole('slider', { name: 'Inspect time', exact: true });
  await results.locator('summary').click();
  await expect(results).toContainText('3 activations · 20 initial SP · 25 SP per cast');
  await inspect.fill('55');
  await expect(results).toContainText('Anchor throw at 55 s · 0 damage (invulnerable)');
  await inspect.fill('105');
  await expect(results).toContainText('Anchor throw at 105 s · 8,798.24 damage');
});
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

test('repeats attack and hit recovery with the selected enemy’s cadence or a custom interval', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  const chart = page.locator('#damage-comparison');
  const timing = chart.getByRole('combobox', { name: 'Skill timing', exact: true });
  const interval = chart.getByRole('spinbutton', { name: 'Hit interval (s)', exact: true });
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  await add.fill('Exusiai');
  await page.getByRole('option', { name: 'Exusiai', exact: true }).click();
  await page.getByRole('button', { name: /^S1.*Charging Mode/ }).click();
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  await timing.press('Enter');
  await page.getByRole('option', { name: 'Repeat when ready', exact: true }).click();
  await results.locator('summary').click();
  await expect(results).toContainText('Offensive Recovery · 1 SP per attack');
  await expect(interval).toHaveCount(0);

  await add.fill('Hoshiguma the Breacher');
  await page.getByRole('option', { name: 'Hoshiguma the Breacher', exact: true }).click();
  await page.getByRole('button', { name: /^S1.*Bitter Karma/ }).click();
  await results.locator('summary').filter({ hasText: 'Hoshiguma' }).click();
  await expect(results).toContainText('0 activations · 0 initial SP · 15 SP per cast');
  await interval.fill('1');
  await expect(results).toContainText('Next cast at 15 s');
  await interval.fill('2');
  await expect(results).toContainText('Next cast at 30 s');

  const enemy = page.getByRole('combobox', { name: 'Find enemy', exact: true });
  await enemy.fill('Patriot');
  await page.getByRole('option', { name: /^Patriot PT/ }).click();
  await interval.fill('');
  await expect(interval).toHaveAttribute('placeholder', '4');
  await expect(interval).toHaveAccessibleDescription(/4 s using the enemy’s basic attack cadence/);
  await expect(results).toContainText('0 activations · 0 initial SP · 15 SP per cast');
  await timing.click();
  await page.getByRole('option', { name: 'One activation', exact: true }).click();
  await expect(interval).toHaveCount(0);
});

async function capturePngWords(page: Page) {
  // Capture the words sent to the real PNG canvas, independent of the on-page results.
  await page.evaluate(() => {
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      this.canvas.dataset.words = (this.canvas.dataset.words ?? '') + ' ' + args[0];
      paint.apply(this, args);
    };
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      document.body.dataset.exported = this.dataset.words;
      encode.apply(this, args);
    };
  });
}

test('Timeline keeps live rates visible while per-operator timing details expand independently', async ({ page, isMobile }) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/dps-calculator');
  const chart = page.locator('#damage-comparison');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const [name, slot] of [['Qiubai', 3], ['Typhon', 2], ['Puzzle', 2]] as const) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('article').filter({ hasText: name }).getByRole('button', { name: new RegExp('^S' + slot) }).click();
  }
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  const inspect = chart.getByRole('slider', { name: 'Inspect time', exact: true });
  const qiubai = results.locator('summary').filter({ hasText: 'Qiubai' });
  const typhon = results.locator('summary').filter({ hasText: 'Typhon' });
  const puzzle = results.locator('summary').filter({ hasText: 'Puzzle' });
  const window = results.getByText('Skill timing · 5–35 s (30 s)', { exact: true });
  await expect(results.locator('details[open]')).toHaveCount(0);
  await expect(window).toBeHidden();
  await expect(qiubai).toContainText('0/8 stacks');
  await expect(qiubai).toContainText('732.55 DPS');
  await expect(typhon).toContainText('Partial estimate');
  await expect(chart).not.toContainText('MAR-Y');
  const fixed = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: 'Damage breakdown · Fixed estimate' }) });
  await expect(fixed.locator('table')).toBeHidden();
  await fixed.locator('summary').first().press('Enter');
  await expect(fixed.locator('table')).toBeVisible();
  await expect(fixed.locator('table')).toContainText('Qiubai');
  await fixed.locator('summary').first().press('Space');
  await expect(fixed.locator('table')).toBeHidden();
  await expect(page.getByRole('article').first()).toContainText('Maximum ASPD stacks (Fixed estimate)');
  await qiubai.press('Enter');
  await expect(qiubai).toBeFocused();
  await expect(window).toBeVisible();
  await expect(results.locator('details[open]')).toHaveCount(1);
  await inspect.fill('6.5');
  await expect(qiubai).toContainText('1/8 stacks');
  await expect(qiubai).toContainText('816.27 DPS');
  await expect(inspect).toHaveAttribute('aria-valuetext', /6.5 seconds.*Qiubai.*816.27 DPS.*1\/8 stacks/);
  await expect(typhon).toContainText('4/5 stacks');
  await expect(puzzle).toContainText('3/10 stacks');
  await expect(window).toBeVisible();
  await expect(results.getByText('Dedicated model', { exact: true })).toBeVisible();
  expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await qiubai.press('Space');
  await expect(qiubai).toBeFocused();
  await expect(window).toBeHidden();
  await inspect.fill('17');
  await expect(qiubai).toContainText('8/8 stacks');
  await expect(puzzle).toContainText('Normal attacks');
  await expect(puzzle).toContainText('10/10 stacks');
  await inspect.fill('6.5');
  await capturePngWords(page);
  for (const view of ['Condensed', 'Detailed']) {
    await chart.getByRole('button', { name: view + ' PNG', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: view + ' PNG preview' });
    await expect(dialog.getByRole('img')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-exported', /1\/8 stacks.*4\/5 stacks.*3\/10 stacks/);
    await expect(page.locator('body')).not.toHaveAttribute('data-exported', /Maximum ASPD stacks|45,109/);
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
});

test('Exusiai MAR-Y gains DEF ignore per hit on Timeline without changing the selected stacks', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Exusiai');
  await page.getByRole('option', { name: 'Exusiai', exact: true }).click();
  await page.getByRole('button', { name: 'Edit build', exact: true }).click();
  await page.getByRole('combobox', { name: 'Module', exact: true }).click();
  await page.getByRole('option', { name: 'MAR-Y · Lv 3', exact: true }).click();
  const chart = page.locator('#damage-comparison');
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  const inspect = chart.getByRole('slider', { name: 'Inspect time', exact: true });
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  await inspect.fill('5');
  await expect(results).toContainText('5/25 stacks · 50 DEF ignored');
  await inspect.fill('6.5');
  await expect(results).toContainText('15/25 stacks · 150 DEF ignored');
  await expect(inspect).toHaveAttribute('aria-valuetext', /Exusiai.*DPS.*15\/25 stacks · 150 DEF ignored/);
  await inspect.fill('7.8');
  await expect(results).toContainText('25/25 stacks · 250 DEF ignored');
  await inspect.fill('0');
  await expect(results).toContainText('0/25 stacks · 0 DEF ignored');
  await chart.getByRole('button', { name: 'At target', exact: true }).click();
  await expect(page.getByRole('article').filter({ hasText: 'Exusiai' })).toContainText('DEF ignore stacks · 0');
});

test('explains missing timelines and keeps calculation notes behind their disclosure', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Mr. Nothing');
  await page.getByRole('option', { name: 'Mr. Nothing', exact: true }).click();
  await page.getByRole('button', { name: /^S2/ }).click();
  await page.getByRole('article').locator('summary').filter({ hasText: 'Combat conditions' }).click();
  await page.getByRole('combobox', { name: 'Skill effect', exact: true }).click();
  await page.getByRole('option', { name: 'Average first roll', exact: true }).click();
  const chart = page.locator('#damage-comparison');
  const support = chart.getByText(/Timeline supports normal attacks/);
  await expect(support).toBeHidden();
  await chart.getByText('Timeline unavailable', { exact: true }).press('Enter');
  await expect(support).toBeVisible();
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill("Wiš'adel");
  await page.getByRole('option', { name: "Wiš'adel", exact: true }).click();
  await page.getByRole('article').last().getByRole('button', { name: /^S3/ }).click();
  await expect(chart.getByRole('button', { name: 'Timeline', exact: true })).toBeVisible();
  const result = chart.getByRole('group', { name: 'Selected target results' });
  await expect(result.getByText('Partial estimate', { exact: true }).last()).toBeVisible();
  const estimate = result.getByText(/6 ammo for 6 volleys/);
  const note = result.getByText(/While ammunition lasts/);
  await expect(estimate).toBeHidden();
  await expect(note).toBeHidden();
  await result.getByText('How this was calculated').last().press('Space');
  await expect(estimate).toBeVisible();
  await expect(note).toBeVisible();
});

test('scrubs trait charge, self HP, special ammunition and incoming counterattacks', async ({ page, isMobile }) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'dark' : 'light');
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const [name, slot] of [['Młynar', 3], ["Wiš'adel", 3], ['Bubble', 2], ['Utage', 2]] as const) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('article').last().getByRole('button', { name: new RegExp('^S' + slot) }).click();
  }
  const chart = page.locator('#damage-comparison');
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  const row = (name: string) => results.locator('summary').filter({ hasText: name });
  const inspect = chart.getByRole('slider', { name: 'Inspect time', exact: true });
  const hits = chart.getByRole('spinbutton', { name: 'Hit interval (s)' });
  await expect(row('Młynar')).toContainText('Trait 5/40 s');
  await expect(row("Wiš'adel")).toContainText('6/6 ammo');
  await expect(row('Bubble').locator('strong')).toHaveText('0 DPS');
  await hits.fill('2');
  await expect(row('Bubble').locator('strong')).toHaveText('196 DPS');
  await inspect.fill('0');
  // Utage pays half HP, then recovers 70 HP on the deployment strike.
  await expect(row('Utage')).toContainText('52.03% HP');
  await expect(row('Młynar')).toContainText('Trait 0/40 s');
  await inspect.fill('6');
  await expect(row("Wiš'adel")).toContainText('5/6 ammo');
  await expect(row('Młynar')).toContainText('Trait 5/40 s');
  await inspect.fill('36');
  await expect(row('Młynar')).toContainText('Trait 3/40 s');
  await row('Utage').press('Enter');
  await expect(results.getByText(/HP includes self-healing/)).toBeVisible();
  expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('scrubbing shows timed cuts, Cold, shatter, reloads and the post-skill attack pause', async ({ page, isMobile }) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const [name, slot] of [['Blaze', 3], ['Gnosis', 3], ['Ray', 3], ['Specter', 2]] as const) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('article').last().getByRole('button', { name: new RegExp('^S' + slot) }).click();
  }
  const chart = page.locator('#damage-comparison');
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  const row = (name: string) => results.locator('summary').filter({ hasText: name });
  const inspect = chart.getByRole('slider', { name: 'Inspect time', exact: true });
  await expect(row('Blaze')).toContainText('498.33 DPS');
  await expect(row('Ray')).toContainText('Reloading');
  await expect(row('Ray')).toContainText('5/8 ammo');
  await inspect.fill('5.5');
  await expect(row('Gnosis')).toContainText('Cold');
  await inspect.fill('6.5');
  await expect(row('Gnosis')).toContainText('Frozen');
  await expect(row('Ray')).toContainText('7/8 ammo');
  await expect(row('Ray')).not.toContainText('Reloading');
  await inspect.fill('14');
  await expect(row('Blaze')).toContainText('5,540 DPS');
  await expect(row('Blaze')).toContainText('Finishing hit');
  await inspect.fill('18');
  await expect(row('Gnosis')).toContainText('Finishing hit');
  await row('Gnosis').press('Enter');
  await expect(results.getByText('Finishing hit at 18 s · 4,574.25 damage')).toBeVisible();
  await inspect.fill('20');
  await expect(row('Specter')).toContainText('Attacks paused');
  await expect(row('Specter').locator('strong')).toHaveText('0 DPS');
  await inspect.fill('30');
  await expect(row('Specter')).toContainText('Normal attacks');
  expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('keeps build actions clear of the music player at the bottom of a phone screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone layout only');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dps-calculator');
  for (const name of ['Exusiai', 'Qiubai']) {
    await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill(name);
    await page.getByRole('option', { name, exact: true }).tap();
  }
  const card = page.getByRole('article').filter({ hasText: 'Qiubai' });
  await card.getByRole('button', { name: /^S3/ }).tap();
  const menu = card.getByRole('button', { name: 'More build actions' });
  await menu.evaluate(el => {
    const rect = el.getBoundingClientRect();
    scrollBy({ top: rect.top + rect.height / 2 - innerHeight + 38, behavior: 'instant' });
  });
  await expect.poll(() => menu.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    return y >= innerHeight - 40 && y < innerHeight && el.contains(document.elementFromPoint(rect.left + rect.width / 2, y));
  })).toBe(true);
  await menu.tap();
  await expect(page.getByRole('button', { name: 'Duplicate', exact: true })).toBeVisible();
});

test('lists every skill for a build and updates its damage with the effective target count', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  await add.fill('SilverAsh');
  await page.getByRole('option', { name: 'SilverAsh', exact: true }).click();
  const powerStrike = page.getByRole('button', { name: /S1.*Power Strike/ });
  const slash = page.getByRole('button', { name: /S3.*Truesilver Slash/ });
  await expect(powerStrike).toBeVisible();
  await expect(page.getByRole('button', { name: /S2.*Rules of Survival/ })).toBeVisible();
  await expect(slash.locator('img')).toHaveAttribute('src', /Truesilver/);
  await slash.press('Enter');
  await expect(slash).toHaveAttribute('aria-pressed', 'true');
  const targets = page.getByRole('spinbutton', { name: 'Targets hit', exact: true });
  await expect(targets).toHaveAttribute('max', '6');
  const dps = page.getByRole('row').filter({ hasText: '#1 SilverAsh' }).getByRole('cell').nth(1);
  const singleTarget = Number((await dps.innerText()).replaceAll(',', ''));
  await targets.fill('6');
  await expect.poll(async () => Math.abs(Number((await dps.innerText()).replaceAll(',', '')) - singleTarget * 6))
    .toBeLessThan(0.04);
  await slash.click();
  await expect(targets).toHaveValue('6');
  await powerStrike.click();
  await expect(targets).toHaveCount(0);
  const skillDetails = page.getByRole('button', { name: 'Skill details', exact: true });
  await skillDetails.press('Enter');
  await expect(page.getByRole('region', { name: 'Skill details' }).getByText(/Increases the ATK of next attack/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(skillDetails).toBeFocused();
});

test('inspects the opening hit and skill window against custom stats and an enemy preset', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator' }).fill('Ulpianus');
  await page.getByRole('option', { name: 'Ulpianus', exact: true }).click();
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();

  const results = page.getByRole('group', { name: 'Damage timeline results' });
  await results.locator('summary').click();
  await expect(results).toContainText('Custom target · 5 s');
  await expect(results.locator('summary strong')).toHaveText('11,312.8 DPS');
  await expect(results.locator('summary')).toContainText('Anchor throw');
  await expect(results).toContainText('Anchor throw at 5 s · 9,098.24 damage');
  await expect(results).toContainText('Skill DPS 2,214.56 · 5–30 s (25 s)');

  const time = page.getByRole('slider', { name: 'Inspect time' });
  await time.press('Home');
  await expect(results.locator('summary strong')).toHaveText('499.6 DPS');
  await expect(results.locator('summary')).toContainText('Normal attacks');
  await time.press('End');
  await expect(results.locator('summary strong')).toHaveText('499.6 DPS');
  await expect(results.locator('summary')).toContainText('Normal attacks');
  await page.getByRole('spinbutton', { name: 'Activate skill at (s)' }).fill('10');
  await expect(results).toContainText('Skill DPS 2,214.56 · 10–35 s (25 s)');

  await page.getByRole('combobox', { name: 'Find enemy' }).fill('Patriot');
  await page.getByRole('option', { name: /^Patriot/ }).first().click();
  const form = page.getByRole('combobox', { name: 'Enemy form', exact: true });
  const def = page.getByRole('spinbutton', { name: 'DEF', exact: true });
  await expect(form).toContainText('Marching');
  await expect(def).toHaveValue('2100');
  await expect(results).toContainText(/Patriot .*Marching · 10 s/);
  await expect(results).toContainText('7,398.24 damage');
  await form.press('Enter');
  await form.press('End');
  await form.press('Enter');
  await expect(form).toContainText('Ruination');
  await expect(def).toHaveValue('700');
  await expect(results).toContainText(/Patriot .*Ruination · 10 s/);
  await expect(results).toContainText('8,798.24 damage');
  await page.getByRole('combobox', { name: 'Enemy level', exact: true }).click();
  await page.getByRole('option', { name: '1', exact: true }).click();
  await expect(results).toContainText('Lv 1 · Ruination · 10 s');
  await page.getByRole('button', { name: 'Customize', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(def).toHaveValue('700');
  await def.fill('517');
  await expect(results).toContainText('Custom target · 10 s');
  await expect(results).toContainText('Anchor throw at 10 s · 8,981.24 damage');
  await page.getByRole('button', { name: 'Detailed PNG', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Detailed PNG preview' }).getByRole('img')).toBeVisible();
});

test('applies selectable RES states for other enemies and identifies base-only records', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator' }).fill('Amiya');
  await page.getByRole('option', { name: 'Amiya', exact: true }).click();
  await page.getByRole('button', { name: /^S1/ }).click();
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  const enemy = page.getByRole('combobox', { name: 'Find enemy', exact: true });
  const form = page.getByRole('combobox', { name: 'Enemy form', exact: true });
  const res = page.getByRole('spinbutton', { name: 'RES', exact: true });
  const result = page.getByRole('group', { name: 'Damage timeline results' });
  await enemy.fill('Dublinn Sniffer Hound');
  await page.getByRole('option', { name: /^Dublinn Sniffer Hound (?!Pro)/ }).first().click();
  await expect(res).toHaveValue('70');
  await expect(result).toContainText('Refraction active');
  const active = await result.locator('strong').innerText();
  await form.click();
  await page.getByRole('option', { name: 'Silenced', exact: true }).click();
  await expect(res).toHaveValue('0');
  await expect(result.locator('strong')).not.toHaveText(active);
  await expect(result).toContainText('Enemy HP');
  await page.getByRole('combobox', { name: 'Enemy fight', exact: true }).click();
  await page.getByRole('option', { name: 'Manual form change', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Form changes at (s)' }).fill('1');
  await expect(page.getByLabel('Enemy phase times')).toContainText('Silenced 0–1 s · Refraction active from 1 s');
  await expect(result).toContainText('Refraction active · 0 DEF · 70 RES');
  await enemy.fill('Manfred');
  await page.getByRole('option', { name: /^Manfred/ }).first().click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText('Only base defenses are available.', { exact: false })).toBeVisible();
});

test('shows Patriot’s full fight on the damage timeline with invulnerability and phase defenses', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Ulpianus');
  await page.getByRole('option', { name: 'Ulpianus', exact: true }).click();
  await page.getByRole('combobox', { name: 'Find enemy', exact: true }).fill('Patriot');
  await page.getByRole('option', { name: /^Patriot PT/ }).first().click();
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  const fight = page.getByRole('combobox', { name: 'Patriot fight', exact: true });
  await fight.click();
  await page.getByRole('option', { name: 'Full fight', exact: true }).click();
  const timing = page.getByRole('combobox', { name: 'Phase timing', exact: true });
  await expect(timing).toContainText('Automatic');
  const results = page.getByRole('group', { name: 'Damage timeline results' });
  await results.locator('summary').click();
  await expect(results).toContainText('Enemy HP 37,436.86 / 45,000');
  await expect(page.getByLabel('Enemy phase times')).toContainText('Marching 0–29.4 s');
  await page.getByRole('slider', { name: 'Inspect time', exact: true }).fill('31');
  await expect(results).toContainText('Enemy HP 0 / 45,000');
  await page.getByRole('slider', { name: 'Inspect time', exact: true }).fill('90');
  await expect(results).toContainText('Enemy HP 45,000 / 45,000');
  await timing.click();
  await page.getByRole('option', { name: 'Manual', exact: true }).click();
  const marching = page.getByRole('spinbutton', { name: 'Marching ends (s)', exact: true });
  await marching.fill('12');
  await expect(page.getByText('Marching 0–12 s · Revival 12–72 s · Ruination from 72 s · Damage resumes at 87 s')).toBeVisible();
  const time = page.getByRole('slider', { name: 'Inspect time', exact: true });
  await time.fill('5');
  await expect(results).toContainText('Marching · 2,100 DEF · 90 RES');
  await expect(results).toContainText('7,398.24 damage');
  await time.fill('12');
  await expect(results).toContainText('Revival · Invulnerable');
  await expect(results.locator('summary strong')).toHaveText('0 DPS');
  await expect(results.locator('summary')).toContainText('Target invulnerable');
  await time.fill('72');
  await expect(results).toContainText('Ruination · 700 DEF · 45 RES · Invulnerable');
  await expect(results.locator('summary strong')).toHaveText('0 DPS');
  await expect(results.locator('summary')).toContainText('Target invulnerable');
  await time.fill('87');
  await expect(results.locator('summary strong')).toHaveText('379.6 DPS');
  await expect(results.locator('summary')).toContainText('Normal attacks');
  await page.getByRole('spinbutton', { name: 'Activate skill at (s)', exact: true }).fill('86');
  await expect(results).toContainText('Anchor throw at 86 s · 0 damage (invulnerable)');
  await time.fill('87');
  await expect(results.locator('summary strong')).toHaveText('2,094.56 DPS');
  await expect(results.locator('summary')).toContainText('Skill active');
  await marching.fill('120');
  await expect(time).toHaveAttribute('max', '240');
  await page.getByRole('button', { name: 'Detailed PNG', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Detailed PNG preview' }).getByRole('img')).toBeVisible();
  await page.getByRole('dialog').press('Escape');
  await fight.click();
  await page.getByRole('option', { name: 'Selected form', exact: true }).click();
  await expect(marching).toHaveCount(0);
  await expect(time).toHaveAttribute('max', '45');
});

test('uses the selected HP source for another enemy’s automatic threshold transition', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const name of ['Ulpianus', 'Amiya']) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  }
  await page.getByRole('combobox', { name: 'Find enemy', exact: true }).fill('Talulah');
  await page.getByRole('option', { name: /^Talulah TA\b/ }).first().click();
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.getByRole('combobox', { name: 'Enemy fight', exact: true }).click();
  await page.getByRole('option', { name: 'Full fight', exact: true }).click();
  const chart = page.getByRole('group', { name: 'Damage timeline results' });
  const source = page.getByRole('combobox', { name: 'HP source', exact: true });
  await expect(chart).toContainText('Enemy HP 39,303.76 / 50,000 · #1 Ulpianus');
  const before = await page.getByLabel('Enemy phase times').innerText();
  await source.click();
  await page.getByRole('option', { name: /^#2 Amiya/ }).click();
  await expect(chart).not.toContainText('39,303.76');
  await expect(page.getByRole('slider', { name: 'Inspect time' })).toHaveAttribute('aria-valuetext', /#2 Amiya.*DPS.*enemy HP/);
  await expect(page.getByLabel('Enemy phase times')).not.toHaveText(before);
  await page.getByRole('slider', { name: 'Inspect time', exact: true }).fill('30');
  await expect(chart).toContainText('Below half HP · 1,400 DEF · 90 RES');
});

test('downloads the zoomed comparison as condensed and detailed PNGs', async ({ page }, info) => {
  await page.goto('/dps-calculator');
  const empty = page.getByText('Add an operator to compare damage or healing.');
  await expect(empty).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove', exact: true })).toHaveCount(0);
  const search = page.getByRole('combobox', { name: 'Add operator' });
  await search.fill('Tragodia');
  await search.press('ArrowDown');
  await search.press('Enter');
  const cards = page.getByRole('article').filter({ has: page.getByRole('button', { name: 'More build actions' }) });
  await expect(cards.first()).toContainText('#1 ·');
  await cards.first().getByRole('button', { name: 'More build actions' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await page.keyboard.press('Escape');
  await expect(cards.nth(1)).toContainText('#2 ·');
  await cards.first().getByRole('button', { name: 'Remove' }).click();
  await expect(cards.first()).toContainText('#1 ·');
  await expect(page.getByRole('rowheader', { name: /#1 Tragodia S2 M3 Blood’s Whisper/ })).toBeVisible();
  await expect(empty).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Measure', exact: true }).click();
  await page.getByRole('option', { name: 'Time to first burst (s)', exact: true }).click();
  await page.getByText('Chart settings', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Vertical zoom', exact: true }).click();
  await page.getByRole('option', { name: '30 s window', exact: true }).click();
  let height = 0;
  for (const view of ['Condensed', 'Detailed']) {
    await page.getByRole('button', { name: view + ' PNG', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: view + ' PNG preview' });
    const picture = dialog.getByRole('img');
    await expect(picture).toBeVisible();
    const previewHex = await picture.evaluate(async el => {
      const bytes = await (await fetch((el as HTMLImageElement).src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).join(',');
    });
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Save image' }).click(),
    ]);
    expect(file.suggestedFilename()).toBe('arkpedia-dps-' + view.toLowerCase() + '.png');
    const path = info.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    const png = await readFile(path);
    expect(png.subarray(0, 8)).toEqual(Buffer.from('89504e470d0a1a0a', 'hex'));
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBeGreaterThan(height);
    expect(Array.from(createHash('sha256').update(png).digest()).join(',')).toBe(previewHex);
    await dialog.getByRole('button', { name: 'Close' }).click();
    height = png.readUInt32BE(20);
  }
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(empty).toBeVisible();
  await expect(page.getByRole('button', { name: 'Detailed PNG' })).toHaveCount(0);
  await search.fill('Skadi');
  await page.getByRole('option', { name: 'Skadi', exact: true }).click();
  await expect(cards.first()).toContainText('#1 ·');
});

test('SilverAsh S2 opens a timeline for modeled and full-roster allies', async ({ page }) => {
  await page.goto('/dps-calculator');
  const timeline = page.locator('summary').filter({ hasText: 'Deployment timeline' });
  await expect(timeline).toHaveCount(0);
  const add = async (label: string, name: string) => {
    await page.getByRole('combobox', { name: label, exact: true }).fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  };
  await add('Add operator', 'SilverAsh the Reignfrost');
  await timeline.click();
  await add('Add timeline ally', 'Phantom');
  const table = page.getByRole('table', { name: /Deployment ·/ });
  await expect(table).toContainText('Bloody Opus');
  await add('Add timeline ally', 'Shining');
  await page.getByRole('spinbutton', { name: 'Ally ATK at impact' }).fill('1200');
  await expect(table.getByRole('row').filter({ hasText: 'Stored S2 strike 1' })).toContainText('1,200');
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(timeline).toHaveCount(0);
});

test('inspecting a curve preserves the enemy and alternative charts export', async ({ page }) => {
  await page.goto('/dps-calculator');
  const op = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const name of ['Tragodia', 'Exusiai']) {
    await op.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  }
  const enemy = page.getByRole('combobox', { name: 'Find enemy' });
  await enemy.fill('Slug');
  await page.getByRole('option').first().click();
  const res = page.getByRole('spinbutton', { name: 'RES', exact: true });
  const initial = await res.inputValue();
  await page.getByRole('combobox', { name: 'Vary', exact: true }).click();
  await page.getByRole('option', { name: 'RES', exact: true }).click();
  await page.getByRole('slider', { name: 'Inspect RES' }).press('End');
  await expect(res).toHaveValue(initial);
  await expect(page.getByRole('button', { name: 'Customize', exact: true })).toBeVisible();
  await page.getByText('Chart settings', { exact: true }).click();
  await page.getByRole('button', { name: 'Reset probe to target' }).click();
  await expect(page.getByRole('slider', { name: 'Inspect RES' })).toHaveValue(initial);
  for (const name of ['At target', 'Elemental burst']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Condensed PNG' }).click();
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save image' }).click(),
    ]);
    expect(await file.failure()).toBeNull();
    await page.getByRole('dialog').press('Escape');
  }
  await expect(page.getByRole('img', { name: /First and second elemental bursts/ })).toBeVisible();
});

test('Chen is searchable without punctuation and zoom follows Virtuosa’s burst timing', async ({ page }) => {
  await page.goto('/dps-calculator');
  const search = page.getByRole('combobox', { name: 'Add operator', exact: true });
  await search.fill('Chen');
  await page.getByRole('option', { name: "Ch'en", exact: true }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await search.fill('Virtuosa');
  await page.getByRole('option', { name: 'Virtuosa', exact: true }).click();
  await page.getByRole('combobox', { name: 'Measure', exact: true }).click();
  await page.getByRole('option', { name: 'Time to first burst (s)', exact: true }).click();
  for (const slot of [3, 2, 1]) {
    await page.getByRole('button', { name: new RegExp('^S' + slot) }).click();
    await expect(page.getByRole('cell').filter({ hasText: /First at .* s/ }).first()).toBeVisible();
  }
  await page.getByText('Chart settings', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Vertical zoom', exact: true }).click();
  await page.getByRole('option', { name: '4×', exact: true }).click();
  const slider = page.getByRole('slider', { name: 'Inspect Injury resistance' });
  const plot = page.getByRole('img', { name: /vertical range/ });
  await slider.press('Home');
  const start = await plot.getAttribute('aria-label');
  await slider.press('End');
  await expect(plot).not.toHaveAttribute('aria-label', start!);
});

test('compares Virtuosa modules at the target independently of the probe', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator' }).fill('Virtuosa');
  await page.getByRole('option', { name: 'Virtuosa', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Measure', exact: true })).toContainText('Time to first burst');
  const slider = page.getByRole('slider', { name: 'Inspect Injury resistance' });
  const results = page.getByRole('group', { name: 'Selected target results' });
  const cards = page.getByRole('article').filter({ has: page.getByRole('button', { name: 'More build actions' }) });
  await expect(results).toContainText(/#1 Virtuosa S3 M3/);
  await cards.first().getByRole('button', { name: 'More build actions' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await page.keyboard.press('Escape');
  await expect(results).toContainText('Same as #1');
  await cards.nth(1).getByRole('button', { name: 'Edit build' }).click();
  await page.getByRole('combobox', { name: 'Module', exact: true }).click();
  await page.getByRole('option', { name: 'RIT-X · Lv 3', exact: true }).click();
  await expect(results).toContainText('#1 Virtuosa S3 M3 · No module');
  await expect(results).toContainText('#2 Virtuosa S3 M3 · RIT-X3');
  await expect(results).toContainText(/s faster than #1/);
  const atTarget = await results.innerText();
  await slider.press('End');
  expect(await results.innerText()).toBe(atTarget);
  await page.getByRole('combobox', { name: 'Measure', exact: true }).click();
  await page.getByRole('option', { name: 'Injury per second', exact: true }).click();
  await expect(results).toContainText('injury/s vs #1');
  await cards.nth(1).getByRole('button', { name: 'More build actions' }).click();
  const baseline = page.getByRole('button', { name: 'Baseline', exact: true });
  await baseline.click();
  await expect(baseline).toHaveAttribute('aria-pressed', 'true');
  await expect(results).toContainText('injury/s vs #2');
  await page.getByRole('button', { name: 'Duplicate' }).last().click();
  await expect(page.getByRole('combobox', { name: 'Measure', exact: true })).toContainText('Injury per second');
});

test('defenses and chart choices follow the selected damage source', async ({ page }) => {
  await page.goto('/dps-calculator');
  const search = page.getByRole('combobox', { name: 'Add operator', exact: true });
  const add = async (name: string) => {
    await search.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  };
  const selectSkill = async (skill: RegExp) => {
    await page.getByRole('button', { name: skill }).click();
  };
  const axis = page.getByRole('combobox', { name: 'Vary', exact: true });
  const def = page.getByRole('spinbutton', { name: 'DEF', exact: true });
  const res = page.getByRole('spinbutton', { name: 'RES', exact: true });
  const elementalView = page.getByRole('button', { name: 'Elemental burst', exact: true });
  const remove = page.getByRole('button', { name: 'Remove', exact: true });

  await add('Skadi');
  await expect(axis).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Inspect DEF' })).toBeVisible();
  await expect(def).toBeVisible();
  await expect(res).toHaveCount(0);
  await expect(elementalView).toHaveCount(0);
  const jump = page.getByRole('link', { name: 'View chart', exact: true });
  if ((page.viewportSize()?.width ?? 0) <= 780) {
    await jump.click();
    await expect(page).toHaveURL(/#damage-comparison$/);
  } else {
    await expect(jump).toBeHidden();
  }
  await page.getByRole('combobox', { name: 'Measure', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Injury per second', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await remove.click();

  await add('Amiya');
  await expect(page.getByRole('img', { name: /at the selected target/ })).toBeVisible();
  await selectSkill(/^S1/);
  await expect(axis).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Inspect RES' })).toBeVisible();
  await expect(res).toBeVisible();
  await expect(def).toHaveCount(0);
  await remove.click();

  await add("Ch'en");
  await selectSkill(/^S2/);
  await expect(axis).toContainText('Auto · DEF');
  await axis.click();
  await page.getByRole('option', { name: 'RES', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Inspect RES' })).toBeVisible();
  await page.getByText('Chart settings', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'RES axis maximum' }).fill('50');
  await expect(page.getByRole('slider', { name: 'Inspect RES' })).toHaveAttribute('max', '50');
  await remove.click();

  await add('Virtuosa');
  await expect(page.getByRole('slider', { name: 'Inspect Injury resistance' })).toBeVisible();
  await expect(elementalView).toBeVisible();
  await page.getByText('Elemental scenario', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Active burst', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Necrosis', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Burn', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('reports Skill DPS and distinguishes a volley from a skill cast', async ({ page }) => {
  await page.goto('/dps-calculator');
  const search = page.getByRole('combobox', { name: 'Add operator', exact: true });
  const add = async (name: string) => {
    await search.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  };
  await add('Exusiai');
  const measure = page.getByRole('combobox', { name: 'Measure', exact: true });
  const results = page.getByRole('group', { name: 'Selected target results' });
  await expect(measure).toContainText('Skill DPS');
  await expect(results).toContainText(/\d DPS/);
  await add('Skadi');
  await expect(results).toContainText('DPS vs #1');
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await measure.click();
  await page.getByRole('option', { name: 'Damage per volley', exact: true }).click();
  await expect(results).toContainText('damage per volley');
  await add("Ch'en");
  await expect(results).toContainText('damage per cast');
  await expect(results.getByText(/vs #1/)).toHaveCount(0);
  await page.getByText('Damage by type', { exact: true }).click();
  await expect(page.getByText(/total damage per volley/)).toBeVisible();
  await expect(page.getByText(/total damage per cast/)).toBeVisible();
});

test('compares direct healing and regeneration per ally', async ({ page }) => {
  await page.goto('/dps-calculator');
  const search = page.getByRole('combobox', { name: 'Add operator' });
  const add = async (name: string) => {
    await search.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  };
  await add('Haruka');
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  await expect(page.getByRole('heading', { name: 'Healing comparison' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Target', exact: true })).toHaveCount(0);
  await expect(comparison).toContainText('One injured ally');
  await expect(comparison).toContainText('351.09 HPS');
  await page.locator('summary').filter({ hasText: 'Combat conditions' }).click();
  await page.getByRole('combobox', { name: 'Skill activation', exact: true }).click();
  await page.getByRole('option', { name: 'First activation', exact: true }).click();
  await expect(comparison).toContainText('250.78 HPS');
  await add('Skadi the Corrupting Heart');
  await expect(comparison).toContainText('88.62 HPS');
  const breakdown = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'HPS per ally' }) });
  await expect(breakdown).toContainText('401.25 per heal');
  await expect(breakdown.getByRole('row', { name: /Skadi the Corrupting Heart/ }).getByRole('cell').nth(1)).toHaveText('88.62');
  await expect(breakdown).toContainText('133.75 per pop');
  await page.getByRole('button', { name: 'Detailed PNG', exact: true }).click();
  const png = page.getByRole('dialog', { name: 'Detailed PNG preview' });
  await expect(png.getByRole('img')).toBeVisible();
  await png.getByRole('button', { name: 'Close' }).click();

  await add('Virtuosa');
  await page.getByRole('button', { name: 'Elemental burst', exact: true }).click();
  const measure = page.getByRole('combobox', { name: 'Measure', exact: true });
  await measure.click();
  await page.getByRole('option', { name: 'HPS', exact: true }).click();
  await expect(comparison).toContainText('250.78 HPS');
  await expect(page.getByRole('heading', { name: 'Healing comparison' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('healing measures handle per-heal, HPS and finite activation totals', async ({ page }) => {
  const operators = ['Mon3tr', 'Eyjafjalla the Hvít Aska', 'Lumen', 'Haruka'];
  const measures = [
    { label: 'Healing per heal', unit: 'HP', values: ['1,483.93', '1,876', '906.75', '1,123.5'] },
    { label: 'HPS', unit: 'HPS', values: ['1,618.83', null, '412.16', '702.19'] },
    { label: 'Total skill healing', unit: 'HP', values: ['48,565.02', '1,876', null, null] },
  ];

  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const name of operators) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  }
  const allies = page.getByRole('spinbutton', { name: 'Allies', exact: true });
  await allies.fill('4');
  await allies.blur();
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  const measure = page.getByRole('combobox', { name: 'Measure', exact: true });
  for (const { label, unit, values } of measures) {
    await measure.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(comparison).toContainText('4 injured allies');
    for (const [index, name] of operators.entries()) {
      const reading = values[index];
      const row = comparison.locator(':scope > div').filter({ hasText: name });
      await expect(row.locator('strong')).toHaveText(reading === null ? 'Unavailable' : `${reading} ${unit}`);
    }
  }
  await expect(page.getByRole('columnheader', { name: 'Combined HPS' })).toBeVisible();
  await expect(page.getByText('1,876 across 4 allies on cast', { exact: true })).toBeVisible();
  await expect(page.getByText(/Shared barrier · 4,221 Elemental Injury/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('calculates Eyjafjalla healing and Elemental Injury recovery with WDM-Y', async ({ page }) => {
  const operator = 'Eyjafjalla the Hvít Aska';
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill(operator);
  await page.getByRole('option', { name: operator, exact: true }).click();
  await page.getByRole('button', { name: 'Edit build', exact: true }).click();
  await page.getByRole('button', { name: /^S3 · Volcanic Echoes$/ }).click();
  await page.getByRole('combobox', { name: 'Module', exact: true }).click();
  await page.getByRole('option', { name: 'WDM-Y · Lv 3', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Combat conditions' }).click();
  await page.getByRole('checkbox', { name: 'Ally with Elemental Injury in range' }).check();
  const allies = page.getByRole('spinbutton', { name: 'Allies', exact: true });
  await allies.fill('4');
  await allies.blur();
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  const measure = page.getByRole('combobox', { name: 'Measure', exact: true });
  for (const [label, value] of [['HPS', '1,427.9'], ['Elemental Injury recovery per second', '1,126.57']]) {
    await measure.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(comparison.locator('strong')).toContainText(value);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('finds operators by typo throughout Trends and dismisses the point by clicking away', async ({ page }) => {
  await page.goto('/tools/trends?y=atk');
  const chart = page.getByRole('group', { name: /Attack by Release date scatter plot/ });
  await expect(chart).toBeVisible();
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const finder = page.getByRole('combobox', { name: 'Find operator', exact: true });
  await finder.fill('mlynr');
  await page.getByRole('option', { name: 'Młynar', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'Młynar', exact: true })).toBeVisible();
  await expect(detail).toContainText('E2 Lv 90');

  await page.getByRole('heading', { name: 'Trends', level: 1 }).click();
  await expect(detail).toHaveCount(0);
  await page.getByText('Plotted operators', { exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find plotted operator' }).fill('mlynr');
  const row = page.getByRole('table').getByRole('button', { name: 'Młynar', exact: true });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await chart.press('Escape');
  await expect(row).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Pin operators', exact: true }).click();
  await page.getByRole('combobox', { name: 'Pin an operator' }).fill('mlynr');
  await page.getByRole('option', { name: 'Młynar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unpin Młynar' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Only pinned operators' }).check();
  await expect(page.getByRole('status').filter({ hasText: 'operators plotted' })).toHaveText('1 of 1 pinned operators plotted');
});

test('imports the operator build for Trends and keeps manual edits separate from account data', async ({ page }) => {
  const name = 'Eyjafjalla the Hvít Aska';
  const account = { version: 1, server: 'en', importedAt: '2026-11-30T12:00:00Z', doctor: null,
    operators: [name], skins: [], cleared: [], operatorBuilds: { [name]: {
      elite: 2, level: 60, skillLevel: 7, masteries: { 0: 2, 2: 1 },
      potential: 4, trust: 50, equippedModule: 1, modules: { 1: 1 },
    } } };
  const record = JSON.stringify(account);
  await page.addInitScript(raw => localStorage.setItem('arkpediaAccount', raw), record);
  const query = new URLSearchParams({ x: 'atk', y: 'hp', pins: 'agoat2:3', operator: name });
  await page.goto('/tools/trends?' + query);
  const details = page.getByRole('complementary', { name: 'Selected operator' });
  await page.getByRole('button', { name: 'Imported account', exact: true }).click();
  await expect(details).toContainText('E2 Lv 60 · P4 · 50% trust');
  await details.getByText('Edit operator build', { exact: true }).click();
  await expect(details.getByRole('combobox', { name: 'Operator module' })).toContainText('WDM-Y Lv 2');
  await details.getByRole('combobox', { name: 'Level', exact: true }).click();
  await page.getByRole('option', { name: '65', exact: true }).click();
  await expect(details).toContainText('E2 Lv 65 · P4 · 50% trust');
  await page.getByRole('button', { name: 'Max level', exact: true }).click();
  await expect(details).toContainText('E2 Lv 90 · P1 · 100% trust');
  await page.getByRole('button', { name: 'Imported account', exact: true }).click();
  await expect(details).toContainText('E2 Lv 65');
  await details.getByRole('button', { name: 'Reset build' }).click();
  await expect(details).toContainText('E2 Lv 60');
  expect(await page.evaluate(() => localStorage.getItem('arkpediaAccount'))).toBe(record);
  expect(page.url()).not.toContain('trust');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('calculates damage per hit and total skill damage for a multi-hit attack', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Exusiai');
  await page.getByRole('option', { name: 'Exusiai', exact: true }).click();
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  await expect(comparison).toContainText('Dedicated model · 15 s active · 1 target');
  await comparison.getByText('How this was calculated').click();
  for (const calculation of ['630 × 1.06 = 667.8', '667.8 × 1.1 = 734.58', '734.58 − 400 = 334.58',
    '334.58 × 5 = 1,672.9', '1,672.9 ÷ 0.8 s = 2,091.13']) {
    await expect(comparison.getByText(calculation, { exact: true })).toBeVisible();
  }
  await page.getByRole('slider', { name: /Inspect DEF/ }).fill('800');
  await expect(page.locator('#damage-comparison output')).toContainText('At DEF 800');
  await expect(comparison.locator('strong')).toContainText('2,091.13 DPS');
  const measure = page.getByRole('combobox', { name: 'Measure', exact: true });
  for (const [label, value] of [['Damage per hit', '334.58'], ['Total skill damage', '31,366.88']]) {
    await measure.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(comparison.locator('strong')).toContainText(value);
  }
  await expect(comparison.getByText(/average DPS × duration.*fractional attacks/)).toBeVisible();
});

test('keeps conditional damage separate from repeated attacks and exports the assumptions', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const name of ['Gnosis', 'Młynar']) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
  }
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  await expect(comparison.locator('strong')).toHaveText(['1,089.11 DPS', '3,035.42 DPS']);
  await expect(comparison).toContainText('Partial estimate · 13 s active');
  await expect(comparison).toContainText('Full trait stacks at activation, before kills');
  await comparison.getByText('How this was calculated').first().click();
  await expect(comparison.getByText(/Once per Frozen target at skill end/)).toBeVisible();
  await capturePngWords(page);
  for (const view of ['Condensed', 'Detailed']) {
    await page.getByRole('button', { name: view + ' PNG', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: view + ' PNG preview' });
    await expect(dialog.getByRole('img')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-exported', /Partial estimate · 13 s active.*Full trait stacks at activation/);
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
});

test('changes Gnosis status without counting the finisher against immune enemies', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Gnosis');
  await page.getByRole('option', { name: 'Gnosis', exact: true }).click();
  const conditions = page.locator('summary').filter({ hasText: 'Combat conditions' });
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  await expect(page.getByRole('combobox', { name: 'Enemy status' })).toHaveCount(0);
  await conditions.press('Enter');
  await page.getByRole('combobox', { name: 'Enemy status' }).click();
  await page.getByRole('option', { name: 'Immune to Cold' }).click();
  await expect(comparison.locator('strong')).toHaveText('611.43 DPS');
  await expect(comparison).not.toContainText('Once per Frozen target');
  await conditions.press('Enter');
  await expect(conditions).toContainText('Immune to Cold');
  await conditions.press('Enter');
  await page.getByRole('button', { name: 'Reset conditions' }).click();
  await expect(conditions).toContainText('Use skill conditions');
  await expect(comparison.locator('strong')).toHaveText('1,089.11 DPS');
  await page.getByRole('combobox', { name: 'Enemy status' }).click();
  await page.getByRole('option', { name: 'Frozen', exact: true }).click();
  await expect(comparison.locator('strong')).toHaveText('1,089.11 DPS');
  await expect(comparison).toContainText('Once per Frozen target');
});

test('shows a per-cast result on the build when there is no sustained rate', async ({ page }, testInfo) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Kroos');
  await page.getByRole('option', { name: 'Kroos', exact: true }).click();
  const results = page.getByRole('group', { name: 'Selected target results' });
  await expect(results.locator('strong')).toHaveText('509 damage per cast');
  if (testInfo.project.name === 'mobile')
    await expect(page.getByRole('article').getByText('509 damage per cast', { exact: true })).toBeVisible();
});

test('withholds unsupported damage until the reader supplies custom values', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Flametail');
  await page.getByRole('option', { name: 'Flametail', exact: true }).click();
  const build = page.getByRole('article').filter({ hasText: 'Flametail' });
  await build.getByRole('button', { name: /^S1/ }).click();
  await expect(build.getByText('Not modeled', { exact: true })).toBeVisible();
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  await expect(comparison).toHaveCount(0);
  await build.getByText('Enter custom damage', { exact: true }).click();
  await build.getByLabel('% of base ATK per hit').fill('150');
  await build.getByLabel('Hits per action').fill('2');
  await build.getByLabel('Seconds between actions').fill('3');
  await expect(comparison).toContainText('Custom estimate');
  await expect(comparison.locator('strong')).toHaveText(/[0-9] DPS/);
});

test('opens the DPS comparison directly without mode tabs or a defender roster', async ({ page }) => {
  const survivalRequests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('dps-survival.json')) survivalRequests.push(request.url());
  });
  await page.goto('/dps-calculator');
  await expect(page.getByRole('combobox', { name: 'Add operator', exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('tablist')).toHaveCount(0);
  await expect(page.getByText(/^(Survival|Damage & healing)$/i)).toHaveCount(0);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'Compare operator damage, healing and elemental burst timing.');
  expect(survivalRequests).toEqual([]);
});

test.describe.skip('Deferred Survival workspace (disconnected from the calculator)', () => {
test('plots enemy damage and healing against an operator over time', async ({ page }) => {
  await page.goto('/dps-calculator');
  const survival = page.getByRole('tab', { name: 'Survival' });
  const comparison = page.getByRole('tab', { name: 'Damage & healing' });
  await comparison.focus();
  await comparison.press('ArrowRight');
  await expect(survival).toHaveAttribute('aria-selected', 'true');
  const pick = async (label: string, text: string, option: RegExp) => {
    await page.getByRole('combobox', { name: label, exact: true }).fill(text);
    await page.getByRole('option', { name: option }).click();
  };
  await pick('Choose enemy', 'Caster', /^Caster A3$/);
  await pick('Choose defender', 'Cuora', /^Cuora$/);
  await page.getByText('Defender settings', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Max HP', exact: true }).fill('300');
  await expect(page.getByRole('img', { name: 'Operator HP over time' })).toBeVisible();
  await expect(page.getByText('Defeated at 8 s', { exact: true })).toBeVisible();
  await expect(page.getByText(/50 DPS after defenses/)).toBeVisible();
  await pick('Add healer', 'Haruka', /^Haruka$/);
  await expect(page.getByText('Survives 30 s', { exact: true })).toBeVisible();
  const probe = page.getByRole('slider', { name: 'Inspect time' });
  await probe.fill('10');
  const health = page.getByRole('group', { name: 'HP at inspected time' });
  await expect(health).toContainText('With healing300 HP');
  await expect(health).toContainText('Without healing0 HP');
  await page.getByText('Edit healer', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Skill start for Haruka (seconds)' }).fill('10');
  await expect(page.getByText('Defeated at 8 s', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Remove Haruka', exact: true }).click();
  await expect(health).not.toContainText('Without healing');
  await comparison.click();
  await expect(page.getByRole('combobox', { name: 'Add operator', exact: true })).toBeVisible();
  await survival.click();
  await expect(page.getByText('Defeated at 8 s', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('compares Faust’s special bolt with and without Cuora’s Shell Defense', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('tab', { name: 'Survival' }).click();
  await page.getByRole('combobox', { name: 'Choose enemy' }).fill('Faust');
  await page.getByRole('option', { name: /^Faust FA$/ }).click();
  await page.getByRole('combobox', { name: 'Choose defender' }).fill('Cuora');
  await page.getByRole('option', { name: 'Cuora', exact: true }).click();
  await page.getByText('Defender settings', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Max HP', exact: true }).fill('1000');
  await page.getByText('Defender settings', { exact: true }).click();
  await expect(page.getByText('Defeated at 20 s', { exact: true })).toBeVisible();
  await expect(page.getByText('Special bolt at 20 s', { exact: false }).last()).toBeVisible();

  await page.getByRole('combobox', { name: 'Enemy skill', exact: true }).click();
  await page.getByRole('option', { name: 'Basic attacks only', exact: true }).click();
  await expect(page.getByText('Defeated at 25 s', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Enemy skill', exact: true }).click();
  await page.getByRole('option', { name: 'Special bolt', exact: true }).click();
  await page.getByRole('button', { name: /Shell Defense/ }).click();
  await expect(page.getByText('Survives 30 s', { exact: true })).toBeVisible();
  await expect(page.getByText(/Special bolt at 20 s · 240\.5 damage/)).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Defender skill start (seconds)' }).fill('22');
  await expect(page.getByText('Defeated at 20 s', { exact: true })).toBeVisible();
});

test('times Survival skills from the defender’s attacks and Patriot’s individual hits', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('tab', { name: 'Survival' }).click();
  const choose = async (label: string, option: RegExp, query?: string) => {
    const control = page.getByRole('combobox', { name: label, exact: true });
    if (query) await control.fill(query);
    else await control.press('Enter');
    await page.getByRole('option', { name: option }).click();
  };
  await choose('Choose enemy', /^Patriot PT$/, 'Patriot');
  await choose('Choose defender', /^Vetochki$/, 'Vetochki');
  await page.getByText('Defender settings', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Max HP', exact: true }).fill('200000');
  await page.getByText('Defender settings', { exact: true }).click();
  await page.getByRole('button', { name: /Desperate Resistance/ }).click();
  await choose('Time window', /^60 s$/);
  const results = page.getByRole('group', { name: 'HP at inspected time' });
  await expect(page.getByText('Defensive Recovery · 1 SP per hit taken')).toBeVisible();
  await expect(results).toContainText('Desperate Resistance · 8–20 s, 32–44 s, 56–68 s');

  await choose('Choose enemy', /^Faust FA$/, 'Faust');
  await choose('Choose defender', /^Hoederer$/, 'Hoederer');
  await page.getByRole('button', { name: /Unquenchable Front/ }).click();
  await choose('Time window', /^30 s$/);
  await expect(page.getByText('Offensive Recovery · 1 SP per attack · 2.5 s attack interval')).toBeVisible();
  await expect(results).toContainText('Unquenchable Front · 7.5 s, 15 s, 22.5 s, 30 s');
  await expect(page.getByRole('img', { name: 'Operator HP over time' }).locator('title')
    .filter({ hasText: 'Unquenchable Front at 7.5 s' })).toHaveCount(1);
  await choose('Defender skill timing', /^One activation$/);
  await page.getByRole('spinbutton', { name: 'Defender skill ready at (seconds)' }).fill('8');
  await expect(results).toContainText('Unquenchable Front · 10 s');
  await choose('Defender skill timing', /^From deployment$/);
  await expect(results).toContainText('Unquenchable Front · 7.5 s, 15 s');
});

test('models Patriot’s stances and Haruka’s full activation sequence', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('tab', { name: 'Survival' }).click();
  const pick = async (label: string, option: RegExp, query?: string) => {
    const input = page.getByRole('combobox', { name: label, exact: true });
    if (query) await input.fill(query); else await input.click();
    await page.getByRole('option', { name: option }).click();
  };
  await pick('Choose enemy', /^Patriot PT$/, 'Patriot');
  await pick('Choose defender', /^Cuora$/, 'Cuora');
  await expect(page.getByRole('combobox', { name: 'Patriot stance' })).toContainText('Marching Stance');
  await expect(page.getByText(/1,955 damage per hit · 4 hits per attack/)).toBeVisible();
  await pick('Patriot stance', /^Ruination Stance$/);
  await expect(page.getByText(/True damage aura · 100\.03 damage every 0\.8 s/)).toBeVisible();
  await pick('Defender position', /^High ground outside aura$/);
  await expect(page.getByText(/Spear throw at 18 s · 1,827 damage/)).toBeVisible();
  await expect(page.getByText(/True damage aura ·/)).toHaveCount(0);
  await pick('Defender position', /^High ground in aura$/);
  await expect(page.getByText(/True damage aura ·/)).toBeVisible();
  await pick('Add healer', /^Haruka$/, 'Haruka');
  await page.getByText('Edit healer', { exact: true }).click();
  await pick('Haruka skill timing', /^From deployment$/);
  const planned = page.getByRole('group', { name: 'Planned healer activations' });
  await expect(planned).toContainText('Haruka · 17–43 s, 60 s (permanent)');
  await expect(page.getByRole('combobox', { name: 'Skill activation', exact: true })).toHaveCount(0);
  await pick('Time window', /^90 s$/);
  await expect(page.getByRole('slider', { name: 'Inspect time' })).toHaveAttribute('max', '90');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('plots Patriot’s Marching, revival and Ruination on one HP timeline', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('tab', { name: 'Survival' }).click();
  const pick = async (label: string, option: RegExp, query?: string) => {
    const input = page.getByRole('combobox', { name: label, exact: true });
    if (query) await input.fill(query); else await input.click();
    await page.getByRole('option', { name: option }).click();
  };
  await pick('Choose enemy', /^Patriot PT$/, 'Patriot');
  await pick('Choose defender', /^Cuora$/, 'Cuora');
  await page.getByText('Defender settings', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Max HP', exact: true }).fill('40000');
  await pick('Patriot stance', /^Full fight$/);
  const marching = page.getByRole('spinbutton', { name: 'Marching ends (s)' });
  await marching.fill('8');
  await expect(page.getByRole('combobox', { name: 'Time window' })).toContainText('120 s');
  await expect(page.getByText('Marching 0–8 s · Revival 8–68 s · Ruination from 68 s')).toBeVisible();
  await pick('Position after Marching', /^High ground in aura$/);
  const probe = page.getByRole('slider', { name: 'Inspect time' });
  const readout = page.getByRole('group', { name: 'HP at inspected time' });
  await probe.fill('15');
  await expect(readout).toContainText('Patriot phase · Revival');
  await probe.fill('86');
  await expect(readout).toContainText('Patriot phase · Ruination');
  await expect(readout).toContainText('Spear throw at 86 s');
  await marching.fill('12');
  await expect(page.getByText('Marching 0–12 s · Revival 12–72 s · Ruination from 72 s')).toBeVisible();
  await probe.fill('90');
  await expect(readout).toContainText('Spear throw at 90 s');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

});

test('an operator picked by key from the empty state leads to its Edit', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('group', { name: 'Add operator', exact: true }).getByRole('button', { name: 'Exusiai', exact: true }).press('Enter');
  const edit = page.getByRole('article').filter({ hasText: 'Exusiai' }).getByRole('button', { name: 'Edit build', exact: true });
  await expect(edit).toBeFocused();
  const editor = page.locator('#' + await edit.getAttribute('aria-controls'));
  await expect(editor).toHaveCount(1);
  await expect(editor).toBeHidden();
  await expect(edit).toHaveAttribute('aria-expanded', 'false');
  const chevron = edit.locator('svg[aria-hidden="true"]');
  await expect(chevron).toBeVisible();
  const closed = await edit.evaluate(button => getComputedStyle(button).backgroundColor);
  await edit.press('Enter');
  await expect(edit).toHaveAttribute('aria-expanded', 'true');
  await expect(edit).toBeFocused();
  await expect(chevron).not.toHaveCSS('transform', 'none');
  await expect(edit).not.toHaveCSS('background-color', closed);
  await expect(editor.getByRole('combobox', { name: 'Promotion' })).toBeVisible();
  await edit.press('Space');
  await expect(edit).toBeFocused();
  await expect(edit).toHaveAttribute('aria-expanded', 'false');
  await expect(editor).toBeHidden();
  await expect(chevron).toHaveCSS('transform', 'none');
  await expect(edit).toHaveCSS('background-color', closed);
});

test('distinguishes permanent recasts, Ceobe Reap and continuous estimates in mixed builds', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  await add.fill('Thorns');
  await page.getByRole('option', { name: 'Thorns', exact: true }).click();
  await page.getByRole('button', { name: /^S3.*Destreza/ }).click();
  await page.locator('summary').filter({ hasText: 'Combat conditions' }).click();
  await expect(comparison).toContainText('First activation only');
  await page.getByRole('combobox', { name: 'Skill activation', exact: true }).click();
  await page.getByRole('option', { name: 'Second activation onward', exact: true }).click();
  await expect(comparison).toContainText('Uses the bonuses from the second activation onward');
  await expect(comparison).not.toContainText('First activation only');
  await add.fill('Ceobe');
  await page.getByRole('option', { name: 'Ceobe', exact: true }).click();
  await page.getByRole('button', { name: /^S2.*Really Hot Knives/ }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('button', { name: /^S2.*Really Hot Knives/ }) });
  await card.getByRole('button', { name: 'Edit build', exact: true }).click();
  await card.getByRole('combobox', { name: 'Module', exact: true }).click();
  await page.getByRole('option', { name: 'CCR-X · Lv 3', exact: true }).click();
  await add.fill('Exusiai');
  await page.getByRole('option', { name: 'Exusiai', exact: true }).click();
  await page.getByRole('combobox', { name: 'Measure', exact: true }).click();
  await page.getByRole('option', { name: 'Total skill damage', exact: true }).click();
  await expect(comparison.locator('strong').nth(1)).toContainText('75,465');
  await expect(comparison.getByText(/average DPS × duration.*fractional attacks/)).toHaveCount(1);
  await expect(comparison.getByText('One activation under the selected conditions. Includes listed effects and any modeled proc averages. First-release timing is approximate.', { exact: true })).toHaveCount(1);
});

test('separates Arts barriers from HP and shows the resistance healing window', async ({ page }) => {
  await page.goto('/dps-calculator');
  const search = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const [name, slot] of [['Bassline', 2], ['Whisperain', 1]] as const) {
    await search.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('article').filter({ hasText: name }).getByRole('button', { name: new RegExp('^S' + slot + '\\b') }).click();
  }
  const table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'HPS per ally' }) });
  await expect(table).toContainText('941.4 per heal');
  await expect(table).toContainText('Each heal grants a 564.84 Arts barrier.');
  await expect(table).toContainText('691.6 per ally on cast');
  await expect(table).toContainText('Includes 5 s of regeneration');
  await expect(table).toContainText('31.92');
  await expect(table).toContainText('851.2');
});

test('keeps summons local to one skill and uses Cinder averages unless overridden', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  const card = page.getByRole('article').last();
  const conditions = card.locator('summary').filter({ hasText: 'Combat conditions' });
  const result = page.getByRole('group', { name: 'Selected target results' });
  await add.fill('Raidian');
  await page.getByRole('option', { name: 'Raidian', exact: true }).click();
  await card.getByRole('button', { name: /^S2/ }).click();
  await expect(conditions).toContainText('1 summon');
  await conditions.click();
  await card.getByRole('combobox', { name: 'Summons hitting the target' }).click();
  await page.getByRole('option', { name: '3', exact: true }).click();
  await expect(result.locator('strong')).toHaveText('1,827.29 DPS');
  await conditions.click();
  await expect(conditions).toContainText('3 summons');
  await card.getByRole('button', { name: /^S1/ }).click();
  await expect(conditions).toContainText('1 summon');

  await add.fill('Reed the Flame Shadow');
  await page.getByRole('option', { name: 'Reed the Flame Shadow', exact: true }).click();
  await card.getByRole('button', { name: /^S2/ }).click();
  await expect(conditions).toContainText('3 fireballs · Average Cinder');
  await expect(result.getByText(/Expected value/)).toBeVisible();
  const expected = await result.locator('strong').last().innerText();
  await conditions.click();
  await card.getByRole('combobox', { name: 'Cinder', exact: true }).click();
  await page.getByRole('option', { name: 'All hits' }).click();
  await expect(result.locator('strong').last()).not.toHaveText(expected);
  await card.getByRole('button', { name: 'Reset conditions' }).click();
  await expect(result.locator('strong').last()).toHaveText(expected);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('reset clears hidden Vigil conditions and keeps the chosen module', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Vigil');
  await page.getByRole('option', { name: 'Vigil', exact: true }).click();
  const card = page.getByRole('article').filter({ hasText: 'Vigil' });
  await card.getByRole('button', { name: /^S3/ }).click();
  await card.getByRole('button', { name: 'Edit build' }).click();
  const modulePicker = card.getByRole('combobox', { name: 'Module', exact: true });
  await modulePicker.click();
  await page.getByRole('option', { name: 'TAC-Y · Lv 3', exact: true }).click();
  const value = page.getByRole('group', { name: 'Selected target results' }).locator('strong');
  await expect(value).toHaveText('3,115.8 DPS');
  await card.locator('summary').filter({ hasText: 'Combat conditions' }).click();
  const stolen = card.getByRole('checkbox', { name: 'Maximum DEF stolen' });
  await stolen.check();
  await expect(value).toHaveText('3,415.8 DPS');
  await card.getByRole('combobox', { name: 'Target position' }).click();
  await page.getByRole('option', { name: 'No reinforcement block' }).click();
  await expect(stolen).toHaveCount(0);
  await expect(value).toHaveText('576 DPS');
  await card.getByRole('button', { name: 'Reset conditions' }).click();
  await expect(stolen).not.toBeChecked();
  await expect(value).toHaveText('3,115.8 DPS');
  await expect(modulePicker).toContainText('TAC-Y · Lv 3');
});

test('places one trap contact independently of timed skills and shows chant and retreat assumptions on demand', async ({ page, isMobile }) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const [name, slot] of [['Dorothy', 1], ['Surtr', 3], ['Marcille', 2], ['Skadi', 2]] as const) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('article').last().getByRole('button', { name: new RegExp('^S' + slot) }).click();
  }
  const chart = page.locator('#damage-comparison');
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  const row = (name: string) => results.locator('summary').filter({ hasText: name });
  const inspect = chart.getByRole('slider', { name: 'Inspect time', exact: true });
  await expect(row('Surtr')).toContainText('100% HP');
  await expect(row('Dorothy')).toContainText('One trigger at 5 s');
  await expect(row('Dorothy')).not.toContainText(/One trigger.*One trigger/);
  await chart.getByRole('spinbutton', { name: 'Trigger at (s)' }).fill('9');
  await expect(chart.getByRole('spinbutton', { name: 'Activate skill at (s)' })).toHaveValue('5');
  await expect(row('Dorothy')).toContainText('One trigger at 9 s');
  await expect(row('Dorothy').locator('strong')).not.toHaveText('0 DPS');
  await inspect.fill('10');
  await expect(row('Dorothy').locator('strong')).toHaveText('0 DPS');
  await expect(row('Skadi')).toContainText('Skill active');
  await expect(row('Marcille').locator('strong')).toHaveText('0 DPS');
  await expect(row('Marcille')).toContainText('Chanting');
  await expect(row('Marcille')).not.toContainText('Interval');
  await inspect.fill('27');
  await expect(row('Marcille').locator('strong')).not.toHaveText('0 DPS');
  await expect(results.getByText(/at least 70 Mana/)).toBeHidden();
  await row('Marcille').press('Enter');
  await expect(results.getByText(/at least 70 Mana/)).toBeVisible();
  await row('Dorothy').press('Enter');
  await expect(results.getByText(/Shows one eligible contact/)).toBeVisible();
  await inspect.fill('44');
  await expect(row('Surtr')).toContainText('Retreated');
  await expect(row('Skadi')).toContainText('Normal attacks');
  expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('Saga retains basic attacks on S1, can execute on S2 and Indigo explains expected Bind', async ({ page, isMobile }) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'dark' : 'light');
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  await add.fill('Saga');
  await page.getByRole('option', { name: 'Saga', exact: true }).click();
  await page.getByRole('button', { name: /^S1/ }).click();
  await page.getByRole('combobox', { name: 'Find enemy', exact: true }).fill('Originium Slug');
  await page.getByRole('option', { name: /^Originium Slug B1\b/ }).first().click();
  const chart = page.locator('#damage-comparison');
  await chart.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = chart.getByRole('group', { name: 'Damage timeline results' });
  const row = (name: string) => results.locator('summary').filter({ hasText: name });
  const slider = chart.getByRole('slider', { name: 'Inspect time', exact: true });
  await slider.fill('0');
  await expect(row('Saga')).toContainText('Normal attacks');
  await expect(row('Saga').locator('strong')).not.toHaveText('0 DPS');
  await slider.fill('5');
  await expect(results).toContainText('Enemy HP 1 /');
  await expect(row('Saga')).toContainText('Critically Wounded until');
  await expect(row('Saga').locator('strong')).toHaveText('0 DPS');
  await row('Saga').press('Enter');
  await expect(results).toContainText('S1 grants DP only.');
  await page.getByRole('button', { name: /^S2/ }).first().click();
  await slider.fill('7');
  await expect(row('Saga')).toContainText('Target HP depleted');
  await add.fill('Indigo');
  await page.getByRole('option', { name: 'Indigo', exact: true }).click();
  await page.getByRole('article').last().getByRole('button', { name: /^S2/ }).click();
  await row('Indigo').press('Enter');
  await expect(results.getByText(/Expected damage accounts for Bind/)).toBeVisible();
  await expect(results).not.toContainText('One ordinary attack with no stored charges.');
  expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});


test('applies encounter conditions to charged slashes and burst-triggered ammunition', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  const select = async (name: string, option: string) => {
    await page.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  for (const [name, slot] of [['Zinogre S Catapult', 1], ['Clementia', 3]] as const) {
    await add.fill(name);
    await page.getByRole('option', { name: new RegExp('^' + name) }).click();
    const build = page.getByRole('article').last();
    await build.getByRole('button', { name: new RegExp('^S' + slot) }).click();
    await build.locator('summary').filter({ hasText: 'Combat conditions' }).press('Enter');
    if (slot === 1) await select('Stored charges', '5');
    else {
      await select('Other Corrosion bursts (s, 0 off)', '2 s');
      await select('Other burst location', 'Adjacent tile');
    }
  }
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = page.getByRole('group', { name: 'Damage timeline results' });
  const slider = page.getByRole('slider', { name: 'Inspect time' });
  await slider.fill('7');
  await expect(results).toContainText('9/10 ammo');
  await expect(results.getByText(/Assumes 20 DP/)).toBeHidden();
  await results.locator('summary').first().press('Enter');
  await expect(results).toContainText('Assumes 20 DP and 5 charges per use');
  await slider.fill('11.1');
  await expect(results).toContainText('7/10 ammo');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('encounter presets supply movement and weight while manual overrides stay reversible', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const [name, slot] of [['Nightmare', 2], ['Violet Mizutsune Orchid', 3]] as const) {
    await add.fill(name);
    await page.getByRole('option', { name: new RegExp('^' + name) }).first().click();
    const build = page.getByRole('article').last();
    await build.getByRole('button', { name: new RegExp('^S' + slot) }).click();
    await build.locator('summary').filter({ hasText: 'Combat conditions' }).press('Enter');
  }
  await page.getByRole('combobox', { name: 'Find enemy', exact: true }).fill('Patriot');
  await page.getByRole('option', { name: /^Patriot PT/ }).click();
  const speed = page.getByRole('combobox', { name: 'Speed before Slow (tiles/s)', exact: true });
  const weight = page.getByRole('combobox', { name: 'Enemy weight', exact: true });
  await expect(speed).toContainText('Auto (0.4)');
  await expect(weight).toContainText('Auto (7)');
  await speed.press('Enter');
  await page.getByRole('option', { name: '0', exact: true }).click();
  await expect(speed).toHaveText('0');
  await page.getByRole('button', { name: 'Reset conditions', exact: true }).first().click();
  await expect(speed).toContainText('Auto (0.4)');
});

test('utility channels pause normal attacks while defensive buffs preserve them', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  for (const name of ['Myrtle', 'Beagle']) {
    await add.fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('article').last().getByRole('button', { name: /^S1/ }).click();
  }
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  const slider = page.getByRole('slider', { name: 'Inspect time' });
  const results = page.getByRole('group', { name: 'Damage timeline results' });
  const rows = results.locator('summary');
  await slider.fill('6');
  await expect(rows.first()).toContainText('Attacks paused');
  await expect(rows.first()).toContainText('0 DPS');
  await expect(rows.last()).toContainText('Skill active');
  await expect(rows.last()).toContainText(/[1-9][\d,.]* DPS/);
  await expect(results.getByText(/Normal attacks stop/)).toBeHidden();
  await rows.first().press('Enter');
  await expect(results).toContainText('Normal attacks stop during the skill.');
  await slider.fill('13');
  await expect(rows.first()).toContainText('Normal attacks');
  await expect(rows.first()).toContainText(/[1-9][\d,.]* DPS/);
  expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('Blitz follows preset Stun immunity and resets back to the selected enemy', async ({ page }) => {
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Blitz');
  await page.getByRole('option', { name: 'Blitz', exact: true }).click();
  const card = page.getByRole('article').first();
  await card.getByRole('button', { name: /^S1/ }).click();
  await card.locator('summary').filter({ hasText: 'Combat conditions' }).press('Enter');
  const immune = card.getByRole('checkbox', { name: 'Stun immune' });
  await expect(immune).not.toBeChecked();
  await page.getByRole('combobox', { name: 'Find enemy', exact: true }).fill('Deathless Black Snake');
  await page.getByRole('option', { name: /Deathless Black Snake.*BSN/ }).first().click();
  await expect(immune).toBeChecked();
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  const results = page.getByRole('group', { name: 'Damage timeline results' }).locator('summary');
  await page.getByRole('slider', { name: 'Inspect time' }).fill('6');
  const before = await results.innerText();
  await immune.uncheck();
  await expect.poll(() => results.innerText()).not.toEqual(before);
  await card.getByRole('button', { name: 'Reset conditions', exact: true }).click();
  await expect(immune).toBeChecked();
  await expect.poll(() => results.innerText()).toEqual(before);
});
