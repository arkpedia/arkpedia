import { expect, test, type Page } from '@playwright/test';
import { SETTINGS_KEY } from '../../lib/settings/siteSettings';
import { READER_SETTINGS_KEY } from '../../lib/story/readerSettings';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(async ({ page }) => {
  await storyTimingFixture(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { configurable:true, value:undefined }));
});

const base = '/story/read?chapter=main_0&part=0';
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const slider = (page:Page, name:string) => page.getByRole('slider', { name, exact:true });
const line = (page:Page, id:number) => page.locator('[data-line="' + id + '"]');
const log = (page:Page) => page.getByRole('dialog', { name:'Dialogue log' });
const settings = (page:Page) => page.getByRole('dialog', { name:'Reading settings' });

for (const theme of ['dark', 'light']) test('reading presets, focus, artwork and full screen keep the same line · ' + theme, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  await page.goto(base + '#line-67');
  await expect(line(page, 67)).toBeVisible();
  await button(page, 'Reading settings').click();
  const options = settings(page);
  await expect(options).toBeVisible();
  await expect(slider(page, 'Reading speed')).toHaveAttribute('aria-valuetext', '100%');
  await expect(slider(page, 'Minimum wait')).toHaveAttribute('aria-valuetext', '1 s');
  await slider(page, 'Reading speed').fill('200');
  await slider(page, 'Minimum wait').fill('2.5');
  async function select(name:string, value:string) {
    await options.getByRole('combobox', { name }).click();
    await page.getByRole('option', { name:value, exact:true }).click();
  }
  await select('Reading style', 'Large print');
  await select('Reading theme', 'Sepia');
  await options.getByText('Text and layout', { exact:true }).click();
  await select('Speaker name', 'Inline');
  await select('Dialogue layout', 'Compact box');
  await select('Progress bar', 'Always visible');
  await slider(page, 'Text speed').fill('0');
  await options.getByRole('checkbox', { name:'Show speaker portraits' }).uncheck();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Reading settings')).toBeFocused();
  await expect(line(page, 67)).toHaveCSS('font-size', '24px');
  await expect(page.locator('[data-reader-dialogue] img')).toBeHidden();
  await page.reload();
  await expect(line(page, 67)).toBeVisible();
  await expect(page.locator('[data-reading-theme=sepia][data-position=compact][data-speaker=inline]')).toBeVisible();
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), READER_SETTINGS_KEY);
  expect(stored.options).toMatchObject({ speed:200, minimum:2.5, style:'large', portraits:false, textSpeed:0, progress:'always' });
  await page.keyboard.press('i');
  await expect(button(page, 'Show artwork only')).toBeVisible();
  await page.keyboard.press('i');
  await expect(line(page, 67)).toBeHidden();
  await expect(page.locator('[data-reader-picture]')).toBeVisible();
  await button(page, 'Show navigation').click();
  await expect(line(page, 67)).toBeVisible();
  await page.keyboard.press('f');
  await expect(page.locator('[data-fullscreen-mode]')).toBeVisible();
  await expect(page.locator('.story-site-header')).toBeHidden();
  await button(page, 'Reading settings').click();
  await options.getByRole('button', { name:'Reset reading settings' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await expect(page.locator('[data-fullscreen-mode]')).toHaveCount(0);
  await expect(line(page, 67)).toHaveCSS('font-size', '18px');
  await expect(page).toHaveURL(/#line-67$/);
});

test('auto-play answers replies and stops at manual seeks and the last line without marking the part read', async ({ page }) => {
  await page.goto(base + '#line-53');
  await expect(line(page, 53)).toBeVisible();
  await page.keyboard.press('a');
  await expect(button(page, 'Pause auto-play')).toHaveAttribute('aria-pressed', 'true');
  await expect(line(page, 54)).toBeVisible();
  await expect(page.locator('[data-answer="0"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(line(page, 56)).toBeAttached({ timeout:8000 });
  await page.keyboard.press('a');
  await slider(page, 'Jump to line').fill('69');
  await button(page, 'Start auto-play').click();
  await expect(line(page, 70)).toBeAttached({ timeout:8000 });
  await page.keyboard.press('a');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-answer="0"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('2');
  await expect(line(page, 74)).toBeAttached();
  await page.keyboard.press('ArrowLeft');
  await button(page, 'Start auto-play').click();
  await expect(line(page, 74)).toBeAttached({ timeout:8000 });
  await page.keyboard.press('a');
  await slider(page, 'Jump to line').fill('110');
  await button(page, 'Start auto-play').click();
  await slider(page, 'Jump to line').fill('112');
  await expect(button(page, 'Start auto-play')).toHaveAttribute('aria-pressed', 'false');
  await slider(page, 'Jump to line').fill('138');
  await button(page, 'Start auto-play').click();
  await expect(line(page, 138)).toBeVisible();
  await expect(button(page, 'Start auto-play')).toBeDisabled();
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY)).toBeNull();
});

test('auto-play observes script delays and pauses for a log, loss of visibility and films', async ({ page }) => {
  await page.goto('/story/read?chapter=act6d5&part=0#line-1');
  await expect(line(page, 1)).toBeVisible();
  await page.clock.install({ time:new Date('2026-12-28T17:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-28T17:00:01Z'));
  await page.keyboard.press('a');
  await expect(button(page, 'Pause auto-play')).toBeVisible();
  await page.clock.runFor(1100);
  await expect(line(page, 2)).toBeAttached();
  await page.clock.runFor(2600);
  await expect(line(page, 2)).toBeAttached();
  await page.clock.runFor(2400);
  await expect(line(page, 3)).toBeAttached();
  await page.keyboard.press('l');
  await expect(log(page)).toBeVisible();
  await page.clock.runFor(8000);
  await page.keyboard.press('Escape');
  await expect(line(page, 3)).toBeAttached();
  await page.keyboard.press('a');
  await expect(button(page, 'Pause auto-play')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(button(page, 'Start auto-play')).toBeVisible();
  await page.clock.resume();
  await page.goto('/story/read?chapter=act45side&part=16#line-0');
  await expect(button(page, 'Start auto-play')).toBeDisabled();
});

test('log and search stay on the chosen path and never advance when copying or bookmarking', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value:{
    writeText:(text:string) => { document.documentElement.dataset.copied = text; },
  } }));
  await page.goto(base + '#line-68');
  await expect(line(page, 68)).toBeVisible();
  await page.keyboard.press('2');
  await expect(line(page, 74)).toBeVisible();
  await page.keyboard.press('b');
  await expect(button(page, 'Remove bookmark')).toBeVisible();
  await page.keyboard.press('l');
  const dialog = log(page);
  const find = dialog.getByRole('searchbox', { name:'Find in this section' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('ol').getByRole('button').first()).toContainText('do you really not remember');
  await dialog.getByRole('button', { name:'Copy all' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-copied', /do you really not remember/);
  await find.fill('#71');
  await expect(dialog.getByRole('status')).toHaveText('No matching lines on this path.');
  await find.fill('do you really');
  await dialog.getByRole('button', { name:'Copy link to line 75' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-copied', /\/story\/read\?chapter=main_0&part=0#line-74$/);
  await find.fill('69');
  await dialog.getByRole('button', { name:'Bookmark line 69' }).click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORY_FAVORITES_KEY))
    .toMatchObject([{ line:68, answers:{ 68:1 } }, { line:74, answers:{ 68:1 } }]);
  await expect(page).toHaveURL(/#line-74$/);
  await find.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(line(page, 68)).toBeVisible();
  await expect(page.locator('[data-answer="1"]')).toHaveAttribute('aria-pressed', 'true');
});

test('numeric search on restored dialogue uses the slider number and a stable public URL', async ({ page }) => {
  await page.goto('/story/read?chapter=story_weedy_set_1&part=0#line-37');
  await expect(line(page, 37)).toBeVisible();
  await button(page, 'Dialogue log').click();
  const search = log(page).getByRole('searchbox');
  await search.fill('38');
  await search.press('Enter');
  await expect(page).toHaveURL(/#line-231$/);
  await expect(slider(page, 'Jump to line')).toHaveValue('38');
  await button(page, 'Script').click();
  await expect(page.locator('#line-231')).toBeInViewport();
});

test('Doctor name applies only to source placeholders in dialogue, log and choices, and resets locally', async ({ page }) => {
  await page.goto(base + '#line-65');
  await expect(line(page, 65)).toContainText('Doctor.');
  await button(page, 'Reading settings').click();
  const doctor = settings(page).getByRole('textbox', { name:'Doctor name' });
  await doctor.fill('Ali');
  await doctor.press('Escape');
  await expect(line(page, 65)).toContainText('Dr. Ali.');
  await button(page, 'Dialogue log').click();
  await expect(log(page).locator('li').first()).toContainText('Dr. Ali.');
  await page.keyboard.press('Escape');
  await page.goto('/story/read?chapter=act14side&part=2#line-289');
  await expect(page.locator('[data-answer="0"]')).toContainText('Ali.');
  await expect(page.locator('[data-answer="1"]')).toContainText('Call me Doctor.');
  await button(page, 'Reading settings').click();
  await expect(doctor).toHaveValue('Ali');
  await doctor.fill('A'.repeat(25));
  await expect(doctor).toHaveAttribute('aria-invalid', 'true');
  await button(page, 'Reset reading settings').click();
  await expect(doctor).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-answer="0"]')).toContainText('Doctor.');
  await expect(page).toHaveURL(/#line-289$/);
});

test('large type keeps controls reachable on a narrow phone and after rotation with motion reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.setViewportSize({ width:320, height:568 });
  await page.goto(base + '#line-67');
  await expect(line(page, 67)).toBeVisible();
  await button(page, 'Reading settings').click();
  await settings(page).getByRole('combobox', { name:'Reading style' }).click();
  await page.getByRole('option', { name:'Large print' }).click();
  await settings(page).getByText('Text and layout', { exact:true }).click();
  await slider(page, 'Line width').fill('50');
  await slider(page, 'Side margin').fill('64');
  await slider(page, 'Bottom margin').fill('64');
  await page.keyboard.press('Escape');
  for (const viewport of [{ width:320, height:568 }, { width:568, height:320 }]) {
    await page.setViewportSize(viewport);
    await expect(line(page, 67)).toBeInViewport();
    await expect(button(page, 'Start auto-play')).toBeInViewport({ ratio:.98 });
    await expect(slider(page, 'Jump to line')).toBeInViewport({ ratio:.98 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    await button(page, 'Dialogue log').click();
    await expect(log(page).getByRole('searchbox')).toBeInViewport({ ratio:.98 });
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 68)).toBeVisible();
  await expect(page.locator('[data-story-word]')).toHaveCount(0);
  await page.keyboard.press('i');
  await page.keyboard.press('i');
  await page.keyboard.press('2');
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 68)).toBeVisible();
  await expect(page.locator('[data-reader-choice] [aria-pressed=true]')).toHaveCount(0);
});

test('adjusting master volume while muted fetches no media and keeps both saved levels', async ({ page }) => {
  const muted = { music:true, effects:true, muted:true, volume:{ music:.23, effects:.47 } };
  const requests:string[] = [];
  await page.route('**/*', route => {
    if (route.request().resourceType() === 'media' || route.request().url().includes('/story-audio/')) {
      requests.push(route.request().resourceType());
      return route.abort();
    }
    return route.fallback();
  });
  await page.addInitScript(({ key, muted }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version:3, values:{ storyAudio:muted } }));
  }, { key:SETTINGS_KEY, muted });
  await page.goto(base + '#line-67');
  await expect(line(page, 67)).toBeVisible();
  await button(page, 'Story audio').click();
  const master = slider(page, 'Master volume');
  await expect(master).toHaveValue('100');
  await master.fill('0');
  await master.fill('60');
  await expect(button(page, 'Resume audio')).toBeVisible();
  await expect(slider(page, 'Music volume')).toHaveValue('23');
  await expect(slider(page, 'Sound effects volume')).toHaveValue('47');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).values.storyAudio, SETTINGS_KEY))
    .toEqual({ ...muted, master:.6 });
  await page.reload();
  await button(page, 'Story audio').click();
  await expect(master).toHaveValue('60');
  await expect(page.getByRole('switch', { name:'Music' })).toHaveAttribute('aria-checked', 'false');
  expect(requests).toEqual([]);
});

