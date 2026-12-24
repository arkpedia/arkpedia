import { expect, test, type Page } from '@playwright/test';

const path = '/game-modes/is';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const enemyCells = (page: Page, name: string | RegExp) => page.getByRole('table', { name: 'Enemies' })
  .getByRole('row').filter({ has: button(page, name) }).getByRole('cell');
const spawns = (page: Page, name: string | RegExp) => enemyCells(page, name).first().locator('span').last();

async function choose(page: Page, name: string, value: string) {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: value, exact: true }).click();
}

test('IS stage links open the exact layout and respect run changes after returning from details', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  const slug = 'isw-no_level_obt_roguelike_ro5_dlc1_level_rogue5_3-1_dlc1';
  await page.goto(path + '?season=6&stage=' + slug);
  const variant = page.getByRole('combobox', { name: 'Variant' });
  await expect(page.getByRole('heading', { name: 'Hook, Line, and Sinker', exact: true })).toBeInViewport();
  await expect(page.locator('[data-is-operation] .stage-scrub')).toBeVisible();
  await expect(variant).toContainText('Variant 2');
  await choose(page, 'Difficulty', 'Guided Tour 5');
  await button(page, 'Emergency').click();
  await page.getByRole('link', { name: /Stage details/ }).click();
  await expect(page).toHaveURL('/stages/browse?s=' + slug);
  await page.goBack();
  await expect(variant).toContainText('Variant 2');
  await expect(button(page, 'Emergency')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'Difficulty' })).toContainText('5');
  await choose(page, 'Variant', 'Original');
  // The address follows the shown layout, so a reload or a shared link opens the same one.
  await expect(page).toHaveURL(path + '?season=6&floor=3&stage=isw-no_level_obt_roguelike_ro5_level_rogue5_3-1');
  await page.reload();
  await expect(variant).toContainText('Original');
});

test('IS stage links open gated bosses at their minimum difficulty and release selection on lowering it', async ({ page }) => {
  await page.goto(path + '?season=4&stage=isw-df_level_obt_roguelike_ro3_level_rogue3_b-4-b');
  await expect(page.getByRole('heading', { name: 'Ice-Cold Image', exact: true })).toBeInViewport();
  await expect(page.getByRole('combobox', { name: 'Difficulty' })).toContainText('12');
  await choose(page, 'Difficulty', 'Braving Nature 11');
  await expect(page).toHaveURL(/\/game-modes\/is\?season=4&floor=[^&]+$/);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Difficulty' })).toContainText('11');
  await expect(page.locator('[data-is-operation]')).toHaveCount(0);
});

