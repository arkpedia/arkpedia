import { expect, test, type Locator, type Page } from '@playwright/test';

const field = (page:Page, name:string) => page.locator('canvas[data-particle-name="' + name + '"]');

async function pixels(locator:Locator) {
  return locator.evaluate((canvas:HTMLCanvasElement) => {
    const { width, height } = canvas;
    const data = canvas.getContext('2d')!.getImageData(0,0,width,height).data;
    let ink = 0, x = 0, y = 0;
    for (let i=3; i<data.length; i+=4) {
      if (!data[i]) continue;
      ink++;
      x += Math.floor(i / 4) % width;
      y += Math.floor(i / 4 / width);
    }
    return { ink, x, y, area:width*height };
  });
}

test.beforeEach(async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme',mobile ? 'light' : 'dark'),isMobile);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.route('**/*', route => {
    if (['media','image'].includes(route.request().resourceType())) return route.abort();
    if (process.env.ARKPEDIA_LOCAL_STORY_READER && !['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)) return route.abort();
    return route.continue();
  });
});

test('timed rain moves during reading and holds a deterministic still after a seek or motion change', async ({ page }) => {
  await page.goto('/story/read?chapter=act31side&part=11#line-139');
  await expect(page.locator('[data-line="139"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const rain = field(page,'rain');
  await expect(rain).toBeAttached();
  await expect(page.locator('[data-motif="rain"]')).toHaveCSS('animation-delay','3s');
  await expect.poll(async () => (await pixels(rain)).ink).toBeGreaterThan(50);
  const first = await pixels(rain);
  expect(first.area).toBeLessThan(872000);
  await expect.poll(() => pixels(rain)).not.toEqual(first);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await expect(page.locator('[data-story-turn]')).toHaveCount(0);
  await expect(rain).toHaveAttribute('data-painted','');
  const still = await pixels(rain);
  expect(still.ink).toBeGreaterThan(50);
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.waitForTimeout(140);
  expect(await pixels(rain)).toEqual(still);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('140');
  await expect(rain).toHaveCount(0);
  await seek.fill('141');
  await expect(rain).toHaveAttribute('data-painted','');
  expect(await pixels(rain)).toEqual(still);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a shield starts its controller before its delayed burst and clears after the tail', async ({ page }) => {
  await page.clock.install({ time:new Date('2026-03-01T10:00:00Z') });
  await page.goto('/story/read?chapter=act26side&part=17#line-142');
  await expect(page.locator('[data-line="142"]')).toBeVisible();
  await page.clock.pauseAt(new Date('2026-03-01T10:01:00Z'));
  await page.keyboard.press('ArrowRight');
  const shield = field(page,'magic_shield_02');
  await expect(shield).toBeAttached();
  const layer = page.locator('[data-motif="magic_shield_02"]');
  await expect(layer).toHaveCSS('animation-delay','0.23s');
  await expect(layer).toHaveCSS('animation-duration','2.4s');
  await page.clock.runFor(1110);
  await expect(shield).not.toHaveAttribute('data-painted','');
  expect((await pixels(shield)).ink).toBe(0);
  await page.clock.runFor(320);
  await expect(shield).toHaveAttribute('data-painted','');
  expect((await pixels(shield)).ink).toBeGreaterThan(0);
  await page.clock.runFor(1300);
  expect((await pixels(shield)).ink).toBe(0);
  await page.keyboard.press('ArrowLeft');
  await expect(shield).toHaveCount(0);
});

test('a display panel carries its own positioned rain in the still view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act49side&part=18#line-104');
  const rain = page.locator('[data-story-panel="display"] canvas[data-particle-name="raingrey"]');
  await expect(rain).toHaveAttribute('data-painted','');
  const first = await pixels(rain);
  expect(first.ink).toBeGreaterThan(10);
  const translation = await rain.evaluate(el => [getComputedStyle(el.parentElement!).translate, getComputedStyle(el).translate]);
  expect(translation[0]).toMatch(/\d+px/);
  expect(translation[1]).toBe('-50% -50%');
  await page.waitForTimeout(130);
  expect(await pixels(rain)).toEqual(first);
});

test('paired blinks close and open on separate cue clocks without replaying on seek', async ({ page }) => {
  await page.goto('/story/read?chapter=main_17&part=19#line-20');
  await expect(page.locator('[data-line="20"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const closed = page.locator('[data-motif="073_blink_02"]');
  const opened = page.locator('[data-motif="073_blink_01"]');
  await expect(closed).toHaveAttribute('data-story-hold','true');
  await expect(closed.locator('..')).toHaveCSS('animation-delay','1.5s');
  await expect(opened).toHaveCSS('animation-duration','0.6333s');
  await expect(opened).toHaveCSS('animation-delay','1.5s');
  const aperture = (layer:Locator) => layer.evaluate(el => {
    const style = getComputedStyle(el,'::before');
    return [style.animationDuration, style.animationDirection,style.animationIterationCount];
  });
  expect(await aperture(closed)).toEqual(['0.5s','normal','1']);
  expect(await aperture(opened)).toEqual(['0.5333s','reverse','1']);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await expect(opened).toHaveCount(0);
  await expect(closed).toHaveCount(0);
  await page.getByRole('slider',{ name:'Jump to line' }).fill('111');
  await expect(closed).toHaveCount(1);
  expect(await closed.evaluate(el => getComputedStyle(el,'::before').animationName)).toBe('none');
});

test('a picture tube stays through dialogue and a conditional exit waits for its clear', async ({ page }) => {
  await page.goto('/story/read?chapter=act44side&part=5#line-64');
  const signal = page.locator('[data-motif="picturetube"]');
  await expect(signal).toHaveAttribute('data-story-hold','true');
  await page.getByRole('slider',{ name:'Jump to line' }).fill('82');
  await expect(signal).toHaveCount(0);
  await page.goto('/story/read?chapter=main_15&part=9#line-125');
  const haze = page.locator('[data-motif="confusion_loop"]');
  await expect(haze).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(haze.locator('..')).toHaveCSS('animation-delay','3s');
  await expect(haze.locator('..')).toHaveCSS('animation-duration','1.8s');
});

test('a controller-only slash has a measured sweep without an emitter canvas', async ({ page }) => {
  await page.goto('/story/read?chapter=act14mini&part=3#line-220');
  await expect(page.locator('[data-line="220"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const strike = page.locator('[data-motif="slash_02_l"]').first();
  await expect(strike).toHaveAttribute('data-story-overlay','true');
  await expect(strike.locator('canvas')).toHaveCount(0);
  const motion = await strike.evaluate(element => {
    const sweep = getComputedStyle(element,'::before');
    return [sweep.animationDuration,sweep.animationDelay,sweep.getPropertyValue('--hit-sweep')];
  });
  expect(motion).toEqual(['0.6667s','2s','110deg']);
  await page.keyboard.press('ArrowLeft');
  await expect(strike).toHaveCount(0);
});
