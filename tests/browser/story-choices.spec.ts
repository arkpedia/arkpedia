import { expect, test, type Page } from '@playwright/test';
import { showFullScript } from './storyScriptFixture';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(({ page }) => storyTimingFixture(page));

const base = '/story/read?chapter=main_0&part=0';
const line = (p: Page, n: number) => p.locator('[data-line="' + n + '"]');
const option = (p: Page, n: number, i: number) => p.locator('[data-reader-choice="' + n + '"] [data-answer="' + i + '"]');
const control = (p: Page, name: string) => p.getByRole('button', { name, exact: true });

for (const mode of ['Scene', 'Script']) test(mode + ' selects a sole reply with a deliberate right arrow and remembers it', async ({ page }) => {
  await page.goto('/story/read?chapter=act3d0&part=1#line-204');
  if (mode === 'Script') await control(page, mode).click();
  const reply = option(page, 204, 0);
  await expect(reply).toHaveAccessibleName('I have a call?');
  await expect(reply).toHaveAttribute('aria-keyshortcuts', '1 ArrowRight');
  await expect(reply).toBeFocused();
  await page.keyboard.press('Shift+ArrowRight');
  await reply.dispatchEvent('keydown', { key: 'ArrowRight', repeat: true });
  await expect(reply).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ArrowLeft');
  await expect(option(page, 202, 0)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(option(page, 202, 0)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('2');
  await expect(reply).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 206)).toContainText('Hey, Doctor, can you hear me?');
  await expect(page).toHaveURL(/#line-206$/);
  const dialogue = page.locator(mode === 'Scene' ? '[data-reader-dialogue]' : '#jump-to-206');
  await expect(dialogue).toBeVisible();
  await expect(dialogue).not.toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(reply).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(option(page, 202, 1)).toHaveAttribute('aria-pressed', 'true');
});

test('a forward slider key can answer one reply but cannot choose among several', async ({ page }) => {
  await page.goto(base + '#line-54');
  const slider = page.getByRole('slider', { name: 'Jump to line' });
  await expect(option(page, 54, 0)).toBeFocused();
  await slider.press('ArrowUp');
  await expect(line(page, 56)).toBeVisible();
  await slider.fill('69');
  await expect(option(page, 68, 0)).toBeFocused();
  await slider.press('ArrowRight');
  await expect(line(page, 68)).toBeVisible();
});

test('wheel skips no replies, Enter selects and numbered choices keep the selected branch', async ({ page }) => {
  await page.goto(base + '#line-54');
  const first = option(page, 54, 0);
  await expect(first).toHaveAccessibleName('Who... are you?');
  await expect(control(page, 'Next line')).toBeDisabled();
  await page.getByRole('article', { name: 'Scene' }).dispatchEvent('wheel', { deltaY: 220 });
  await expect(line(page, 54)).toBeVisible();
  await first.press('Enter');
  await expect(line(page, 56)).toHaveText("Ah, Doctor... It's me...");
  await page.getByRole('slider', { name: 'Jump to line' }).fill('69');
  await expect(option(page, 68, 0)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(line(page, 68)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(option(page, 68, 1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(line(page, 74)).toContainText('do you really not remember');
  await expect(page).toHaveURL(/#line-74$/);
  await page.keyboard.press('ArrowLeft');
  await expect(option(page, 68, 1)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(line(page, 79)).toHaveText('Ah, um, hello.');
  for (const n of [80, 81, 82, 84]) {
    await page.keyboard.press('ArrowRight');
    await expect(line(page, n)).toBeVisible();
  }
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!)[0], READER_BOOKMARKS_KEY)).toEqual(['main_0', 0, 84]);
  await page.goto(base);
  await expect(line(page, 84)).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(line(page, 82)).toBeVisible();
});

test('Script keeps original addresses, supports changing a reply and omits alternate responses', async ({ page, isMobile }) => {
  await page.goto(base + '#line-68');
  await control(page, 'Script').click();
  await showFullScript(page);
  const choice = option(page, 68, 0);
  await expect(choice).toBeInViewport();
  await expect(page.locator('#line-70, #line-74, #line-79')).toHaveCount(0);
  await expect(page.locator('#line-84')).toBeAttached();
  if (isMobile) await choice.tap(); else await choice.click();
  await expect(line(page, 70)).toBeInViewport();
  await expect(page.locator('#line-69, #line-73, #line-74, #line-79, #line-83')).toHaveCount(0);
  await expect(page.getByText('...Can I trust you?', { exact: true })).toHaveCount(1);
  await page.locator('#line-68 button').click();
  await option(page, 68, 1).click();
  await expect(line(page, 74)).toBeInViewport();
  await expect(page.locator('#line-70, #line-79')).toHaveCount(0);
  await page.goto(base + '#line-80');
  await expect(line(page, 80)).toBeInViewport();
  await expect(page.locator('#line-70, #line-74')).toHaveCount(0);
  await expect(page.locator('#line-68')).toContainText('Pleased to meet you');
  await control(page, 'Scene').click();
  await page.keyboard.press('ArrowLeft');
  await expect(line(page, 79)).toBeVisible();
});

test('terminal choices never finish the section until a reply is selected', async ({ page }) => {
  for (const [part, n] of [[16, 133], [14, 52]]) {
    const url = '/story/read?chapter=act12d0&part=' + part + '#line-' + n;
    await page.goto(url);
    await expect(option(page, n, 1)).toBeVisible();
    await expect(page.locator('[data-line-controls] button').last()).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(url);
    await expect(line(page, n)).toBeVisible();
    await page.keyboard.press('2');
    if (part === 16) await expect(line(page, 138)).toBeVisible();
    else {
      await expect(option(page, n, 1)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-line-controls] button').last()).toBeEnabled();
      await page.keyboard.press('ArrowRight');
      await expect(page).toHaveURL(/part=15#line-0$/);
    }
  }
});

test('long replies fit a narrow reader and remain reachable with controls hidden', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story/read?chapter=act8mini&part=0#line-255');
  const reply = option(page, 255, 2);
  await expect(reply).toBeVisible();
  await control(page, 'Focus reading').click();
  await reply.scrollIntoViewIfNeeded();
  await expect(reply).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press('Escape');
  await control(page, 'Script').click();
  await control(page, 'Focus reading').click();
  await reply.scrollIntoViewIfNeeded();
  await expect(reply).toBeInViewport();
  await reply.click();
  await expect(line(page, 257)).toBeInViewport();
});

test('the selected response drives the audio timeline without changing its source line', async ({ page }) => {
  await page.goto('/story/read?chapter=act12d0&part=13#line-120');
  await option(page, 120, 1).click();
  await expect(line(page, 128)).toBeVisible();
  const audio = control(page, 'Story audio');
  await audio.click();
  await expect(page.locator('[data-audio-line="128"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(audio).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowLeft');
  await option(page, 120, 0).click();
  await expect(line(page, 122)).toBeVisible();
  await audio.click();
  await expect(page.locator('[data-audio-line="122"]')).toBeVisible();
  await expect(page.locator('[data-audio-line="128"]')).toHaveCount(0);
});