test('IS6 separates layouts, enemy pools, difficulty and emergency, and keeps the run across guide views', async ({ page }) => {
  await page.goto(path + '?season=6');
  await expect(page.locator('meta[name=robots]').first()).toHaveAttribute('content', /noindex/);
  await button(page, /Whack-A-Mus/).click();
  const table = page.getByRole('table', { name: 'Enemies' });
  await expect(button(page, 'Normal')).toHaveAttribute('aria-pressed', 'true');
  await expect(spawns(page, 'Fieldmus Bruiser')).toHaveText('2');
  await expect(page.locator('.stage-embedded')).toContainText('/38');
  await expect(table).toContainText('Possible');
  await expect(table).not.toContainText("Little Ba'jie");
  await expect(spawns(page, 'Fieldmus')).toHaveText('36');
  await button(page, 'Fieldmus').click();
  const dialog = page.getByRole('dialog', { name: 'Fieldmus' });
  await expect(dialog).toContainText("1'700");
  await expect(dialog).toContainText("1'360");
  await page.keyboard.press('Escape');

  await choose(page, 'Variant', 'Variant 2');
  await expect(table).toContainText("Little Ba'jie");
  await button(page, 'Emergency').click();
  await expect(button(page, 'Normal')).toHaveAttribute('aria-pressed', 'false');
  await expect(spawns(page, 'Fieldmus Bruiser')).toHaveText('4');
  await expect(page.locator('.stage-embedded')).toContainText('/40');
  await choose(page, 'Difficulty', 'Guided Tour 18');
  await expect(page.locator('main')).toContainText('Each floor');
  await expect(table).not.toContainText("1'360");

  await button(page, 'Ending guide').click();
  await expect(table).toBeHidden();
  await expect(page.getByRole('group', { name: 'Floor' })).toBeHidden();
  await page.getByText('Orderly Placation', { exact: false }).first().click();
  await expect(page.locator('main details[open] ol').first()).toBeVisible();
  await button(page, /Back to run/).click();
  await expect(button(page, 'Emergency')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'Variant' })).toContainText('Variant 2');
  await button(page, /All stages/).click();
  await expect(button(page, /Whack-A-Mus/)).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('IS squad builds reflect owned artifacts, reset clears the run', async ({ page }) => {
  await page.goto(path + '?season=6');
  await button(page, 'Squad').click();
  await page.getByRole('combobox', { name: 'Search operators', exact: true }).fill('Hoshiguma');
  await page.getByRole('option', { name: 'Hoshiguma', exact: true }).click();
  const table = page.getByRole('table', { name: 'Team stat comparison' });
  const member = table.getByRole('row').filter({ has: button(page, 'Edit Hoshiguma build') });
  await expect(member.getByRole('cell').first()).toContainText(/\d'\d{3}/);
  await button(page, 'Edit Hoshiguma build').click();
  await expect(page.getByRole('dialog').getByRole('table')).toContainText(/\d'\d{3}/);
  await page.keyboard.press('Escape');
  const defense = member.getByRole('cell').nth(2);
  await expect(defense).toContainText(/\d+/);
  const original = await defense.innerText();
  await button(page, 'Artifacts').click();
  const search = page.getByLabel('Search by name or effect', { exact: true });
  await search.fill('Military Mirror Armor');
  await button(page, /Military Mirror Armor/).click();
  await search.fill('Golden Chalice');
  await button(page, /Golden Chalice/).click();
  await page.getByRole('spinbutton', { name: 'Ingots' }).fill('25');
  await button(page, 'Done').click();
  await expect(defense).not.toHaveText(original);
  await expect(defense).toContainText('+');
  await button(page, 'Reset run').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(table).toBeHidden();
  await expect(button(page, 'Artifacts')).toBeVisible();
});

test('IS retry, global numbering, season rules, archive lookup and return to an open stage', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/is-planner/6', route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto(path + '?season=6');
  await button(page, 'Try again').click();
  await button(page, /Whack-A-Mus/).click();
  await button(page, /IS2 · Phantom/).click();
  await button(page, 'Run settings').click();
  await expect(page.getByRole('dialog')).toContainText('Play');
  await button(page, 'Done').click();
  await choose(page, 'Difficulty', 'Formal Investigation 14');
  await button(page, 'Archive').click();
  await page.getByLabel('Search by name or effect').fill('Accident');
  await button(page, /Accident/).click();
  await button(page, 'First 20s').click();
  await expect(page.locator('main')).toContainText('First 20s after spawn');
  await button(page, /IS3 · Mizuki/).click();
  await button(page, 'Run settings').click();
  await expect(page.getByRole('dialog')).toContainText('Light');
  await button(page, 'Done').click();
  await button(page, /IS6 · Sui/).click();
  await expect(page.getByRole('heading', { name: 'Whack-A-Mus' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the tab keeps an edited run through stage navigation, reload and season switches, until reset', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path + '?season=6');
  await button(page, /Whack-A-Mus/).click();
  await choose(page, 'Difficulty', 'Guided Tour 5');
  await choose(page, 'Variant', 'Variant 2');
  await button(page, 'Emergency').click();
  await button(page, 'Run settings').click();
  const squad = page.getByRole('dialog').getByRole('button', { name: /^Leader Squad (?!\+)/ });
  await squad.click();
  await button(page, 'Done').click();
  await button(page, 'Artifacts').click();
  await page.getByLabel('Search by name or effect', { exact: true }).fill('Military Mirror Armor');
  await button(page, /Military Mirror Armor/).click();
  await button(page, 'Done').click();
  await button(page, 'Squad').click();
  await page.getByRole('combobox', { name: 'Search operators', exact: true }).fill('Amiya');
  await page.getByRole('option', { name: 'Amiya', exact: true }).click();
  await button(page, 'Edit Amiya build').click();
  const level = page.getByRole('spinbutton', { name: 'Operator level' });
  await level.fill('21');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: /Stage details/ }).click();
  await page.waitForURL(/\/stages\/browse/);
  await page.goBack();
  const stage = page.getByRole('heading', { name: 'Whack-A-Mus' });
  await expect(stage).toBeVisible();
  await expect(button(page, 'Emergency')).toHaveAttribute('aria-pressed', 'true');

  await button(page, /IS2 · Phantom/).click();
  await button(page, /Accident/).click();
  await page.goto(path);
  // The newest Global season opens on a bare visit. Choosing an older one restores its run.
  await expect(page.locator('[data-is-theme]').filter({ hasNotText: 'CN' }).last()).toHaveAttribute('aria-pressed', 'true');
  await button(page, /IS2 · Phantom/).click();
  await expect(page.getByRole('heading', { name: 'Accident' })).toBeVisible();
  await button(page, /IS6 · Sui/).click();
  await expect(stage).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Difficulty' })).toContainText('5');
  await expect(page.getByRole('combobox', { name: 'Variant' })).toContainText('Variant 2');
  await expect(button(page, 'Emergency')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, /Artifacts · 1/)).toBeVisible();
  await button(page, 'Run settings').click();
  await expect(squad).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Done').click();
  await button(page, 'Edit Amiya build').click();
  await expect(level).toHaveValue('21');
  await page.keyboard.press('Escape');
  await button(page, 'Reset run').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
  await page.reload();
  await expect(button(page, /Whack-A-Mus/)).toBeVisible();
  await expect(button(page, 'Artifacts')).toBeVisible();
  await expect(button(page, 'Edit Amiya build')).toHaveCount(0);
  await button(page, /IS2 · Phantom/).click();
  await expect(page.getByRole('heading', { name: 'Accident' })).toBeVisible();
});

test('IS4 archive keeps locked bosses unavailable until Braving Nature 12', async ({ page }) => {
  await page.goto(path + '?season=4');
  await button(page, 'Archive').click();
  const locked = button(page, /Ice-Cold Image/);
  await expect(locked).toBeDisabled();
  await button(page, /Back to run/).click();
  await choose(page, 'Difficulty', 'Braving Nature 12');
  await button(page, 'Archive').click();
  await locked.click();
  await expect(page.getByRole('heading', { name: 'Ice-Cold Image' })).toBeVisible();
  await choose(page, 'Difficulty', 'Braving Nature 11');
  await expect(page.getByRole('heading', { name: 'Ice-Cold Image' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Difficulty' })).toContainText('11');
  await expect(page.getByRole('heading', { name: 'Ice-Cold Image' })).toBeHidden();
});

test('ending checklists stay with their theme through a return to the run and reset', async ({ page }) => {
  await page.goto(path + '?season=6');
  const guide = button(page, 'Ending guide');
  const back = button(page, /Back to run/);
  const title = page.locator('main summary').filter({ hasText: 'Orderly Placation' });
  const list = page.locator('main details[open] ol:visible');
  const first = list.getByRole('checkbox').first();
  await guide.click();
  await expect(list).toHaveCount(0);
  await title.click();
  await first.check();
  await expect(title).toContainText('1 / 2');
  await back.click();
  await guide.click();
  await expect(first).toBeChecked();
  // The address keeps the guide and its open ending, so a reload returns to them.
  await page.reload();
  await expect(back).toBeVisible();
  await expect(first).toBeChecked();
  await button(page, /IS2 · Phantom/).click();
  await guide.click();
  await expect(list).toHaveCount(0);
  await button(page, /IS6 · Sui/).click();
  await expect(first).toBeChecked();
  await back.click();
  await button(page, 'Reset run').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
  await guide.click();
  await expect(list).toHaveCount(0);
  await title.click();
  await expect(first).not.toBeChecked();
});

test('ending artwork and route items reveal their details without changing progress', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path + '?season=6');
  await button(page, 'Ending guide').click();
  const title = page.locator('main summary').filter({ hasText: 'Orderly Placation' });
  const art = button(page, /View artwork · Orderly Placation/);
  const scroll = button(page, /Avoid Inkless Scroll/i);
  await expect(art).toHaveCount(0);
  await expect(scroll).toHaveCount(0);
  await title.click();
  const reveal = button(page, /Spoiler · Reveal artwork · Orderly Placation/);
  await expect(reveal.locator('img')).toHaveCSS('filter', /blur/);
  await expect(art).toHaveCount(0);
  if (isMobile) await reveal.tap();
  else await reveal.press('Enter');
  await expect(art).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(art.locator('img')).toHaveCSS('filter', 'none');
  await expect(art.locator('img')).toHaveAttribute('src', /pic_rogue_5_47\.webp/);
  await expect(scroll.locator('img')).toHaveAttribute('src', /rogue_5_relic_final_6\.webp/);
  if (isMobile) await scroll.tap();
  else await scroll.press('Enter');
  const details = page.getByRole('region', { name: 'Inkless Scroll' });
  await expect(details.getByText('Inkless Scroll', { exact: true })).toBeVisible();
  await expect(details).toContainText('Unsealed Case');
  await expect(details).toContainText('+3 Hope');
  const link = details.getByRole('button', { name: 'View in Artifacts' });
  await link.click();
  const picker = page.getByRole('dialog', { name: 'Artifacts' });
  await expect(picker.getByRole('searchbox', { name: 'Search by name or effect' })).toHaveValue('Inkless Scroll');
  const match = picker.getByRole('button', { name: /Inkless Scroll/ }).first();
  await expect(match).toHaveAttribute('aria-pressed', 'false');
  await expect(match).toContainText('+3 Hope');
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();
  await button(page, /Avoid Cloud & Paint/i).click();
  await expect(details).toBeHidden();
  await expect(scroll).toHaveAttribute('aria-expanded', 'false');
  const next = page.getByRole('region', { name: 'Cloud & Paint' });
  await expect(next).toContainText('A Game of Weiqi');
  await button(page, /Avoid Cloud & Paint/i).press('Space');
  await expect(next).toBeHidden();
  await art.press('Enter');
  const viewer = page.getByRole('dialog', { name: /Orderly Placation/ });
  await expect(viewer).toBeVisible();
  // The site header and sticky run controls must both be behind the overlay.
  await expect.poll(() => viewer.evaluate(dialog =>
    [10, 75, 350].map(y => dialog.contains(document.elementFromPoint(200, y))),
  )).toEqual([true, true, true]);
  await page.keyboard.press('Escape');
  await expect(art).toBeFocused();
  await expect(page.locator('main details[open] input:checked')).toHaveCount(0);
  await title.click();
  await expect(scroll).toHaveCount(0);
  await title.click();
  await expect(art).toBeVisible();
  await page.locator('main summary').filter({ hasText: 'Scroll of Scars' }).click();
  await expect(button(page, /Spoiler · Reveal artwork · Scroll of Scars/)).toBeVisible();
  await page.reload();
  await expect(art).toBeVisible();
  await button(page, /Hide artwork · Orderly Placation/).click();
  await expect(reveal).toBeFocused();
  await page.reload();
  await expect(reveal).toBeVisible();
});

test('an older asset pin falls back to labeled theme art for Impeccable Day', async ({ page }) => {
  let requested = false;
  await page.route(url => decodeURIComponent(url.pathname).endsWith('/pic_rogue_4_48.webp'), route => {
    requested = true;
    return route.fulfill({ status: 404 });
  });
  await page.goto(path + '?season=5');
  await button(page, 'Ending guide').click();
  await page.locator('main summary').filter({ hasText: 'Impeccable Day' }).click();
  const fallback = button(page, /View artwork · Theme artwork · Sarkaz/);
  await button(page, /Spoiler · Reveal artwork · Theme artwork · Sarkaz/).click();
  await expect(fallback.locator('img')).toHaveAttribute('src', /rogue_4_update.*bg\.webp/);
  expect(requested).toBe(true);
  await expect(page.getByText(/Theme artwork · Sarkaz/)).toBeVisible();
  await fallback.click();
  await expect(page.getByRole('dialog', { name: /Theme artwork · Sarkaz/ })).toBeVisible();
});

test('the CCB viewer plays the selected IS stage, accepts squad members and returns focus to its card', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path + '?season=6');
  if (isMobile) await choose(page, 'Floor', 'Floor 3');
  else await button(page, 'Floor 3').click();
  const card = button(page, /Sword, Glaive, Spear/);
  await card.click();
  await expect(page.getByText('No Emergency variant')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Operation type' })).toHaveCount(0);
  const viewer = page.locator('[data-is-operation] .stage-embedded');
  await expect(viewer.locator('.stage-map-area svg').first()).toBeVisible();
  await expect(viewer).toContainText('13/27');
  const timeline = viewer.getByRole('slider', { name: 'Scrub the battle timeline' });
  await button(page, 'Play').click();
  await expect.poll(async () => Number(await timeline.inputValue())).toBeGreaterThan(0);
  await button(page, 'Pause').click();
  await button(page, 'Paths').click();
  await expect(button(page, 'Paths')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'In-game view').click();
  await expect(viewer.locator('.stage-briefing-art img').first()).toBeVisible();
  await button(page, 'In-game view').click();
  await button(page, 'Squad').click();
  await page.getByRole('combobox', { name: 'Search operators', exact: true }).fill('Amiya');
  await page.getByRole('option', { name: 'Amiya', exact: true }).click();
  await button(page, 'Deploy').click();
  await expect(viewer.getByRole('button', { name: 'Team (1)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(viewer.locator('.stage-deploy-op[title*="Amiya"]')).toBeVisible();
  await button(page, /All stages/).click();
  await expect(card).toBeFocused();
  await expect(viewer).toHaveCount(0);

  await button(page, /IS2 · Phantom/).click();
  await button(page, /Accident/).click();
  await expect(viewer.locator('.stage-map-area svg').first()).toBeVisible();
  await button(page, 'Step forward 5 seconds').click();
  await expect(timeline).toHaveValue('5');
  await button(page, 'Emergency').click();
  await expect(viewer).toContainText('/24');
  await expect(spawns(page, /Ursus Assault Crossbowman/)).toHaveText('2');
  await timeline.fill('74');
  await expect(viewer.locator('image[href*="Ursus"][href*="Crossbowman"]').first()).toBeVisible();
});

test('IS6 shows individual stats separately from spawns in both operation modes', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path + '?season=6');
  if (isMobile) await choose(page, 'Floor', 'Floor 3');
  else await button(page, 'Floor 3').click();
  await button(page, /Hook, Line, and Sinker/).click();
  await choose(page, 'Difficulty', 'Guided Tour 5');
  const modes = page.getByRole('group', { name: 'Operation type' });
  const normal = modes.getByRole('button', { name: 'Normal' });
  const emergency = modes.getByRole('button', { name: 'Emergency' });
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
  const name = 'Professional Performer';
  const cells = enemyCells(page, name);
  await expect(spawns(page, name)).toHaveText('16');
  await expect(cells.nth(1).getByText("6'686", { exact: true })).toBeVisible();
  await expect(cells.nth(2).getByText('371', { exact: true })).toBeVisible();
  await expect(cells.nth(6)).toContainText('1.5');
  await expect(cells.nth(1)).toContainText("+2'186");
  await expect(button(page, /Gopnik.*Coin effect/)).toBeVisible();
  await expect(button(page, /Gopnik.*Random draw/)).toBeVisible();
  await button(page, name).click();
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toContainText("4'500");
  await expect(dialog).toContainText("6'685.61");
  await expect(dialog).toContainText('Applied to stats');
  await expect(dialog).toContainText('compounded over 3 floors');
  await expect(dialog).toContainText('Weight');
  await page.keyboard.press('Escape');
  await emergency.click();
  await expect(emergency).toHaveAttribute('aria-pressed', 'true');
  await expect(cells.nth(1)).toContainText("8'023");
  await expect(cells.nth(6)).toContainText('2.25');
  await normal.click();
  await expect(emergency).toHaveAttribute('aria-pressed', 'false');
  await expect(cells.nth(1)).toContainText("6'686");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('Weight shows artifact changes separately from conditional Weightless effects', async ({ page }) => {
  async function equip(name: string) {
    await button(page, 'Artifacts').click();
    await page.getByLabel('Search by name or effect', { exact: true }).fill(name);
    await button(page, new RegExp(name)).click();
    await button(page, 'Done').click();
  }
  await page.goto(path + '?season=6');
  await button(page, /Whack-A-Mus/).click();
  const weight = enemyCells(page, 'Fieldmus').nth(7);
  await expect(weight.getByText('1', { exact: true })).toBeVisible();
  await equip('Gravity Defying Machine');
  await expect(weight.getByText('-1', { exact: true })).toBeVisible();
  await expect(weight.getByText('-2', { exact: true })).toBeVisible();
  await button(page, 'Fieldmus').click();
  const dialog = page.getByRole('dialog');
  const comparison = dialog.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Weight' }) });
  await expect(comparison.getByRole('cell')).toHaveText(['1', '-1', '-2']);
  await expect(dialog).toContainText('Gravity Defying Machine');
  await page.keyboard.press('Escape');

  await page.goto(path + '?season=4');
  await button(page, /Prisoners' Night/).click();
  await equip('Cloud-Moving Totem');
  await button(page, 'Ordinary Prisoner').click();
  await expect(comparison.getByRole('cell')).toHaveText(['1', '1', '—']);
  await expect(dialog).toContainText('Weightless effect');
});

test('IS6 variant shortcuts inspect the selected random draw and keep flavour text optional', async ({ page }) => {
  await page.goto(path + '?season=6');
  await button(page, /Whack-A-Mus/).click();
  const viewer = page.locator('[data-is-operation]');
  const enemies = page.getByRole('table', { name: 'Enemies' });
  const applied = page.getByText('Applied to stats', { exact: true }).first();
  const flavour = page.getByText(/Legend says the musbeasts/);
  await expect(viewer.locator('.stage-scrub')).toBeVisible();
  await expect(flavour).toBeHidden();
  const description = page.getByText('Stage description', { exact: true });
  await description.click();
  await expect(flavour).toBeVisible();
  await description.click();
  await expect(flavour).toBeHidden();
  await expect(applied).toBeVisible();
  const [map, effects, roster] = await Promise.all([viewer, applied, enemies].map(el => el.boundingBox()));
  expect(effects!.y).toBeGreaterThan(map!.y + map!.height);
  expect(roster!.y).toBeGreaterThan(effects!.y + effects!.height);
  await expect(enemies).not.toContainText("Little Ba'jie");
  await button(page, /Variant 2.*Little Ba'jie/).click();
  const possible = enemies.getByRole('rowgroup', { name: 'Possible reinforcements' });
  await expect(possible.getByRole('button').first()).toContainText("Little Ba'jie");
  await expect(enemies.getByRole('rowgroup', { name: 'Guaranteed' })).not.toContainText("Little Ba'jie");
  const shortcut = button(page, /Little Ba'jie.*Inspect stats/);
  await shortcut.click();
  const dialog = page.getByRole('dialog', { name: "Little Ba'jie" });
  await expect(dialog).toContainText('Possible · Random draw');
  await expect(dialog).toContainText("20'000");
  await page.keyboard.press('Escape');
  await expect(shortcut).toBeFocused();
  await button(page, 'Show Original').click();
  await expect(enemies).not.toContainText("Little Ba'jie");
  await expect(page.getByRole('combobox', { name: 'Variant' })).toContainText('Original');
});

test('IS addresses name the floor, stage, guide and ending, and a pasted one opens there', async ({ page, isMobile }) => {
  await page.goto(path + '?season=6');
  await expect(page).toHaveURL(/\?season=6&floor=[^&]+$/);
  const floors = page.getByRole('group', { name: 'Floor' });
  if (isMobile) await choose(page, 'Floor', 'Floor 2');
  else await floors.getByRole('button', { name: 'Floor 2', exact: true }).click();
  await expect(page).toHaveURL(path + '?season=6&floor=2');
  await button(page, /Ending guide/).click();
  await expect(page).toHaveURL(path + '?season=6&floor=2&view=guide');
  await page.locator('main details summary').filter({ hasText: 'Scroll of Scars' }).click();
  await expect(page).toHaveURL(path + '?season=6&floor=2&view=guide&ending=ro5_ending_2');

  // A fresh visit follows the address, not the tab's saved view.
  const fresh = await page.context().newPage();
  await fresh.goto(path + '?season=6&floor=2&view=guide&ending=ro5_ending_3');
  const ending = fresh.locator('#is6-ending-ro5_ending_3');
  await expect(ending).toHaveAttribute('open', '');
  await expect(ending).toBeInViewport();
  await fresh.goto(path + '?season=6&floor=99&view=nowhere&stage=missing');
  await expect(fresh).toHaveURL(/\?season=6&floor=[^9&][^&]*$/);
  await expect(fresh.getByRole('heading', { name: 'Stages', exact: true })).toBeVisible();
  await fresh.close();
});