test('Auto releases its screen lock on pause, late permission, visibility loss and handles a choice after denial', async ({ page }) => {
  await page.goto(base + '#line-53');
  await expect(line(page, 53)).toBeVisible();
  await page.clock.install({ time:new Date('2026-12-29T10:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-29T10:00:01Z'));
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.lock = '';
    let requests = 0;
    Object.defineProperty(navigator, 'wakeLock', { value:{ request:async (type:string) => {
      const index = ++requests;
      root.dataset.lock += type + index;
      if (index === 1) throw new Error('Denied');
      if (index === 2) await new Promise<void>(done => window.addEventListener('grantWake', () => done(), { once:true }));
      return { release:async () => { root.dataset.lock += 'release' + index; } };
    } } });
  });
  const trace = page.locator('html');
  await page.keyboard.press('a');
  await expect(trace).toHaveAttribute('data-lock', 'screen1');
  await expect(button(page, 'Pause auto-play')).toBeVisible();
  await page.keyboard.press('a');
  await page.keyboard.press('a');
  await expect(trace).toHaveAttribute('data-lock', /screen2$/);
  await page.keyboard.press('a');
  await page.evaluate(() => window.dispatchEvent(new Event('grantWake')));
  await expect(trace).toHaveAttribute('data-lock', /release2$/);
  await page.keyboard.press('a');
  await expect(trace).toHaveAttribute('data-lock', /screen3$/);
  await page.keyboard.press('a');
  await expect(trace).toHaveAttribute('data-lock', /release3$/);
  await page.keyboard.press('a');
  await expect(trace).toHaveAttribute('data-lock', /screen4$/);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(trace).toHaveAttribute('data-lock', /release4$/);
  await page.keyboard.press('a');
  await page.clock.runFor(2000);
  await expect(line(page, 54)).toBeAttached();
  await expect(trace).toHaveAttribute('data-lock', 'screen1screen2release2screen3release3screen4release4screen5');
  await page.keyboard.press('a');
  await expect(trace).toHaveAttribute('data-lock', /release5$/);
});


