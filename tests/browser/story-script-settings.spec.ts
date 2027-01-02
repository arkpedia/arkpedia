import { showFullScript } from './storyScriptFixture';
import { expect, test, type Page } from '@playwright/test';
import { parseNativeStory, type StoryLine } from '../../lib/story/nativeStory';
import { defaultReaderOptions, READER_SETTINGS_KEY } from '../../lib/story/readerSettings';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { companionTextUrl } from '../../lib/story/companionText';
import { STORY_TERMS_KEY } from '../../lib/story/storyTerms';
import { storyTimingFixture } from './storyTimingFixture';

const base = '/story/read?chapter=main_0&part=0';
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const script = (page:Page) => page.locator('[data-reader-transcript]');
const dialog = (page:Page) => page.getByRole('dialog', { name:'Reading settings' });
const seen = (page:Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]').sort(), STORY_TERMS_KEY);

test.beforeEach(async ({ page, isMobile }) => {
  await storyTimingFixture(page);
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.route('https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/**', route => route.abort());
});

async function fixture(page:Page, lines:StoryLine[]) {
  await page.route('**/story-reader/main_0/0.json', route => route.fulfill({
    json:lines, headers:{ 'Access-Control-Allow-Origin':'*' },
  }));
}

async function options(page:Page) {
  await button(page, 'Reading settings').click();
  await dialog(page).getByText('Script view', { exact:true }).click();
  return dialog(page);
}

async function select(page:Page, name:string, choice:string) {
  await dialog(page).getByRole('combobox', { name, exact:true }).click();
  await page.getByRole('option', { name:choice, exact:true }).click();
}

async function aligned(page:Page, placement:number) {
  await expect.poll(() => script(page).locator('[data-current]').evaluate((row, ratio) => {
    const pane = row.closest('article')!;
    const box = row.getBoundingClientRect();
    const within = box.top - pane.getBoundingClientRect().top - pane.clientTop;
    return Math.abs(within - ratio * Math.max(0, pane.clientHeight - box.height));
  }, placement)).toBeLessThan(3);
}

