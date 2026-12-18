import { expect, test, type Page } from '@playwright/test';
import { readRecord } from '../../endfield/lib/files';

test.skip(!readRecord('endfield-builds.json'), 'Older data release without gear');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed: ['endfield-operator-build'], refreshAfterMs: 60_000 } }));
});

async function pick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function editTargets(page: Page) {
  await expect(page.getByRole('dialog')).toBeVisible();
  const edit = page.getByRole('button', { name: 'Edit targets', exact: true });
  if (await edit.isVisible()) await edit.click();
}

test('gear filters combine, clear and transfer the artificed item to a build', async ({ page }) => {
  await page.goto('/endfield/gear');
  const search = page.getByRole('searchbox', { name: 'Search gear or effects' });
  await search.fill('crit rate');
  await expect(page.getByText('Emergency Comm', { exact: true })).toBeVisible();
  await search.fill('no-such-gear');
  await expect(page.getByText('No matching gear')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await page.getByRole('button', { name: 'Gloves', exact: true }).click();
  await pick(page, 'Gear set', 'Æthertech');
  await pick(page, 'Main stat', 'Agility');
  await pick(page, 'Substat', 'Strength');
  await pick(page, 'Bonus effect', 'Arts Intensity');
  await page.getByText('Æthertech Gloves', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Agility +3' }).click();
  await dialog.getByRole('link', { name: 'Try in simulator' }).click();
  await expect(page.getByRole('button', { name: /Change Gloves · Æthertech Gloves/ })).toBeVisible();
  await page.getByText('Artificing', { exact: false }).first().click();
  await expect(page.getByRole('button', { name: 'Agility +3' })).toHaveAttribute('aria-pressed', 'true');
});

test('a compatible weapon, essence, training and material costs update in place', async ({ page }) => {
  await page.goto('/endfield/operators/kay');
  await page.getByRole('link', { name: 'Build simulator' }).click();
  await expect(page.getByRole('button', { name: /Select operator · Kay/ })).toBeVisible();
  const stats = page.locator('dl[aria-live]');
  await expect(stats).toContainText("6'354");
  await page.getByRole('button', { name: 'Equip Weapon' }).click();
  await expect(page.getByRole('button', { name: 'Lupine Scarlet' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sweet Deal' }).click();
  for (const name of ['Operator Potential', 'Weapon Potential']) {
    const trigger = page.getByRole('combobox', { name });
    await expect(trigger).toHaveText('Potential 0');
    await expect(trigger.locator('svg path[fill="var(--ef-yellow)"]')).toHaveCount(1);
  }
  await page.locator('summary').filter({ hasText: 'Essence & etching' }).click();
  await page.getByRole('button', { name: 'Match weapon' }).click();
  await pick(page, 'Attribute Etching', 'Etching +6');
  await pick(page, 'Secondary Etching', 'Etching +6');
  await pick(page, 'Skill Etching', 'Etching +3');
  await pick(page, 'Weapon Potential', 'Potential 5');
  await pick(page, 'Operator Potential', 'Potential 2');
  await page.locator('summary').filter({ hasText: 'Attribute nodes' }).click();
  await page.getByRole('button', { name: '4', exact: true }).click();
  const expand = page.getByRole('button', { name: /More stats/ });
  if (await expand.isVisible()) await expand.click();
  await expect(page.locator('main')).toContainText('150.4%');
  await expect(page.locator('main')).toContainText('53.33%');
  await expect(page.getByRole('combobox', { name: 'Operator Potential' }).locator('img')).toHaveAttribute('src', /potential-2\.webp/);
  await expect(page.getByRole('combobox', { name: 'Weapon Potential' }).locator('img')).toHaveAttribute('src', /potential-5\.webp/);
  // A missing or shorter delta must not move the current value.
  const values = page.getByRole('region', { name: 'Stats' }).locator('dl[data-expanded], dl[data-expanded] ~ div dl');
  const edges = await values.locator('dd b').evaluateAll(items => items.map(item => item.getBoundingClientRect().right));
  expect(edges.length).toBeGreaterThan(4);
  expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
  await expect(page).toHaveURL(/nodes=4/);
  await page.reload();
  await expect(page.locator('main')).toContainText('150.4%');
  await page.getByRole('button', { name: 'Level-up materials' }).click();
  const materials = page.getByRole('dialog');
  await materials.getByRole('tab', { name: 'By upgrade' }).click();
  await expect(materials.getByRole('region', { name: 'Operator level' })).toContainText("537'620");
  await editTargets(page);
  await materials.getByRole('spinbutton', { name: 'Target level', exact: true }).fill('20');
  const nodes = materials.getByRole('spinbutton', { name: 'Target attribute nodes' });
  if (await nodes.isEnabled()) {
    await expect(materials.getByRole('button', { name: 'Apply targets' })).toBeDisabled();
    await nodes.fill('0');
  }
  await materials.getByRole('button', { name: 'Apply targets' }).click();
  await expect(page.getByRole('spinbutton', { name: 'Level', exact: true }).first()).toHaveValue('20');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Kay’s skill ranks, hit previews and healing reflect her current build', async ({ page }) => {
  await page.goto('/endfield/operator-build?operator=chr_0040_sweetpie');
  await expect(page.locator('[data-affinity="Main"] dt')).toContainText('Strength');
  await expect(page.locator('[data-affinity="Sub"] dt')).toContainText('Agility');
  const skills = page.getByRole('tab', { name: 'Skills', exact: true });
  await skills.click();
  await page.getByRole('button', { name: /^Ultimate · Rank/ }).click();
  const slider = page.getByRole('slider', { name: 'Ultimate rank' });
  const panel = page.getByRole('tabpanel', { name: 'Skills' });
  const hit = panel.locator('dd').first();
  const healing = panel.locator('section').filter({ hasText: 'Healing' });
  await expect(healing).toContainText('Agility');
  await expect(page.locator('[data-source="true"] dt').filter({ hasText: 'Agility' })).toBeVisible();
  const original = await hit.innerText();
  await slider.press('End');
  await expect(slider).toHaveValue('12');
  await expect(hit).not.toHaveText(original);
  const normal = await hit.innerText();
  await pick(page, 'Damage preview', 'Critical hit');
  await expect(hit).not.toHaveText(normal);
  await page.getByRole('button', { name: 'Show calculations' }).click();
  await expect(healing.locator('dt small').first()).toBeVisible();
  const treatment = await healing.locator('dd').first().innerText();
  await page.getByRole('spinbutton', { name: 'Level', exact: true }).first().fill('20');
  await expect(healing.locator('dd').first()).not.toHaveText(treatment);
  await expect(page).toHaveURL(/skills=1(?:%2C|,)1(?:%2C|,)1(?:%2C|,)12/i);
  await expect(page).toHaveURL(/[?&]skill=ultimate/);
  await expect(page).toHaveURL(/[?&]hit=critical/);
  await page.reload();
  await expect(skills).toHaveAttribute('aria-selected', 'true');
  await expect(slider).toHaveValue('12');
  await expect(panel.getByRole('combobox', { name: 'Damage preview' })).toContainText('Critical hit');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(slider).toHaveValue('1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('saved loadouts compare, reload and restore Kay’s battle skill', async ({ page }) => {
  const gear = ['body_03', 'hand_03', 'edc_03', 'edc_03'].map(slot => 'item_equip_t4_suit_criti01_' + slot).join(',');
  await page.goto('/endfield/operator-build?operator=chr_0040_sweetpie&weapon=wpn_lance_0017&skill=battle&gear=' + gear);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const library = button('Loadouts');
  const dialog = page.getByRole('dialog');
  const rank = page.getByRole('slider', { name: 'Battle Skill rank' });
  await expect(rank).toHaveValue('1');
  const hit = page.getByRole('tabpanel', { name: 'Skills' }).locator('dd').first();
  const base = await hit.innerText();
  await rank.press('End');
  await expect(hit).not.toHaveText(base);
  const savedHit = await hit.innerText();
  await library.click();
  await dialog.getByLabel('Loadout name').fill('MI Security');
  await button('Save current').click();
  await button('Compare').click();
  await rank.press('Home');
  await expect(hit.locator('span')).toHaveAttribute('data-negative', 'true');
  await button('Stop comparing').click();
  await expect(hit).toHaveText(base);
  await button('Reset').click();
  await expect(page).not.toHaveURL(/gear=/);
  await page.reload();
  await library.click();
  await button('Apply gear only').click();
  await expect(page).toHaveURL(/gear=/);
  await expect(page).not.toHaveURL(/weapon=/);
  await library.click();
  await button('Load').click();
  await expect(hit).toHaveText(savedHit);
  await expect(page).toHaveURL(/weapon=wpn_lance_0017/);
  await library.click();
  await button('Delete').click();
  await button('Confirm delete').click();
  await expect(dialog).not.toContainText('MI Security');
  await page.keyboard.press('Escape');
  await expect(library).toBeFocused();
});

test('level-up plan separates all eleven upgrade paths and combines shared materials exactly once', async ({ page }) => {
  test.skip(!readRecord<{ upgrades?: { talents?: unknown } }>('endfield-builds.json')?.upgrades?.talents, 'Snapshot predates talent costs');
  await page.goto('/endfield/operator-build?operator=chr_0040_sweetpie&weapon=wpn_lance_0017~20~0&skills=1,2,1,1');
  await page.getByRole('button', { name: 'Level-up materials' }).click();
  const dialog = page.getByRole('dialog');
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const region = (name: string) => dialog.getByRole('region', { name, exact: true });
  const field = (name: string) => dialog.getByRole('spinbutton', { name, exact: true });
  const view = (name: string) => dialog.getByRole('tab', { name }).click();
  await editTargets(page);
  await expect(field('Target Weapon level')).toHaveValue('20');
  await expect(field('Target Battle Skill')).toHaveValue('2');
  await expect(field('Target Truly Wild Smithing')).toHaveValue('0');
  await expect(field('Current Bottomless Arsenal')).toHaveAttribute('min', '1');
  await expect(field('Current Bottomless Arsenal')).toHaveValue('1');
  await expect(field('Current Have a Waffle!')).toHaveValue('0');
  await button('Max all').click();
  await expect(field('Target Honey Waffle Break')).toHaveValue('2');
  await expect(region('Total')).toContainText("1'792'110");
  await expect(region('Total').getByText('T-Creds')).toHaveCount(1);
  await view('By upgrade');
  await expect(region('Total')).toHaveCount(0);
  await expect(region('Weapon level')).toContainText("467'090");
  await region('Weapon level').locator('summary').click();
  await expect(region('Weapon level').getByRole('list')).toContainText("2'524'080 EXP");
  await expect(region('Attribute nodes')).toContainText("20'800");
  for (const name of ['Basic Attack', 'Battle Skill', 'Combo Skill', 'Ultimate']) {
    await expect(region(name)).toContainText("172'200");
  }
  await expect(region('Bottomless Arsenal')).toContainText('1 → 3');
  await expect(region('Have a Waffle!')).toContainText('0 → 2');
  await expect(region('Truly Wild Smithing')).toContainText("9'600");
  await expect(region('Honey Waffle Break')).toContainText("23'000");
  await view('Both');
  await expect(region('Total')).toContainText("1'792'110");
  await expect(region('Weapon level')).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Include Weapon level' }).uncheck();
  await expect(region('Weapon level')).toHaveCount(0);
  await expect(region('Total')).toContainText("1'325'020");
  expect(await dialog.getByRole('tabpanel').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button('Reset').click();
  await field('Current Weapon level').fill('40');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(button('Save image')).toBeDisabled();
  await expect(button('Copy image')).toBeDisabled();
  await field('Target Weapon level').fill('60');
  await field('Target Ultimate').fill('12');
  await button('Apply targets').click();
  await expect(page).toHaveURL(/weapon=wpn_lance_0017(?:~|%7E)60/);
  await expect(page).toHaveURL(/skills=1%2C2%2C1%2C12/);
});

test('unequipped weapon and equal levels need no material or export', async ({ page }) => {
  await page.goto('/endfield/operator-build?operator=chr_0040_sweetpie&level=1');
  await page.getByRole('button', { name: 'Level-up materials' }).click();
  const dialog = page.getByRole('dialog');
  await editTargets(page);
  await expect(dialog.getByRole('checkbox', { name: 'Include Weapon level' })).toBeDisabled();
  await expect(dialog.getByRole('status')).toContainText('Choose an upgrade');
  await expect(dialog.getByRole('button', { name: 'Save image' })).toBeDisabled();
  await dialog.getByRole('spinbutton', { name: 'Target level', exact: true }).fill('90');
  await expect(dialog.getByRole('button', { name: 'Save image' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('material ranges stay local to each operator and weapon, and Reset clears the displayed plan', async ({ page }) => {
  test.skip(!readRecord<{ upgrades?: { talents?: unknown } }>('endfield-builds.json')?.upgrades?.talents, 'Snapshot predates talent costs');
  const kay = '/endfield/operator-build?operator=chr_0040_sweetpie&level=90&weapon=wpn_lance_0017~20~0';
  const dialog = page.getByRole('dialog');
  const field = (name: string) => dialog.getByRole('spinbutton', { name, exact: true });
  async function open(url?: string) {
    if (url) await page.goto(url);
    await page.getByRole('button', { name: 'Level-up materials' }).click();
    await editTargets(page);
  }

  await open(kay);
  const url = page.url();
  await field('Current level').fill('30');
  await field('Target level').fill('83');
  await field('Current Weapon level').fill('15');
  await field('Target Weapon level').fill('50');
  await field('Target Bottomless Arsenal').fill('3');
  await field('Current Bottomless Arsenal').fill('2');
  await field('Target Truly Wild Smithing').fill('2');
  await expect(dialog.getByText('Ranges saved on this device')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(url);
  await open();
  await expect(field('Current level')).toHaveValue('30');
  await page.reload();
  await open();
  await expect(field('Target level')).toHaveValue('83');
  await expect(field('Current Weapon level')).toHaveValue('15');
  await expect(field('Target Weapon level')).toHaveValue('50');
  await expect(field('Current Bottomless Arsenal')).toHaveValue('2');
  await expect(field('Target Truly Wild Smithing')).toHaveValue('2');

  await open('/endfield/operator-build?operator=chr_0002_endminm&level=12');
  await expect(field('Current level')).toHaveValue('1');
  await expect(field('Target level')).toHaveValue('12');
  await expect(dialog.getByText('Base skills')).toHaveCount(0);
  await field('Current level').fill('7');
  await open(kay.replace('0017~20', '0003~23') + '&skills=1,4,1,1');
  await expect(field('Current level')).toHaveValue('30');
  await expect(field('Target Battle Skill')).toHaveValue('4');
  await expect(field('Current Weapon level')).toHaveValue('1');
  await expect(field('Target Weapon level')).toHaveValue('23');
  await field('Target Weapon level').fill('47');
  await dialog.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(field('Target Weapon level')).toHaveValue('23');
  await open(kay);
  await expect(field('Target Weapon level')).toHaveValue('50');
  await expect(field('Current level')).toHaveValue('1');
  await expect(field('Target Bottomless Arsenal')).toHaveValue('1');
  await open('/endfield/operator-build?operator=chr_0002_endminm&level=12');
  await expect(field('Current level')).toHaveValue('7');
});

test('material planning remains usable with broken or blocked browser storage', async ({ page }) => {
  const url = '/endfield/operator-build?operator=chr_0040_sweetpie&level=60';
  await page.goto(url);
  const key = 'arkpedia:endfield:materials:v1:chr_0040_sweetpie';
  await page.evaluate(key => localStorage.setItem(key, '{"level":[99,100],"basic":[2,1]}'), key);
  const dialog = page.getByRole('dialog');
  const open = async () => {
    await page.getByRole('button', { name: 'Level-up materials' }).click();
    await editTargets(page);
  };
  const level = dialog.getByRole('spinbutton', { name: 'Target level', exact: true });
  await open();
  await expect(level).toHaveValue('60');
  await page.keyboard.press('Escape');
  await page.evaluate(key => localStorage.setItem(key, '{'), key);
  await open();
  await expect(level).toHaveValue('60');
  await level.fill('66');
  await page.keyboard.press('Escape');
  await open();
  await expect(level).toHaveValue('66');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Unavailable', 'SecurityError'); } });
  });
  await open();
  await expect(dialog.getByText(/Browser storage unavailable/)).toBeVisible();
  await level.fill('72');
  await expect(level).toHaveValue('72');
  await expect(dialog.getByRole('button', { name: 'Save image' })).toBeEnabled();
});
