import { expect, test } from '@playwright/test';

test('named stickers coexist, clear and return after a seek without disturbing the script', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_10&part=1#line-1');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  const scene = page.getByRole('article', { name:'Scene' });
  const cards = scene.locator('[data-story-sticker]');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Londinium');
  await expect(cards.last()).toContainText('Inside The Shard');
  await seek.fill('3');
  await expect(cards).toHaveCount(0);
  await seek.fill('67');
  await expect(cards).toHaveCount(3);
  const boxes = await cards.evaluateAll(list => list.map(el => el.getBoundingClientRect().toJSON()));
  for (const [i, box] of boxes.entries()) {
    if (i) expect(box.top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  await seek.fill('68');
  await expect(cards).toHaveCount(0);
  await expect(scene.locator('[data-story-subtitle]')).toHaveCSS('text-align', 'left');
  await seek.fill('2');
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(cards).toHaveCount(2);
  await expect(scene.locator('[data-reader-dialogue], [data-line]')).toHaveCount(0);
  await expect(page.locator('#line-1')).toContainText('Inside The Shard');
  await expect(page.locator('#line-1')).not.toContainText('Londinium');
  expect(await scene.evaluate(el => el.getAnimations({ subtree:true }).length)).toBe(0);
});

test('Chapter 17 accumulates paragraphs and plays only new words, with still frames on Back and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=main_17&part=0#line-0');
  const scene = page.getByRole('article', { name:'Scene' });
  const card = scene.locator('[data-story-sticker]');
  await expect(card).toContainText('In Ursine mythology');
  await page.keyboard.press('ArrowRight');
  await expect(card).toContainText('In Ursine mythology');
  await expect(card.locator('[data-line="1"]')).toContainText('Zheuzhyk');
  await expect(card.locator('[data-line="1"] [data-story-word]').first()).toHaveCSS('animation-name', 'story-word');
  await expect(card.locator('span:first-child > [data-story-word]')).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(card).not.toContainText('Zheuzhyk');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.keyboard.press('ArrowRight');
  await expect(card).toContainText('Zheuzhyk');
  await expect(card.locator('[data-story-word]')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(card).not.toContainText('Zheuzhyk');
  await expect(card).toContainText('The giant was so tall');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('48');
  const stamp = scene.locator('[data-story-label]');
  await expect(stamp).toHaveCount(0);
  await expect(scene.locator('[data-reader-dialogue]')).toContainText('Spring 1077');
  await seek.fill('49');
  await expect(stamp).toHaveCount(0);
});

test('right-aligned subtitles and bilingual spells remain legible on a direct link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act21side&part=24#line-94');
  const subtitle = page.locator('[data-story-subtitle]');
  await expect(subtitle).toHaveCSS('text-align', 'right');
  await expect(subtitle).toBeInViewport({ ratio:.99 });
  await page.goto('/story/read?chapter=main_17&part=10#line-151');
  const spells = page.locator('[data-story-label="sami"]');
  await expect(spells).toHaveCount(6);
  await expect(spells.first()).toContainText('Open your mouth, Urd!');
  await expect(spells.first()).toContainText('Ó Urðr, opna munn!');
  await expect(page.locator('[data-line="151"]')).toContainText('From the summoning');
  await page.keyboard.press('ArrowRight');
  await expect(spells).toHaveCount(0);
});

test('the Camp 3 stamp clears before the settled Kroos radio scene and stays cleared after a seek', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=act21mini&part=5#line-53');
  const scene = page.getByRole('article', { name:'Scene' });
  await expect(scene.locator('[data-line="53"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const label = scene.locator('[data-story-label-timed]');
  await expect(label).toContainText('Evacuation Operation Camp 3');
  await expect(label).toHaveCSS('animation-name', 'story-label');
  await expect(label).toHaveCSS('opacity', '1');
  await expect(label).toBeHidden();
  await expect(scene.locator('[data-line="54"]')).toContainText('The advance squad');
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator('[data-story-label]')).toHaveCount(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('55');
  await expect(scene.locator('[data-story-label]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act21mini&part=5#line-54');
  await expect(scene.locator('[data-line="54"]')).toBeVisible();
  await expect(scene.locator('[data-story-label]')).toHaveCount(0);
});