test('Script alignment follows deliberate turns and preserves a free scroll through reflow', async ({ page }) => {
  await page.goto(base + '#line-45');
  await button(page, 'Script').click();
  await aligned(page, 0);
  await expect(page.locator('#line-45 a img')).toBeVisible();
  const settings = await options(page);
  await settings.getByRole('checkbox', { name:'Show full script in story order' }).check();
  await select(page, 'Current line', 'Middle');
  await settings.getByRole('checkbox', { name:'Highlight current line' }).uncheck();
  await settings.getByRole('checkbox', { name:'Show speaker portraits in Script' }).uncheck();
  await page.keyboard.press('Escape');
  await aligned(page, .5);
  await expect(page.locator('#line-45 a')).toHaveAttribute('href', /char_002_amiya/);
  await expect(script(page).locator('a img')).toHaveCount(0);
  await expect(page.locator('#line-45 button')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#line-45')).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-46$/);
  await aligned(page, .5);
  await page.setViewportSize({ width:320, height:568 });
  await aligned(page, .5);
  await button(page, 'Start auto-play').click();
  await expect(button(page, 'Pause auto-play')).toBeVisible();
  await page.locator('#line-111').evaluate(node => node.scrollIntoView({ block:'start', behavior:'instant' }));
  await expect(button(page, 'Start auto-play')).toBeVisible();
  await expect(page.locator('#line-111')).toBeInViewport();
  await expect(page.locator('#line-46')).not.toBeInViewport();
  await button(page, 'Increase text size').click();
  await expect(page.locator('#line-111')).toBeInViewport();
  await expect(page).toHaveURL(/#line-46$/);
  await options(page);
  await select(page, 'Current line', 'Bottom');
  await page.keyboard.press('Escape');
  await expect(page.locator('#line-111')).toBeInViewport();
  await button(page, 'Return to current line').click();
  await aligned(page, 1);
  await page.reload();
  await aligned(page, 1);
  await expect(script(page)).toHaveAttribute('data-highlight', 'false');
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/#line-45$/);
  await button(page, 'Scene').click();
  await expect(page.locator('[data-reader-dialogue] img')).toBeVisible();
});

test('narrow Script speaker links keep a separate touch target with or without portraits', async ({ page }) => {
  await page.setViewportSize({ width:320, height:568 });
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    fontSize:16, mode:'script', mangaMode:'page',
  })), READER_SETTINGS_KEY);
  await page.goto(base + '#line-63');
  const speaker = page.locator('#line-63 a[title="View Amiya in People"]');
  await expect(speaker).toHaveAttribute('href', /char_002_amiya/);
  for (const portraits of [true, false]) {
    if (!portraits) {
      const settings = await options(page);
      await settings.getByRole('checkbox', { name:'Show speaker portraits in Script' }).uncheck();
      await page.keyboard.press('Escape');
    }
    await expect(speaker.locator('img')).toHaveCount(portraits ? 1 : 0);
    for (let step = 0; step < 6; step++) {
      if (step) await button(page, portraits ? 'Increase text size' : 'Decrease text size').click();
      await aligned(page, 0);
      await expect(speaker).toBeInViewport({ ratio:1 });
      const targets = await speaker.evaluate(link => {
        const pane = link.closest('article')!;
        const box = link.getBoundingClientRect();
        return {
          fits:pane.scrollWidth <= pane.clientWidth,
          links:Array.from(pane.querySelectorAll('a[title]')).every(node => {
            const rect = node.getBoundingClientRect();
            return rect.width >= 24 && rect.height >= 24 && node.scrollWidth <= node.clientWidth + 1;
          }),
          // Both edges must hit People, even above a full-row jump button.
          edges:[box.top + 1, box.bottom - 1].every(y => link.contains(document.elementFromPoint(box.x + box.width / 2, y))),
        };
      });
      expect(targets).toEqual({ fits:true, links:true, edges:true });
    }
  }
  await expect(page).toHaveURL(/#line-63$/);
});

