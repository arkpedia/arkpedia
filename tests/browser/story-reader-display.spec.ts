import { showFullScript } from './storyScriptFixture';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { READER_SETTINGS_KEY, defaultReaderOptions } from '../../lib/story/readerSettings';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(async ({ page }) => {
  await storyTimingFixture(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { configurable:true, value:undefined }));
});

const story = '/story/read?chapter=act11d0&part=17#line-137';
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });

async function changeDisplay(page:Page, bar:'Colour'|'Grey'|'None', blur:boolean) {
  await button(page, 'Reading settings').click();
  const options = page.getByRole('dialog', { name:'Reading settings' });
  await options.getByText('Text and layout', { exact:true }).click();
  await options.getByRole('combobox', { name:'Focus bar' }).click();
  await page.getByRole('option', { name:bar, exact:true }).click();
  await options.getByRole('checkbox', { name:'Blur the sides of wide backgrounds' }).setChecked(blur);
  await page.keyboard.press('Escape');
  await expect(options).toBeHidden();
}

test('Focus keeps compact controls available to keyboard and touch until artwork-only mode', async ({ page }) => {
  await page.goto(story);
  const controls = page.locator('[data-line-controls]');
  const rail = page.getByRole('slider', { name:'Jump to line' });
  await button(page, 'Focus reading').click();
  await expect(controls).toBeHidden();
  await button(page, 'Show navigation').click();
  await changeDisplay(page, 'Colour', true);
  await page.reload();
  await expect(page.locator('[data-blur-sides]')).toBeVisible();
  await page.keyboard.press('h');
  await expect(page.locator('[data-focus-bar=colour]')).toBeVisible();
  await expect(rail).toBeVisible();
  const accent = () => rail.evaluate(node => getComputedStyle(node).accentColor);
  const colour = await accent();
  await rail.focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-focus-bar=colour]')).toBeVisible();
  await rail.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="138"]')).toBeVisible();
  await expect(rail).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Reading settings')).toBeVisible();
  await changeDisplay(page, 'Grey', false);
  await page.keyboard.press('i');
  await expect(page.locator('[data-focus-bar=grey]')).toBeVisible();
  expect(await accent()).not.toBe(colour);
  await page.keyboard.press('i');
  await expect(controls).toBeHidden();
  await expect(page.locator('[data-artwork]')).toBeVisible();
  await button(page, 'Show navigation').click();
  await changeDisplay(page, 'None', false);
  await page.keyboard.press('h');
  await expect(controls).toBeHidden();
  await expect(page).toHaveURL(/#line-138$/);
});