test('Next reveals the full Wendigos passage before advancing by key, control or tap', async ({ page, isMobile }) => {
  await page.goto('/story/read?chapter=main_10&part=1#line-72');
  const next = button(page, 'Next line');
  const picture = page.locator('[data-reader-dialogue]');
  for (const advance of [
    () => page.keyboard.press('ArrowRight'),
    () => next.click(),
    () => isMobile ? picture.tap() : picture.click(),
  ]) {
    await expect(line(page, 72)).toBeAttached();
    await page.keyboard.press('ArrowRight');
    const passage = line(page, 73);
    await expect(passage.locator('[data-story-word]').last()).toHaveCSS('opacity', '0');
    await advance();
    await expect(passage).toContainText('Their hearts hold the Royal Court no more.');
    await expect(passage.locator('[data-story-word]')).toHaveCount(0);
    await expect(page).toHaveURL(/#line-73$/);
    await advance();
    await expect(line(page, 74)).toBeAttached();
    await page.keyboard.press('ArrowLeft');
    await expect(passage.locator('[data-story-word]')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
  }
});

test('Auto hides navigation and a tap wakes both layouts without turning the page', async ({ page, isMobile }) => {
  await page.goto('/story/read?chapter=main_10&part=1#line-147');
  await expect(line(page, 147)).toBeVisible();
  for (const mode of ['Scene', 'Script']) {
    await button(page, mode).click();
    await button(page, 'Start auto-play').click();
    await expect(page.locator('[data-auto-idle]')).toBeVisible({ timeout:5000 });
    await expect(page.locator('.story-site-header')).toBeHidden();
    await expect(page.locator('[data-line-controls]')).toBeHidden();
    await expect(line(page, 147)).toBeInViewport();
    if (isMobile) await page.touchscreen.tap(80,100);
    else await page.mouse.move(80,100);
    await expect(button(page, 'Pause auto-play')).toBeVisible();
    await button(page, 'Pause auto-play').click();
    await expect(page).toHaveURL(/#line-147$/);
  }
});

test('Focus switches between portrait and landscape without selecting dialogue after a reply', async ({ page }) => {
  await page.goto('/story/read?chapter=main_10&part=1#line-123');
  await expect(line(page, 123)).toBeVisible();
  await page.keyboard.press('3');
  await expect(line(page, 126)).toBeAttached();
  await expect(page.locator('[data-reader-dialogue]')).not.toBeFocused();
  await page.keyboard.press('h');
  await button(page, 'Portrait').click();
  await expect(page.locator('#line-126')).toBeInViewport();
  await page.locator('#line-126 button').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#line-128 button').first()).toHaveCSS('outline-style', 'none');
  await button(page, 'Landscape').click();
  await expect(line(page, 128)).toBeAttached();
});
