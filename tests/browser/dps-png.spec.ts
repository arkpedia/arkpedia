import { expect, test } from '@playwright/test';

test('searches the full roster and plots SP-ready recasts on the Damage Timeline', async ({ page }) => {
  await page.goto('/dps-calculator');
  const add = page.getByRole('combobox', { name: 'Add operator', exact: true });
  await add.fill('Adnachiel');
  const marksman = page.getByRole('option', { name: 'Adnachiel', exact: true });
  await expect(marksman).toHaveAccessibleDescription('3-star, Marksman');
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
  await expect(results).toContainText('Offensive Recovery · 1 SP per attack');
  await expect(interval).toHaveCount(0);

  await add.fill('Hoshiguma the Breacher');
  await page.getByRole('option', { name: 'Hoshiguma the Breacher', exact: true }).click();
  await page.getByRole('button', { name: /^S1.*Bitter Karma/ }).click();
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
  await expect(results).toContainText('Custom target · 5 s');
  await expect(results).toContainText('11,312.8 DPS · Anchor throw');
  await expect(results).toContainText('Anchor throw at 5 s · 9,098.24 damage');
  await expect(results).toContainText('Skill DPS 2,214.56 · 5–30 s (25 s)');

  const time = page.getByRole('slider', { name: 'Inspect time' });
  await time.press('Home');
  await expect(results).toContainText('499.6 DPS · Normal attacks');
  await time.press('End');
  await expect(results).toContainText('499.6 DPS · Normal attacks');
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
  await expect(results).toContainText('0 DPS · Target invulnerable');
  await time.fill('72');
  await expect(results).toContainText('Ruination · 700 DEF · 45 RES · Invulnerable');
  await expect(results).toContainText('0 DPS · Target invulnerable');
  await time.fill('87');
  await expect(results).toContainText('379.6 DPS · Normal attacks');
  await page.getByRole('spinbutton', { name: 'Activate skill at (s)', exact: true }).fill('86');
  await expect(results).toContainText('Anchor throw at 86 s · 0 damage (invulnerable)');
  await time.fill('87');
  await expect(results).toContainText('2,094.56 DPS · Skill active');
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
  await page.getByRole('button', { name: 'Edit build', exact: true }).click();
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

test('healing measures match the pinned Operator Trends skills with the same ally count', async ({ page }) => {
  const operators = ['Mon3tr', 'Eyjafjalla the Hvít Aska', 'Lumen', 'Haruka'];
  const measures = [
    { axis: 'skill-healing-per-hit', label: 'Healing per heal', unit: 'HP', plotted: 4 },
    { axis: 'skill-hps', label: 'HPS', unit: 'HPS', plotted: 3 },
    { axis: 'total-skill-healing', label: 'Total skill healing', unit: 'HP', plotted: 2 },
  ];
  const values = new Map<string, Map<string, string>>();

  for (const { axis, plotted } of measures) {
    const query = new URLSearchParams({ y: axis, allies: '4', onlyPinned: '1', pins: 'monstr:2,agoat2:2,lumen:3,haruka:2' });
    await page.goto('/guides/operator-trends?' + query);
    await expect(page.getByRole('status').filter({ hasText: 'operators plotted' })).toHaveText(`${plotted} of 4 pinned operators plotted`);
    await page.getByText('Plotted operators', { exact: true }).click();
    const table = page.getByRole('table');
    await expect(table.getByRole('row')).toHaveCount(plotted + 1);
    const readings = new Map<string, string>();
    for (const name of operators) {
      const row = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
      if (await row.count()) readings.set(name, await row.getByRole('cell').nth(1).innerText());
    }
    values.set(axis, readings);
  }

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
  for (const { axis, label, unit } of measures) {
    await measure.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(comparison).toContainText('4 injured allies');
    for (const name of operators) {
      const reading = values.get(axis)?.get(name);
      const row = comparison.locator(':scope > div').filter({ hasText: name });
      await expect(row.locator('strong')).toHaveText(reading === undefined ? 'Unavailable' : `${reading} ${unit}`);
    }
  }
  await expect(page.getByRole('columnheader', { name: 'Combined HPS' })).toBeVisible();
  await expect(page.getByText('1,876 across 4 allies on cast', { exact: true })).toBeVisible();
  await expect(page.getByText(/Shared barrier · 4,221 Elemental Injury/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('switches Eyjafjalla skills and modules in Trends and matches the calculator', async ({ page }) => {
  const operator = 'Eyjafjalla the Hvít Aska';
  const query = new URLSearchParams({ operator, y: 'skill-hps', allies: '4', onlyPinned: '1', pins: 'agoat2:1' });
  await page.goto('/guides/operator-trends?' + query);
  const details = page.getByRole('complementary', { name: 'Selected operator' });
  const skills = details.getByRole('group', { name: 'Skills for ' + operator });
  const s1 = skills.getByRole('button', { name: /^S1/ });
  const s2 = skills.getByRole('button', { name: /^S2/ });
  const s3 = skills.getByRole('button', { name: /^S3/ });
  await expect(s1).toHaveAttribute('aria-pressed', 'true');
  await expect(skills.locator('img')).toHaveCount(3);
  await expect(details).toContainText('852.05');
  await s2.click();
  await expect(details).toContainText('No value for these axes with this build.');
  await s3.click();
  await expect(s3).toHaveAttribute('aria-pressed', 'true');
  await expect(details).toContainText('1,053.61');
  await details.getByRole('combobox', { name: 'Operator module' }).click();
  await page.getByRole('option', { name: 'WDM-Y · Lv 3', exact: true }).click();
  await details.getByRole('checkbox', { name: 'Ally with Elemental Injury in range' }).check();
  await expect(details).toContainText('1,427.9');
  await expect(page).toHaveURL(url => url.searchParams.get('pins') === 'agoat2:3'
    && url.searchParams.get('modules') === 'agoat2:a3' && url.searchParams.get('injuredAlly') === '1');
  await page.reload();
  await expect(s3).toHaveAttribute('aria-pressed', 'true');
  await expect(details.getByRole('checkbox', { name: 'Ally with Elemental Injury in range' })).toBeChecked();
  await page.getByRole('combobox', { name: 'Y axis', exact: true }).click();
  await page.getByRole('option', { name: 'Skill Elemental Injury recovery per second', exact: true }).click();
  await expect(details).toContainText('1,126.57');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.getByRole('combobox', { name: 'Y axis', exact: true }).click();
  await page.getByRole('option', { name: 'Normal HPS', exact: true }).click();
  await expect(details).toContainText('Regeneration HPS');
  await expect(details).toContainText('407.2');

  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill(operator);
  await page.getByRole('option', { name: operator, exact: true }).click();
  await page.getByRole('button', { name: 'Edit build', exact: true }).click();
  await page.getByRole('button', { name: /^S3 · Volcanic Echoes$/ }).click();
  await page.getByRole('combobox', { name: 'Module', exact: true }).click();
  await page.getByRole('option', { name: 'WDM-Y · Lv 3', exact: true }).click();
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
  await page.goto('/guides/operator-trends?y=atk');
  const detail = page.getByRole('complementary', { name: 'Selected operator' });
  const finder = page.getByRole('combobox', { name: 'Find operator', exact: true });
  await finder.fill('mlynr');
  await page.getByRole('option', { name: 'Młynar', exact: true }).click();
  await expect(detail.getByRole('link', { name: 'Młynar' })).toBeVisible();
  await expect(detail).toContainText('E2 Lv 90');

  await page.getByRole('heading', { name: 'Operator Trends' }).click();
  await expect(detail).toContainText('Select a point');
  await page.getByText('Plotted operators', { exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find plotted operator' }).fill('mlynr');
  const row = page.getByRole('table').getByRole('button', { name: 'Młynar', exact: true });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  const chart = page.getByRole('group', { name: /Attack by Release date scatter plot/ });
  await chart.press('Escape');
  await expect(row).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Compare operators', exact: true }).click();
  await page.getByRole('combobox', { name: 'Pin an operator' }).fill('mlynr');
  await page.getByRole('option', { name: 'Młynar', exact: true }).click();
  await detail.getByRole('button', { name: /^S3/ }).click();
  await expect(page.getByRole('combobox', { name: 'Pinned skill for Młynar' })).toContainText('S3');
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
  const query = new URLSearchParams({ x: 'atk', y: 'skill-hps', pins: 'agoat2:3', operator: name });
  await page.goto('/guides/operator-trends?' + query);
  const details = page.getByRole('complementary', { name: 'Selected operator' });
  await expect(details).toContainText('Volcanic Echoes · M3');
  await page.getByRole('button', { name: 'Imported account', exact: true }).click();
  await expect(details).toContainText('E2 Lv 60 · P4 · 50% trust');
  await expect(details).toContainText('Volcanic Echoes · M1');
  await expect(details.getByRole('combobox', { name: 'Operator module' })).toContainText('WDM-Y Lv 2');
  await details.getByRole('button', { name: /^S1/ }).click();
  await expect(details).toContainText('Soundless Sustenance · M2');
  await details.getByText('Edit operator build', { exact: true }).click();
  await details.getByRole('combobox', { name: 'Level', exact: true }).click();
  await page.getByRole('option', { name: '65', exact: true }).click();
  await expect(details).toContainText('E2 Lv 65 · P4 · 50% trust');
  await details.getByRole('combobox', { name: 'Skill rank', exact: true }).click();
  await page.getByRole('option', { name: 'M3', exact: true }).click();
  await expect(details).toContainText('Soundless Sustenance · M3');
  await page.getByRole('button', { name: 'Max level · M3', exact: true }).click();
  await expect(details).toContainText('E2 Lv 90 · P1 · 100% trust');
  await page.getByRole('button', { name: 'Imported account', exact: true }).click();
  await expect(details).toContainText('E2 Lv 65');
  await details.getByRole('button', { name: 'Reset build' }).click();
  await expect(details).toContainText('E2 Lv 60');
  await expect(details).toContainText('Soundless Sustenance · M2');
  expect(await page.evaluate(() => localStorage.getItem('arkpediaAccount'))).toBe(record);
  expect(page.url()).not.toContain('trust');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('damage per hit and total skill damage match Trends for a multi-hit attack', async ({ page }) => {
  await page.goto('/guides/operator-trends?x=total-skill-damage&y=skill-damage-per-hit&pins=angel%3A3&onlyPinned=1&operator=Exusiai');
  const details = page.getByRole('complementary', { name: 'Selected operator' });
  await expect(details).toContainText('334.58');
  await expect(details).toContainText('31,366.88');
  await page.goto('/dps-calculator');
  await page.getByRole('combobox', { name: 'Add operator', exact: true }).fill('Exusiai');
  await page.getByRole('option', { name: 'Exusiai', exact: true }).click();
  const comparison = page.getByRole('group', { name: 'Selected target results' });
  const measure = page.getByRole('combobox', { name: 'Measure', exact: true });
  for (const [label, value] of [['Damage per hit', '334.58'], ['Total skill damage', '31,366.88']]) {
    await measure.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(comparison.locator('strong')).toContainText(value);
  }
});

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
