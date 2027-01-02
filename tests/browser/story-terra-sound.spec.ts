import { expect, test, type Page } from '@playwright/test';
import { standardTerraDevice } from './story-views';

const menu = (page: Page) => page.getByRole('button', { name: /map settings/ });
const sound = (page: Page) => page.getByRole('checkbox', { name: 'Map sounds' });
const replay = (page: Page) => page.getByRole('button', { name: 'Replay map intro' });
const events = (page: Page) => page.evaluate(() => sessionStorage.getItem('mapAudio') ?? '');

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(standardTerraDevice);
  await page.addInitScript(() => {
    sessionStorage.removeItem('mapAudio');
    const record = (value: string) => sessionStorage.setItem('mapAudio', (sessionStorage.getItem('mapAudio') ?? '') + value);
    const start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function(...args) {
      record(this.context.state !== 'running' ? 'blocked' :
        document.querySelector('[data-terra-intro][data-drawn]') ? 'intro' :
        document.querySelector('[data-story-build]') ? 'story' :
        document.querySelector('[data-terra-build]') ? 'region' : 'early');
      start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function(...args) { record('.'); stop.apply(this, args); };
  });
});

test('map sounds are opt-in, follow the first WebGL frame and stop on skip', async ({ page }) => {
  const media: string[] = [];
  await page.route(/\/story-audio\/|\.(?:mp3|wav|m4a|ogg)(\?|$)/i, route => {
    media.push(route.request().url());
    return route.abort();
  });
  await page.goto('/story');
  const drawn = page.locator('[data-terra-intro][data-drawn]');
  await expect(drawn).toBeVisible();
  await page.keyboard.press('Escape');
  await menu(page).click();
  await expect(sound(page)).not.toBeChecked();
  expect(await events(page)).toBe('');
  await sound(page).press('Space');
  await expect(sound(page)).toBeChecked();
  await replay(page).click();
  await expect(drawn).toBeVisible();
  await expect.poll(() => events(page)).toBe('intro');
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect.poll(() => events(page)).toBe('intro.');
  await page.reload();
  await menu(page).click();
  await expect(sound(page)).toBeChecked();
  await sound(page).uncheck();
  await replay(page).click();
  await expect(drawn).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await events(page)).toBe('');
  expect(media).toEqual([]);
});

test('a saved opt-in cannot queue an entrance before a gesture or replay a hidden intro', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:terra:sound', '1'));
  await page.goto('/story');
  await expect(page.locator('[data-terra-intro][data-drawn]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await events(page)).toBe('');
  await menu(page).click();
  await replay(page).click();
  await expect.poll(() => events(page)).toBe('intro');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => events(page)).toBe('intro.');
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await menu(page).click();
  await expect(page.locator('[data-terra-intro]')).toHaveCount(0);
  expect(await events(page)).toBe('intro.');
});

test('a region has a single sound across many visible holograms and a zoom reversal', async ({ page }) => {
  await page.goto('/story?view=map');
  await expect(page.locator('[data-landmark]').first()).toBeAttached();
  await menu(page).click();
  await sound(page).check();
  await page.keyboard.press('Escape');
  const atlas = page.locator('[data-terra-motion=atlas]');
  const zoom = (factor: number) => atlas.evaluate((el, scale) => el.dispatchEvent(new WheelEvent('wheel', {
    bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, deltaY: -Math.log(scale) / .002,
  })), factor);
  await zoom(2.3);
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('[data-terra-build=in]')?.dataset.progress) > .3);
  expect(await events(page)).toBe('region');
  await zoom(1.65 / 2.3);
  await expect(page.locator('[data-terra-build]')).toHaveCount(0);
  expect(await events(page)).toBe('region.');
});

test('story selection scans stay silent on direct load and stop immediately for reduced motion', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:terra:sound', '1'));
  await page.goto('/story?story=act13side');
  await expect(page.locator('[data-detail=kazimierz][data-state=ready]').first()).toBeAttached();
  expect(await events(page)).toBe('');
  const card = page.locator('[data-node][data-story-id=act12mini]');
  if (isMobile) await card.tap();
  else await card.click();
  await expect.poll(() => events(page)).toBe('story');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-story-build]')).toHaveCount(0);
  expect(await events(page)).toBe('story.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await menu(page).click();
  await expect(sound(page)).toBeChecked();
  expect(await events(page)).toBe('story.');
});

test('an explicit Story mute and a blocked browser give a reason and keep the map usable', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 3, values: {
      storyAudio: { music: true, effects: true, muted: true, volume: { music: .5, effects: .5 } },
    } }));
    Object.defineProperty(window, 'AudioContext', { value: undefined });
  });
  await page.goto('/story?view=map');
  await menu(page).click();
  await sound(page).check();
  await expect(sound(page)).toHaveAccessibleDescription(/Story audio/);
  await page.evaluate(() => {
    localStorage.removeItem('arkpedia:settings');
    window.dispatchEvent(new StorageEvent('storage', { key: 'arkpedia:settings' }));
  });
  await sound(page).uncheck();
  await sound(page).check();
  await expect(sound(page)).toHaveAccessibleDescription(/browser/);
  await replay(page).click();
  await expect(page.locator('[data-terra-intro][data-drawn]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await events(page)).toBe('');
});

test('the whole Terra intro skips on a click or tap without activating the map', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.goto('/story');
  const intro = page.locator('[data-terra-intro]');
  const skip = intro.getByRole('button', { name:'Skip intro', exact:true });
  const { width, height } = page.viewportSize()!;
  for (const corner of [false, true]) {
    const [x, y] = corner ? [width - 3, height - 3] : [width / 2, height / 2];
    if (corner) {
      await menu(page).click();
      await replay(page).click();
    }
    await expect(skip).toBeFocused();
    await expect(skip).toHaveCSS('outline-style', 'none');
    await expect(skip).toHaveText('');
    await expect(skip.locator('svg')).toHaveCount(0);
    await expect(skip).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await skip.evaluate((el, point) => document.elementFromPoint(point.x, point.y) === el, { x, y })).toBe(true);
    await page.evaluate(() => {
      sessionStorage.removeItem('mapClick');
      document.addEventListener('click', () => sessionStorage.setItem('mapClick', '1'), { once:true });
    });
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(intro).toHaveCount(0, { timeout:1500 });
    expect(await page.evaluate(() => sessionStorage.getItem('mapClick'))).toBeNull();
    await expect(page).toHaveURL(/\/story$/);
    await expect(menu(page)).toBeEnabled();
  }
});

test('Terra accepts keyboard skips and still finishes on its own', async ({ page }) => {
  await page.goto('/story');
  const intro = page.locator('[data-terra-intro]');
  for (const key of ['Enter', 'Space']) {
    const skip = intro.getByRole('button', { name:'Skip intro' });
    await expect(skip).toBeFocused();
    if (key === 'Enter') {
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(skip).toBeFocused();
      await expect(skip).toHaveCSS('outline-style', 'solid');
    }
    await page.keyboard.press(key);
    await expect(intro).toHaveCount(0, { timeout:1500 });
    await menu(page).click();
    await replay(page).click();
  }
  await expect(page.locator('[data-terra-intro][data-drawn]')).toBeVisible();
  await expect(intro).toHaveCount(0, { timeout:9000 });
  await expect(menu(page)).toBeEnabled();
});
