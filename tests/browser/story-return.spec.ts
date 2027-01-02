import { expect, test, type Page } from '@playwright/test';
import { showFullScript } from './storyScriptFixture';

const chapter = '/story?view=list&chapter=main_5';
const reader = '/story/read?chapter=main_5&part=0';
const action = (page:Page, name:string) => page.getByRole('button', { name, exact: true });
const text = (page:Page) => page.getByRole('article', {name:'Story text'});
const atTop = async (page: Page, index: number) => {
  const row = page.locator('#line-' + index);
  await expect(row).toHaveAttribute('data-current', 'true');
  await expect.poll(() => row.evaluate(el => Math.abs(el.getBoundingClientRect().top -
    el.closest('article')!.getBoundingClientRect().top))).toBeLessThan(3);
};

test.beforeEach(async ({page, isMobile}) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
});

test('scene speaker, another People profile, and chapter return unwind the visit without line history', async ({page}) => {
  await page.goto(chapter);
  await page.getByRole('link', { name: /Start reading/ }).click();
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  const depth = await page.evaluate(() => history.length);
  for (let i = 0; i < 7; i++) await action(page, 'Next line').click();
  expect(await page.evaluate(() => history.length)).toBe(depth);
  await action(page, 'Mark as read').click();
  await page.locator('a[href*="person=char_010_chen"]').click();
  const back = action(page, 'Back to reader');
  await expect(back).toBeInViewport();
  await expect(back).toHaveText('Back to reader');
  const search = page.getByRole('combobox', {name:'Find a character'});
  await search.fill('Texas');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name:'Texas', exact:true })).toBeVisible();
  await back.click();
  await expect(page.locator('[data-line="7"]')).toBeVisible();
  await expect(action(page,'Mark unread')).toBeVisible();
  await action(page,'Back to chapter').click();
  await expect(page).toHaveURL(chapter);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('Script follows the current line at the top and preserves independent browsing through People and browser Back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(reader + '#line-7');
  await expect(page.locator('[data-line="7"]')).toBeVisible();
  await action(page,'Script').click();
  await showFullScript(page);
  await atTop(page,7);
  const scene = page.getByRole('article', {name:'Scene'});
  await expect(scene.locator('[data-reader-dialogue],a')).toHaveCount(0);
  await action(page,'Turn the page').click();
  await atTop(page,8);
  const swire = page.locator('#line-28 a');
  await swire.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
  const scroll = () => text(page).evaluate(el => el.scrollTop);
  const before = await scroll();
  await swire.click();
  await action(page,'Back to reader').click();
  await expect(page).toHaveURL(reader + '#line-8');
  await expect(text(page).locator('#line-8')).toHaveAttribute('data-current','true');
  await expect.poll(scroll).toBe(before);
  await swire.click();
  await expect(action(page,'Back to reader')).toBeInViewport();
  await page.goBack();
  await expect.poll(scroll).toBe(before);
  await action(page,'Return to current line').click();
  await atTop(page,8);
  await page.getByRole('slider',{ name:'Jump to line' }).fill('15');
  await page.keyboard.press('ArrowRight');
  await atTop(page,15);
  await action(page, 'Increase text size').click();
  await atTop(page,15);
  await expect(page.locator('#line-15 a')).toHaveAttribute('href', /person=char_010_chen/);
  await page.getByRole('slider',{ name:'Jump to line' }).fill('39');
  await atTop(page,38);
  await expect(page.locator('#line-38 a')).toHaveAttribute('href', /person=char_308_swire/);
  expect(await page.evaluate(() => document.querySelector('[data-mode=script]')!.scrollTop)).toBe(0);
  expect(errors).toEqual([]);
});

test('chapter cast returns to its own scrolled episode list', async ({page}) => {
  await page.goto(chapter);
  const dialog = page.getByRole('dialog');
  const actor = dialog.locator('.story-episode-cast a').last();
  await actor.scrollIntoViewIfNeeded();
  const body = dialog.locator('.account-dialog-body');
  const top = await body.evaluate(el => el.scrollTop);
  expect(top).toBeGreaterThan(0);
  await actor.click();
  await action(page,'Back to chapter').click();
  await expect(dialog).toBeVisible();
  await expect.poll(() => body.evaluate(el => el.scrollTop)).toBe(top);
  await expect(actor).toBeInViewport();
});

test('direct People has no phantom return and a Journey link returns to the same open tab', async ({page}) => {
  await page.goto('/story/people?person=npc_Mateo');
  await expect(page.locator('[data-network]')).toBeVisible();
  await expect(page.locator('[data-story-back]')).toHaveCount(0);
  const expand = action(page,'Show connections, journey and bio');
  if (await expand.isVisible()) await expand.click();
  await action(page,'Journey').click();
  const link = page.getByRole('region',{name:'Journey'}).getByRole('link',{name:/Bolívar Diagnosed/});
  await link.click();
  await expect(page.locator('[data-line="174"]')).toBeVisible();
  await action(page,'Back to People').click();
  await expect(action(page,'Journey')).toHaveAttribute('aria-pressed','true');
  await expect(link).toBeInViewport();
  await expect(page.locator('[data-story-back]')).toHaveCount(0);
});

test('returning from an exchange reopens the same evidence and People panel', async ({ page }) => {
  await page.goto('/story/people?person=char_311_mudrok');
  await expect(page.locator('[data-network]')).toBeVisible();
  const expand = action(page,'Show connections, journey and bio');
  if (await expand.isVisible()) await expand.click();
  const contacts = page.getByRole('region', { name:'Connections', exact:true });
  await contacts.getByRole('button', { name:/162 exchanges with Folinic/ }).click();
  const dialog = page.getByRole('dialog', { name:'Mudrock × Folinic' });
  const exchange = dialog.getByRole('link', { name:/TW-8/ });
  await exchange.click();
  await expect(page.locator('[data-line="25"]')).toBeVisible();
  await action(page,'Back to People').click();
  await expect(exchange).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(contacts).toBeVisible();
});

test('rotating while visiting People restores the reading line or the browsed passage', async ({ page }) => {
  const portrait = { width:390, height:844 };
  const landscape = { width:844, height:390 };
  await page.setViewportSize(portrait);
  await page.goto(reader + '#line-7');
  await expect(page.locator('[data-line="7"]')).toBeVisible();
  await action(page, 'Script').click();
  await showFullScript(page);
  await atTop(page, 7);
  await page.locator('#line-7 a').click();
  await expect(action(page, 'Back to reader')).toBeVisible();
  await page.setViewportSize(landscape);
  await action(page, 'Back to reader').click();
  await atTop(page, 7);
  await page.setViewportSize(portrait);
  await atTop(page, 7);
  const row = page.locator('#line-27');
  const fraction = () => row.evaluate(el => {
    const pane = el.closest('article')!;
    const rect = el.getBoundingClientRect();
    return (pane.getBoundingClientRect().top + pane.clientTop - rect.top) / rect.height;
  });
  await row.evaluate(el => {
    const pane = el.closest('article')!;
    const rect = el.getBoundingClientRect();
    pane.scrollTop += rect.top - pane.getBoundingClientRect().top - pane.clientTop + rect.height / 3;
  });
  const before = await fraction();
  await page.locator('#line-28 a').click();
  await expect(action(page, 'Back to reader')).toBeVisible();
  await page.setViewportSize(landscape);
  await page.goBack();
  await expect(page.locator('#line-7')).toHaveAttribute('data-current', 'true');
  await expect.poll(async () => Math.abs(await fraction() - before)).toBeLessThan(.04);
  await action(page, 'Return to current line').click();
  await atTop(page, 7);
});
