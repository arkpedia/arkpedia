import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.route(/\.(?:mp3|wav|ogg|aac|opus|m4a)(?:\?|$)/i, route => route.abort());
});

const scene = (page:Page) => page.getByRole('article', { name:'Scene' });
async function turn(page:Page, chapter:string, part:number, line:number) {
  await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + (line - 1));
  await expect(scene(page).locator('[data-line="' + (line - 1) + '"]').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(scene(page).locator('[data-line="' + line + '"]').first()).toBeVisible();
}

for (const theme of ['dark','light']) test('fresh openings and Continue play once while links, saved positions and reduced motion settle · ' + theme, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  const url = '/story/read?chapter=act21mini&part=0';
  await page.goto(url);
  const opening = scene(page).locator('[data-story-turn] [data-story-fade]');
  await expect(opening).toHaveCount(1);
  await expect(scene(page).locator('[data-story-clear]')).toHaveCSS('animation-delay', '1s');
  await expect(scene(page).locator('[data-slot="m"]')).toHaveCSS('mask-image', /linear-gradient/);
  expect(await page.evaluate(() => document.documentElement.dataset.theme ?? 'dark')).toBe(theme);
  await page.goto(url + '#line-0');
  await expect(opening).toHaveCount(0);
  await page.goto(url);
  await page.reload();
  await expect(scene(page).locator('[data-line="0"]')).toBeVisible();
  await expect(opening).toHaveCount(0);
  await page.goto(url + '#line-211');
  await expect(scene(page).locator('[data-line="211"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(scene(page).locator('[data-story-ending] [data-story-shake]')).toHaveCSS('animation-delay','0s, 3.5s');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/part=1#line-0$/);
  await expect(opening).toHaveCount(1);
  await page.reload();
  await expect(scene(page).locator('[data-line="0"]')).toBeVisible();
  await expect(opening).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act21mini&part=2');
  await expect(scene(page).locator('[data-line="0"]')).toBeVisible();
  await expect(page.locator('[data-story-turn], [data-story-opening], [data-story-shake]')).toHaveCount(0);
});

test('dense impacts and delayed foreground sparks retain every start, including after a blackout', async ({ page }) => {
  await turn(page, 'main_14', 20, 9);
  const hits = scene(page).locator('[data-story-impact]');
  await expect(hits).toHaveCount(60);
  await expect(hits.last()).toHaveCSS('animation-delay', '7.45s');
  await expect(hits.last()).toHaveCSS('animation-duration', '1s');
  await page.keyboard.press('ArrowLeft');
  await expect(hits).toHaveCount(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('10');
  await expect(hits).toHaveCount(0);
  await page.goto('/story/read?chapter=act29side&part=20#line-332');
  await expect(scene(page).locator('[data-line="332"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const sparks = scene(page).locator('[data-story-ending] [data-story-foreground] [data-story-impact]');
  await expect(sparks).toHaveCount(13);
  await expect(sparks.last()).toHaveCSS('animation-delay','0.48s');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/part=21#line-0$/);
});

test('the first quick input plays, the next quick input skips and a seek starts a new pair', async ({ page }) => {
  await page.goto('/story/read?chapter=story_popka_set_1&part=0#line-103');
  await expect(scene(page).locator('[data-line="103"]')).toBeVisible();
  // Only stub the input clock during a keypress. Hydration and the
  // animation timelines stay on real browser clocks.
  async function press(time:number, line:number, key = 'ArrowRight') {
    await page.evaluate(ms => {
      Object.defineProperty(performance, 'now', { configurable:true, value:() => ms });
    }, time);
    try { await page.keyboard.press(key); }
    finally { await page.evaluate(() => Reflect.deleteProperty(performance, 'now')); }
    await expect(scene(page).locator('[data-line="' + line + '"]')).toBeVisible();
  }
  const jump = page.locator('[data-story-cast-jump]');
  await press(0, 104);
  await expect(jump).toHaveCSS('animation-duration', '0.7s');
  await press(85, 105);
  await expect(page.locator('[data-story-turn]')).toHaveCount(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('104');
  await seek.blur();
  await press(95, 104);
  await expect(jump).toHaveCount(1);
  await press(100, 103, 'ArrowLeft');
  await press(105, 104);
  await expect(jump).toHaveCount(1);
  await press(225, 105);
  await expect(page.locator('[data-story-turn]')).toHaveCount(1);
});

test('authored travel, emitter delay, whole-cast jump and opacity are separate clocks', async ({ page }) => {
  await turn(page, 'act28side', 0, 113);
  const fist = page.locator('[data-story-drift] [data-motif="fist_hit_01"]');
  await expect(fist).toHaveCSS('animation-delay', '2.1333s');
  await expect(fist).toHaveCSS('animation-duration','0.6s');
  await expect(fist.locator('..')).toHaveCSS('animation-duration','0.3s');
  await turn(page, 'story_popka_set_1', 0, 104);
  await expect(page.locator('[data-story-cast-jump]')).toHaveCSS('animation-duration','0.7s');
  await turn(page, 'act49side', 3, 93);
  await expect(page.locator('[data-story-curtain="0"]').first()).toHaveCSS('opacity','0.5');
  await turn(page, 'act43side', 17, 140);
  const cloud = page.locator('[data-story-drift] [data-motif="darkcloud_thunder"]');
  await expect(cloud.locator('..')).toHaveCSS('animation-duration','25s');
  await expect(cloud.locator('..')).toHaveCSS('animation-delay','3s');
  // Deliberate turns retain a live loop. A rapid double-tap settles it.
  await expect.poll(() => cloud.locator('..').evaluate(node => Number(node.getAnimations()[0]?.currentTime))).toBeGreaterThan(180);
  await page.keyboard.press('ArrowRight');
  await expect(scene(page).locator('[data-line="141"]')).toBeVisible();
  await expect(cloud).toHaveCount(1);
  await page.getByRole('slider', { name:'Jump to line' }).fill('141');
  await expect(cloud).toHaveCount(0);
  await expect(page.locator('[data-motif="darkcloud_thunder"]')).toHaveCount(1);
});
