import { expect, test, type Page } from '@playwright/test';

async function showConnections(page: Page) {
  await expect(page.locator('section[data-operator]')).toBeVisible();
  const toggle = page.getByRole('button', { name: /^Show connections/ });
  if (await toggle.isVisible()) await toggle.click();
  const contacts = page.getByRole('region', { name: 'Connections', exact: true });
  await expect(contacts).toBeVisible();
  return contacts;
}

const reveal = (page: Page) => page.getByRole('button', { name: 'Shared appearances Spoilers', exact: true });
const shared = (page: Page) => page.getByRole('dialog', { name: 'Shared appearances' });

test.beforeEach(async ({ page, isMobile }) => {
  await page.route(/\/story-audio\/|\.(?:mp3|wav|ogg|m4a)(?:$|\?)/, route => route.abort());
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
});

test('Shared appearances protects spoilers and links the dream roles to their own People pages', async ({ page }) => {
  const files: string[] = [];
  page.on('request', req => { if (req.url().includes('avg_npc_2321_1') && req.url().includes('.png')) files.push(req.url()); });
  await page.goto('/story/people?person=char_122_beagle');
  await showConnections(page);
  const trigger = reveal(page);
  await expect(trigger).toBeInViewport();
  await expect(trigger).not.toHaveAttribute('title');
  await expect(trigger.locator('img, a')).toHaveCount(0);
  await expect(page.getByText('Read Lorenz’s explanation')).toHaveCount(0);
  const dialog = shared(page);
  await expect(dialog).toHaveCount(0);
  expect(files).toEqual([]);
  await trigger.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();
  await expect(dialog).toContainText('Bolívar Diagnosed');
  await expect(dialog).toContainText('Lorenz');
  await expect(dialog).toContainText('Neurodegenerative Hound Disorder');
  await expect(dialog).toContainText('Hemorrhagic Bananas');
  await expect(dialog.getByRole('link', { name: 'Read Lorenz’s explanation' })).toHaveAttribute('href', '/story/read?chapter=act21mini&part=6#line-55');
  await expect.poll(() => dialog.locator('img').first().evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.locator('a[href="/story/people?person=act21mini_Yana"]').click();
  await expect(page.getByRole('heading', { name: 'Yana', exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await showConnections(page);
  await trigger.click();
  await expect(dialog.locator('a[href="/story/people?person=char_122_beagle"]')).toHaveCount(1);
  await dialog.locator('a[href="/story/people?person=act21mini_Barrero"]').click();
  await expect(page.getByRole('heading', { name: 'Barrero' })).toBeVisible();
  await page.getByRole('button', { name: 'Previous person' }).click();
  await expect(page.getByRole('heading', { name: 'Yana', exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeVisible();
});

test('Shared appearances works without a bio and restores the profile after the explanatory scene', async ({ page }) => {
  await page.goto('/story/people?person=act21mini_Yana');
  await showConnections(page);
  await expect(page.getByRole('button', { name: 'Bio', exact: true })).toHaveCount(0);
  await reveal(page).click();
  await shared(page).getByRole('link', { name: 'Read Lorenz’s explanation' }).click();
  await expect(page.locator('[data-line="55"]')).toBeVisible();
  await page.getByRole('button', { name: 'Back to People' }).click();
  await expect(page).toHaveURL(/person=act21mini_Yana/);
  await expect(shared(page)).toHaveCount(0);
  await expect(reveal(page)).toBeInViewport();
  await reveal(page).click();
  const scene = shared(page).getByRole('link', { name: /Read the scene with Barrero/ });
  await expect(scene).toHaveAttribute('href', /chapter=act21mini&part=2#line-/);
  await scene.click();
  await expect(page.getByRole('link', { name: 'Barrero', exact: true })).toBeVisible();
});

test('Shared appearances bounds large groups, filters by name or story and keeps focus inside the dialog', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story/people?person=act10d5_Operator%20Saren');
  await showConnections(page);
  await reveal(page).click();
  const dialog = shared(page);
  await expect(dialog.getByText('Read Lorenz’s explanation')).toHaveCount(0);
  const rows = dialog.getByRole('listitem');
  await expect(rows).toHaveCount(12);
  const find = dialog.getByRole('searchbox', { name: 'Find a name or story' });
  await find.fill('NoSuchPerson404');
  await expect(dialog.getByRole('status')).toBeVisible();
  await find.fill('Bitter Root');
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText('Bitter Root');
  await find.fill('The Sprouts of Life');
  await expect(rows.first()).toContainText('The Sprouts of Life');
  await find.fill('');
  await dialog.getByRole('button', { name: /^Show .* more$/ }).click();
  expect(await rows.count()).toBeGreaterThan(40);
  await expect(rows.nth(12).getByRole('link').first()).toBeFocused();
  await rows.last().scrollIntoViewIfNeeded();
  expect(await dialog.evaluate(element => element.querySelector('.account-dialog-body')!.scrollWidth <= element.clientWidth)).toBe(true);
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  await expect(close).toBeInViewport();
  await close.click();
  await expect(reveal(page)).toBeFocused();
});

test('Shared appearances keeps separate artwork groups and hides on unshared profiles', async ({ page }) => {
  await page.goto('/story/people?person=char_124_kroos');
  await showConnections(page);
  await expect(reveal(page)).toHaveCount(0);
  await page.goto('/story/people?person=char_4013_kjera');
  await showConnections(page);
  await reveal(page).click();
  const dialog = shared(page);
  const groups = dialog.getByRole('region');
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0).getByRole('img')).toHaveCount(1);
  await expect(groups.nth(1).getByRole('img')).toHaveCount(1);
  const src = await dialog.locator('img').evaluateAll(items => items.map(image => image.getAttribute('src')));
  expect(new Set(src).size).toBe(2);
  await expect(dialog).not.toContainText('Beagle');
  await expect(dialog.getByText('Read Lorenz’s explanation')).toHaveCount(0);
});

test('Shared appearances still links a speaker without a portrait if an episode index is unavailable', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/story-reader/act21mini.json*', route => {
    requests.push(route.request().url());
    return route.fulfill({ status: 503 });
  });
  await page.goto('/story/people?person=act21mini_Gillian');
  await showConnections(page);
  await expect(page.locator('section[data-operator] img')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bio', exact: true })).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await reveal(page).click();
  const dialog = shared(page);
  await expect.poll(() => requests.length).toBe(1);
  await expect(dialog.getByRole('link', { name: /Read the scene with Gillian/ })).toHaveAttribute('href', '/story/read?chapter=act21mini&part=0#line-22');
  await expect(dialog.getByRole('link', { name: /Read the scene with Yana/ })).toHaveText('Bolívar Diagnosed');
  await expect(dialog.locator('a[href="/story/people?person=act21mini_Yana"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reveal(page)).toBeFocused();
  expect(requests).toHaveLength(1);
});