test('wide side blur responds to rotation and the compact bar leaves room for the script', async ({ page }) => {
  // A computed filter can be present even when a browser paints no blur.
  // Use a striped background and transparent stand-ins for foreground art.
  await page.route('**/*', route => {
    const request = route.request();
    if (request.resourceType() !== 'image') return route.fallback();
    const stripes = request.url().includes('bg_ltstreet2')
      ? '<defs><pattern id="p" patternUnits="userSpaceOnUse" width="10" height="720">' +
        '<rect fill="white" width="5" height="720"/><rect x="5" width="5" height="720"/></pattern></defs>' +
        '<rect fill="url(#p)" width="1280" height="720"/>'
      : '';
    return route.fulfill({ contentType:'image/svg+xml',
      body:'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">' + stripes + '</svg>' });
  });
  await page.addInitScript(({ key, options }) => localStorage.setItem(key, JSON.stringify({
    fontSize:18, mode:'scene', mangaMode:'page', options:{ ...options, focusBar:'colour', blurSides:true },
  })), { key:READER_SETTINGS_KEY, options:defaultReaderOptions });
  await page.setViewportSize({ width:1920, height:720 });
  await page.goto(story);
  await expect(page.locator('[data-line="137"]')).toBeVisible();
  await page.keyboard.press('h');
  const sides = page.locator('[data-story-sides]');
  await expect(sides).toBeVisible();
  await expect(sides).toHaveCSS('pointer-events', 'none');
  await expect(sides).toHaveCSS('filter', /url\(/);
  // Focus hides the header, then the background's ResizeObserver updates
  // its mask to the new stage dimensions on the next layout.
  await expect.poll(() => sides.evaluate(node => {
    const edge = Number(node.getAttribute('data-story-sides'));
    const { width, height } = node.getBoundingClientRect();
    return width * (1 - 2 * edge) / height;
  })).toBeCloseTo(16 / 9);
  await expect(sides.locator('[data-story-backdrop]').first()).toBeAttached();
  await expect(sides.locator('[data-story-actor], [data-reader-dialogue]')).toHaveCount(0);
  await sides.locator('img').last().evaluate(node => (node as HTMLImageElement).decode());
  await expect(async () => {
    const image = await page.screenshot({ scale:'css', animations:'disabled' });
    async function contrast(left:number) {
      const patch = await sharp(image).extract({ left, top:110, width:96, height:54 }).greyscale().png().toBuffer();
      return (await sharp(patch).stats()).channels[0].stdev;
    }
    const [left, center, right] = await Promise.all([contrast(30), contrast(900), contrast(1790)]);
    expect(center).toBeGreaterThan(60);
    expect(Math.max(left, right)).toBeLessThan(center / 3);
  }).toPass({ timeout:5000 });
  await page.setViewportSize({ width:320, height:568 });
  await expect(sides).toBeHidden();
  await button(page, 'Show navigation').click();
  await button(page, 'Script').click();
  await page.keyboard.press('h');
  const rail = page.locator('[data-line-controls]');
  for (const [width, height] of [[320,568], [844,390], [1440,900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#line-137')).toBeInViewport();
    await expect(rail).toBeInViewport({ ratio:.99 });
    await expect.poll(() => rail.evaluate(node => {
      const box = node.getBoundingClientRect();
      const script = document.querySelector('[data-reader-transcript]')!.getBoundingClientRect();
      return box.bottom <= script.top + 1 && node.scrollWidth <= node.clientWidth + 1;
    })).toBe(true);
  }
});

test('selecting script text by touch or mouse moves keyboard focus to the jump target', async ({ page, isMobile }) => {
  await page.goto(story);
  await button(page, 'Script').click();
  await showFullScript(page);
  const current = page.locator('#line-137 button');
  await expect(current).toBeInViewport();
  if (isMobile) await current.tap();
  else await current.click();
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#line-138 button')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(current).toBeFocused();
});

test('arrows and the first Escape after a tap belong to the open reading picker', async ({ page, isMobile }) => {
  await page.goto(story);
  await button(page, 'Reading settings').click();
  const settings = page.getByRole('dialog', { name:'Reading settings' });
  const picker = settings.getByRole('combobox', { name:'Reading theme' });
  if (isMobile) await picker.tap();
  else await picker.click();
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  const selected = await picker.getAttribute('aria-activedescendant');
  await page.keyboard.press('ArrowDown');
  await expect(picker).not.toHaveAttribute('aria-activedescendant', selected!);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toBeFocused();
  await settings.getByText('Keyboard shortcuts', { exact:true }).click();
  await expect(settings.locator('dl')).toContainText('Space');
  await expect(settings.locator('dl')).toContainText('Close a panel or leave Focus reading');
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(button(page, 'Reading settings')).toBeFocused();
  await expect(page).toHaveURL(/#line-137$/);
});

test('question mark and touch both open reading help without taking over the log or moving the line', async ({ page, isMobile }) => {
  await page.setViewportSize({ width:320, height:568 });
  await page.goto(story);
  const settings = page.getByRole('dialog', { name:'Reading settings' });
  const shortcut = settings.getByText('Keyboard shortcuts', { exact:true });
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.focus();
  await page.keyboard.press('Shift+?');
  await expect(shortcut).toBeFocused();
  await expect(shortcut).toBeInViewport({ ratio:.96 });
  await expect(settings.getByText(/In Script, scroll freely/)).toBeVisible();
  await expect(settings.locator('dl')).toContainText('Dialogue log');
  await page.keyboard.press('Escape');
  await expect(seek).toBeFocused();
  await page.keyboard.press('l');
  const log = page.getByRole('dialog', { name:'Dialogue log' });
  await log.getByRole('searchbox').press('?');
  await expect(log.getByRole('searchbox')).toHaveValue('?');
  await expect(settings).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await button(page, 'Reading settings').click();
  const help = button(page, 'Help');
  await expect(help).toBeInViewport();
  if (isMobile) await help.tap(); else await help.click();
  await expect(shortcut).toBeFocused();
  await expect(settings.getByText(/In Scene, tap the picture/)).toBeInViewport({ ratio:.96 });
  await page.keyboard.press('Escape');
  await expect(button(page, 'Reading settings')).toBeFocused();
  await expect(page).toHaveURL(/#line-137$/);
});
