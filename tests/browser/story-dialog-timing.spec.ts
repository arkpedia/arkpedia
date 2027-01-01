import { expect, test } from '@playwright/test';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(({ page }) => storyTimingFixture(page));

for (const theme of ['dark','light']) test('dialogue clears retain the prior row without blocking a turn or seek · ' + theme, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  await page.goto('/story/read?chapter=act6d5&part=0#line-1');
  const scene = page.getByRole('article', { name:'Scene' });
  const current = scene.locator('[data-reader-dialogue]');
  const previous = scene.locator('[data-story-leave-text]');
  await expect(current).toContainText('Spring');
  await page.keyboard.press('ArrowRight');
  await expect(previous).toContainText('Spring');
  await expect(previous).toHaveAttribute('aria-hidden', 'true');
  await expect(previous).toHaveCSS('animation-duration','2s');
  // The text fades during the two-second wait. The subsequent blocker
  // still holds for 0.4s before the nonblocking reveal and pan.
  await expect(scene.locator('[data-story-fade]')).toHaveCSS('animation-delay','2s');
  await expect(scene.locator('[data-story-fade]')).toHaveCSS('animation-duration','0.4s');
  await expect(scene.locator('[data-story-clear]')).toHaveCSS('animation-delay','2.4s');
  await expect(scene.locator('[data-story-clear]')).toHaveCSS('animation-duration','20s');
  await expect(current).toHaveAttribute('data-story-dialogue-at','2.4');
  await expect(current).toHaveCSS('animation-delay','2.4s');
  await expect(current).toHaveCSS('opacity','0');
  await expect(scene.locator('[data-line]')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(current).toContainText('Use your shield');
  await expect(previous).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(current).toHaveCSS('opacity','1');
  await expect(current).toContainText('Use your spear');
  await expect(previous).toHaveCount(0);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('2');
  await seek.fill('3');
  await expect(current).toHaveCSS('animation-name','none');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(current).toHaveCSS('opacity','1');
  await expect(previous).toHaveCount(0);
  await expect(scene.locator('[data-story-dialogue-at]')).toHaveCount(0);
});

test('Pinecone keeps fading in while her words appear after the explicit wait', async ({ page }) => {
  await page.goto('/story/read?chapter=story_pinecn_set_1&part=0#line-2');
  await expect(page.locator('[data-line="2"]')).toBeVisible();
  // Pause before the turn so both animations can be sampled at the same instant.
  await page.addStyleTag({ content:'[data-reader-dialogue], [data-story-track] { animation-play-state:paused !important }' });
  await page.keyboard.press('ArrowRight');
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-reader-dialogue]')).toHaveAttribute('data-story-dialogue-at','0.51');
  await expect(scene.locator('[data-performer="m"]')).toHaveCSS('animation-duration','1.5s');
  const samples = await scene.evaluate(root => {
    const text = root.querySelector('[data-reader-dialogue]')!;
    const actor = root.querySelector('[data-performer="m"]')!;
    const animations = [...text.getAnimations(), ...actor.getAnimations()];
    return [500,750,1500].map(ms => {
      for (const animation of animations) animation.currentTime = ms;
      return [Number(getComputedStyle(text).opacity), Number(getComputedStyle(actor).opacity)];
    });
  });
  expect(samples).toEqual([[0,expect.closeTo(1 / 3, 3)], [1,expect.closeTo(.5, 3)], [1,1]]);
});

test('opening holds, choices and closing clears use separate clocks', async ({ page }) => {
  const scene = page.getByRole('article', { name:'Scene' });
  const current = scene.locator('[data-reader-dialogue]');
  await page.goto('/story/read?chapter=main_7&part=6');
  await expect(current).toHaveCSS('animation-delay','4s');
  await expect(scene.locator('[data-story-leave-text]')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(current).toHaveAttribute('data-story-dialogue-at','2');
  await expect(current.locator('button')).toBeDisabled();
  await expect(scene.getByRole('button', { name:'Show choices' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(current.locator('[data-line="3"]')).toBeVisible();
  await expect(current.locator('button')).toHaveCount(0);
  await page.goto('/story/read?chapter=main_6&part=15#line-116');
  await expect(current.locator('[data-line="116"]')).toBeVisible();
  await expect(current).toHaveCSS('opacity','1');
  await page.keyboard.press('ArrowRight');
  await expect(current).toHaveCSS('animation-delay','0.6s');
  await expect(current).toHaveCSS('animation-duration','2s');
  await page.keyboard.press('ArrowLeft');
  await expect(scene.locator('[data-line="115"]')).toBeVisible();
  await expect(current).toHaveCSS('opacity','1');
});

test('long waits can reveal text without changing its address or replaying on mode switches', async ({ page }) => {
  await page.goto('/story/read?chapter=main_17&part=25#line-28');
  const scene = page.getByRole('article', { name:'Scene' });
  const current = scene.locator('[data-reader-dialogue]');
  const reveal = scene.getByRole('button', { name:'Show text', exact:true });
  await expect(scene.locator('[data-line="28"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(current).toHaveCSS('animation-delay','59s');
  await expect(current).toHaveCSS('opacity','0');
  await expect(reveal).toBeInViewport();
  await reveal.click();
  await expect(current).toHaveCSS('opacity','1');
  await expect(current).toContainText('Indeed...');
  await expect(page).toHaveURL(/#line-29$/);
  await expect(reveal).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(reveal).toBeVisible();
  await page.keyboard.press('Space');
  await expect(current).toHaveCSS('opacity','1');
  await expect(page).toHaveURL(/#line-29$/);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(reveal).toBeVisible();
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(page.locator('#line-29')).toContainText('Indeed...');
  await expect(reveal).toHaveCount(0);
  await page.getByRole('button', { name:'Scene', exact:true }).click();
  await expect(current).toHaveCSS('opacity','1');
  await expect(reveal).toHaveCount(0);
});

test('card waits shift only new words, may be skipped by tapping and clear on Continue', async ({ page }) => {
  const scene = page.getByRole('article', { name:'Scene' });
  await page.goto('/story/read?chapter=main_17&part=0');
  const current = scene.locator('[data-line="0"]');
  await expect(current).toHaveCSS('animation-delay','4s');
  await expect(current.locator('[data-story-word]').first()).toHaveCSS('animation-delay','4s');
  await expect(current).toHaveCSS('opacity','0');
  await scene.locator('[data-reader-dialogue]').click();
  await expect(current).toHaveCSS('opacity','1');
  await expect(current.locator('[data-story-word]')).toHaveCount(0);
  await page.goto('/story/read?chapter=act21mini&part=3#line-315');
  await expect(scene.locator('[data-story-sticker]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-story-leave-text]')).toHaveCSS('animation-duration','1s');
  await page.keyboard.press('ArrowLeft');
  await expect(scene.locator('[data-line="314"]')).toBeVisible();
  await expect(scene.locator('[data-story-leave-text]')).toHaveCount(0);
});