test('inline illustrations mount only near the viewport, and picture modes retain controls and the line', async ({ page }) => {
  const art = ['images/bg_0_am.png', 'images/avg_0_2.png', 'backgrounds/bg_indoor_1.png'];
  await fixture(page, Array.from({ length:720 }, (_, i) => ({ kind:'narration', text:'Script line ' + i,
    cues:i === 301 ? [{ kind:'panel', id:'battle', group:'trigger', trigger:'battle' }] : undefined,
    frame:i % 10 === 0 ? { bg:art[i / 10 % 3] } : undefined })));
  await page.goto(base + '#line-300');
  await button(page, 'Script').click();
  const inline = page.locator('[data-script-picture]');
  const backdrop = page.locator('[data-reader-picture]');
  await expect(inline).toHaveCount(0);
  await expect(backdrop).toBeVisible();
  await page.setViewportSize({ width:320, height:568 });
  await options(page);
  await dialog(page).getByRole('checkbox', { name:'Show full script in story order' }).check();
  await select(page, 'Pictures', 'Backdrop and pictures');
  const pictures = dialog(page).getByRole('combobox', { name:'Pictures' });
  expect(await pictures.evaluate(el => Array.from(el.querySelectorAll('span')).every(label =>
    label.scrollWidth <= label.clientWidth))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(inline).toHaveCount(72);
  await expect(backdrop).toBeVisible();
  await expect(script(page).locator('[data-kind]')).toHaveCount(720);
  await expect(inline.locator('img').first()).toBeAttached();
  expect(await inline.locator('img').count()).toBeLessThan(5);
  await options(page);
  await select(page, 'Pictures', 'Pictures in the text');
  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveCount(0);
  await expect(inline.nth(30)).toBeInViewport({ ratio:.98 });
  await expect(page.locator('#line-300')).toBeInViewport({ ratio:.98 });
  await expect(page.getByRole('slider', { name:'Jump to line' })).toBeInViewport();
  await inline.nth(60).evaluate(node => node.scrollIntoView({ block:'center', behavior:'instant' }));
  await expect(inline.nth(60).locator('img')).toBeInViewport();
  await expect(inline.nth(60).locator('img')).toHaveAttribute('src', /bg_0_am\.png/);
  await expect(inline.nth(30).locator('img')).toHaveCount(0);
  await expect(page).toHaveURL(/#line-300$/);
  await expect(page.locator('#line-300')).toHaveAttribute('data-current', 'true');
  await button(page, 'Return to current line').click();
  await expect(inline.nth(30)).toBeInViewport({ ratio:.98 });
  await expect(page.locator('#line-300')).toBeInViewport({ ratio:.98 });
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-301$/);
  await page.setViewportSize({ width:568, height:320 });
  await expect(page.locator('#line-301')).toBeInViewport();
  await expect(button(page, 'Battle begins in game')).toBeInViewport();
  await button(page, 'Battle begins in game').click();
  await expect(page.getByRole('dialog', { name:'Battle begins in game' })).toBeVisible();
  await page.keyboard.press('Escape');
  await options(page);
  await select(page, 'Pictures', 'Backdrop only');
  await page.keyboard.press('Escape');
  await expect(backdrop).toBeVisible();
  await expect(inline).toHaveCount(0);
  await expect(page).toHaveURL(/#line-301$/);
});

test('the inline beach panorama uses both tiles and a failed tile leaves the line in place', async ({ page }) => {
  await page.addInitScript(({ key, defaults }) => localStorage.setItem(key, JSON.stringify({
    fontSize:18, mode:'script', mangaMode:'page', options:{ ...defaults, scriptPictures:'inlinePictures' },
  })), { key:READER_SETTINGS_KEY, defaults:defaultReaderOptions });
  await page.goto('/story/read?chapter=main_14&part=33#line-64');
  const row = page.locator('#line-64');
  const picture = page.locator('[data-script-picture]:has(+ #line-64)');
  await expect(picture).toBeInViewport({ ratio:.98 });
  await expect(row).toHaveAttribute('data-current','true');
  const tiles = picture.locator('[data-story-panorama] img');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.last()).toHaveAttribute('src', /bg_beach_2\.png/);
  const gap = await tiles.evaluateAll(images => {
    const [left,right] = images.map(i => i.getBoundingClientRect());
    const box = images[0].closest('[data-script-picture]')!.getBoundingClientRect();
    return Math.max(0, left.left - box.left, box.right - right.right, Math.abs(left.right - right.left));
  });
  expect(gap).toBeLessThan(1);
  const top = await row.evaluate(node => node.getBoundingClientRect().top);
  await tiles.last().dispatchEvent('error');
  await expect(picture).toContainText('Picture unavailable');
  expect(await row.evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(top);
  await expect(page).toHaveURL(/#line-64$/);
});

test('Script term lookups do not select a line or index the rest of the transcript', async ({ page, isMobile }) => {
  const lines:StoryLine[] = Array.from({ length:700 }, (_, i) => ({ kind:'narration', text:i === 0 ? 'Terra.' :
    i === 1 ? 'Visit Lungmen now.' : i === 2 ? 'Wait for Rhodes Island.' : 'Walk through Sargon.' }));
  await fixture(page, lines);
  await page.goto(base + '#line-0');
  await button(page, 'Script').click();
  await showFullScript(page);
  const word = page.locator('#line-1 [data-story-term=lungmen]');
  await expect(word).toBeVisible();
  await expect.poll(() => seen(page)).toEqual(['terra']);
  expect(await script(page).locator('[data-story-term]').count()).toBeLessThan(30);
  await expect(page.locator('#line-699 [data-story-term]')).toHaveCount(0);
  await expect(script(page).locator('button [data-story-term]')).toHaveCount(0);
  await expect(page.locator('#line-1 button')).toHaveAccessibleName('Visit Lungmen now.');
  await word.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el.firstChild!);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.locator('#line-699').evaluate(el => el.scrollIntoView({ block:'center', behavior:'instant' }));
  await expect(page.locator('#line-699')).toBeInViewport();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Lungmen');
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await expect(page.locator('#line-699 [data-story-term]')).toHaveCount(1);
  await expect.poll(() => seen(page)).toEqual(['terra']);
  await button(page, 'Return to current line').click();
  await expect(word).toBeInViewport();
  if (isMobile) await word.tap();
  else await word.click();
  await expect(page.getByRole('tooltip')).toContainText('Lungmen');
  await expect(page).toHaveURL(/#line-0$/);
  await expect.poll(() => seen(page)).toEqual(['lungmen','terra']);
  await page.keyboard.press('Escape');
  await word.focus();
  await word.press('Space');
  await expect(page.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#line-1 label').click({ position:{ x:4, y:8 } });
  await expect(page).toHaveURL(/#line-1$/);
  await expect(page.locator('#line-1 button')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#line-2 button')).toBeFocused();
  await expect.poll(() => seen(page)).toEqual(['lungmen','rhodes','terra']);
});

async function parallel(page:Page) {
  await page.addInitScript(({ language, key, defaults }) => {
    localStorage.setItem(language, 'jp');
    localStorage.setItem(key, JSON.stringify({ fontSize:18, mode:'script', mangaMode:'page',
      options:{ ...defaults, parallelEnglish:true } }));
  }, { language:STORY_LANGUAGE_KEY, key:READER_SETTINGS_KEY, defaults:defaultReaderOptions });
}

test('English comparison uses canonical answer indices and never duplicates a fallback', async ({ page }) => {
  const sample = (a:string, b:string, c:string) => [
    '[name="Guide"]' + a, '[Decision(options="' + b + ';' + c + '",values="1;2")]',
    '[Predicate(references="1")]', '[name="Guide"]' + b,
    '[Predicate(references="2")]', '[name="Guide"]' + c, '[Predicate]', '…',
  ].join('\n');
  await fixture(page, parseNativeStory(sample('Follow me.', 'East', 'West')));
  await parallel(page);
  let requests = 0;
  await page.route('https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/*/jp/gamedata/story/**', route => {
    requests++;
    return requests === 1 ? route.fulfill({ contentType:'text/plain', headers:{ 'Access-Control-Allow-Origin':'*' },
      body:sample('一緒に行こう。','東へ','西へ') }) : route.abort();
  });
  await page.goto(base + '#line-0');
  await expect(script(page)).toHaveAttribute('lang', 'ja');
  await expect(page.locator('#line-0 [lang=en]')).toHaveText('Follow me.');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#line-1 [data-answer="1"] [lang=en]')).toHaveText('West');
  await page.locator('#line-1 [data-answer="1"]').click();
  await expect(page.locator('#line-5 [lang=en]')).toHaveText('West');
  await expect(page.locator('#line-5')).toContainText('西へ');
  await expect(page.locator('#line-3')).toHaveCount(0);
  await expect(page).toHaveURL(/#line-5$/);
  expect(requests).toBe(1);
  await page.reload();
  await expect.poll(() => requests).toBe(2);
  await expect(script(page)).toHaveAttribute('lang', 'en');
  await expect(script(page).locator('[data-script-english]')).toHaveCount(0);
  await expect(page.locator('#line-5')).toContainText('West');
});

test('reflowed paragraphs keep their translation without implying a line-by-line English match', async ({ page }) => {
  const id = 'uniequip_002_ling';
  test.skip(!companionTextUrl(id, 0, 'jp'), 'Supplemental stories are excluded from this local catalogue.');
  await parallel(page);
  await page.goto('/story/read?chapter=' + id + '&part=0#line-2');
  await expect(script(page)).toHaveAttribute('lang', 'ja');
  await expect(script(page).locator('[data-script-english]')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText:'Saved lines are approximate.' })).toContainText('English comparison is unavailable.');
  const panel = await options(page);
  await expect(panel).toContainText('English comparison is unavailable.');
  await expect(page).toHaveURL(/#line-2$/);
});
