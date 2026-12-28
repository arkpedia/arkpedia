import { expect, test } from '@playwright/test';
import { LOCAL_STORY, storyReleaseUrl } from '../../lib/story/storyRelease';

test('Chapter 17 opens with a single readable card and restores focus and curtains on a jump', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_17&part=0#line-0');
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-card="sticker"] [data-line="0"]')).toBeVisible();
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('11');
  await seek.blur();
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-line="11"]')).toBeVisible();
  await expect(scene.locator('[data-story-opening]')).toHaveCount(2);
  await expect(scene.locator('[data-story-focus="1"]')).toHaveCount(2);
  await expect(scene.locator('[data-story-actor="move"]')).toHaveCSS('animation-name', 'story-move');
  await seek.fill('40');
  await expect(scene.locator('[data-story-curtain]')).toHaveCount(0);
  await expect(scene.locator('[data-story-focus="1"]')).toHaveCount(0);
  await expect(scene.locator('[data-story-veil]')).toHaveCSS('opacity','0.5');
  await seek.fill('13');
  await expect(scene.locator('[data-story-curtain]')).toHaveCount(2);
  await expect(scene.locator('[data-story-opening], [data-story-actor], [data-story-fade]')).toHaveCount(0);
  await seek.fill('48');
  await expect(scene.locator('[data-reader-dialogue]')).toContainText('Spring 1077');
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(scene.locator('[data-reader-dialogue]')).toHaveCount(0);
  const transcript = page.locator('[data-reader-transcript]');
  await expect(transcript.locator('[data-line="47"]')).toContainText('Chernobog Research Institute, Ursus');
  await transcript.evaluate(el => { el.scrollTop += 230; });
  await expect(seek).toHaveValue('48');
});

test('Back, seeking and reduced motion keep the end of the camera move without restarting it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_17&part=1#line-182');
  await expect(page.locator('[data-line="182"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-pan]')).toHaveCSS('animation-name','story-pan');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-story-pan]')).toHaveCount(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('184');
  const camera = page.locator('[data-story-focus]').first();
  await expect(camera).toHaveCSS('transform', /^matrix\(1\.2,/);
  await seek.blur();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="184"]')).toBeVisible();
  await expect(page.locator('[data-story-pan]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_17&part=19#line-111');
  await expect(page.locator('[data-line="111"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-ambient="snow"]')).toBeVisible();
  expect(await page.getByRole('article', { name:'Scene' }).evaluate(el => el.getAnimations({ subtree:true }).length)).toBe(0);
  await seek.fill('142');
  await expect(page.locator('[data-story-ambient="snow"]')).toHaveCount(0);
});

test('IS7 keeps the Maylander portrait and stages the silent characters only on forward turns', async ({ page }) => {
  const sprite = (id: number) => {
    const file = 'avg_npc_' + id + '_1$1.png';
    return LOCAL_STORY ? '/local-story-sprites-v60/' + file : storyReleaseUrl('story-map/sprites/' + file);
  };
  await page.emulateMedia({ reducedMotion:'no-preference' });
  // Exercise the three real portraits. Keep the pinned remote stage art
  // available on hosts without public network access.
  await page.route('https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/**', route =>
    route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"/>' }));
  await page.goto('/story/read?chapter=rogue_6&part=0#line-31');
  const agent = page.locator('img[data-slot="m"][src="' + sprite(2046) + '"]');
  const stage = page.getByRole('article', { name:'Scene' });
  const flashes = stage.locator('[data-story-tableau]');
  const arrival = stage.locator('[data-story-arrival]');
  const slider = page.getByRole('slider', { name:'Jump to line' });
  const next = page.getByRole('button', { name:'Next line', exact:true });
  for (const index of [26,27,29,34,35,31]) {
    await slider.fill(String(index + 1));
    await expect(page.locator('[data-line="' + index + '"]')).toBeVisible();
    await expect(agent).toBeVisible();
    expect(await agent.evaluate((img:HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator('link[rel="preload"][href*="avg_npc_127"]')).toHaveCount(2);
  for (const mode of ['Scene','Script']) {
    if (mode === 'Script') {
      await page.getByRole('button', { name:mode, exact:true }).click();
      // These are two ordinary turns. The reader skips animation for taps within 115 ms.
      await page.waitForTimeout(125);
    }
    await next.click();
    await expect(page).toHaveURL(/#line-32$/);
    await expect(flashes).toHaveCount(2);
    await expect(flashes.first().locator('img[data-slot="m"]')).toHaveAttribute('src', /aphris_1%239%241\.png$/);
    await expect(flashes.last().locator('img[data-slot="l"]')).toHaveAttribute('src', sprite(1271));
    await expect(flashes.last().locator('img[data-slot="r"]')).toHaveAttribute('src', sprite(1272));
    const shots = await stage.evaluate(root => {
      const layers = [...root.querySelectorAll('[data-story-tableau], [data-story-arrival]')];
      const animations = layers.flatMap(layer => layer.getAnimations());
      animations.forEach(a => a.pause());
      return [810,2400,3700].map(ms => {
        animations.forEach(a => { a.currentTime = ms; });
        return layers.map(el => Math.round(Number(getComputedStyle(el).opacity)));
      });
    });
    expect(shots).toEqual([[1,0,0],[0,1,0],[0,0,1]]);
    await expect(arrival.locator('img[data-slot="m"]')).toHaveAttribute('src', /npc_1663_1/);
    await slider.fill('32');
    await expect(flashes).toHaveCount(0);
  }
  await slider.fill('33');
  await expect(page).toHaveURL(/#line-32$/);
  await expect(flashes).toHaveCount(0);
  await slider.fill('32');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await next.click();
  await expect(page).toHaveURL(/#line-32$/);
  await expect(flashes).toHaveCount(0);
  await expect(arrival).toHaveCount(0);
});
