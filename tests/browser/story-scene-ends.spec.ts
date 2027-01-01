import { expect, test, type Page } from '@playwright/test';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(({ page }) => storyTimingFixture(page));

const reader = (chapter:string, part:number, line:number) =>
  '/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line;
const jump = (page:Page) => page.getByRole('slider', { name:'Jump to line' });
const channel = (page:Page) => page.locator('[data-story-panel="interlude"]:has([data-story-transmission])');

for (const theme of ['dark', 'light']) test('voice channels follow the selected side and label through hides and seeks · ' + theme, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  const mask = channel(page);
  await page.goto(reader('act35side', 2, 114));
  await expect(page.locator('[data-line="114"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveText('Right Earphone');
  await expect(mask.locator('img, a')).toHaveCount(0);
  const right = await mask.boundingBox();
  expect(right!.width).toBeCloseTo(right!.height, 0);
  expect(right!.x + right!.width).toBeLessThan(page.viewportSize()!.width / 2);
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveText('Left Earphone');
  expect((await mask.boundingBox())!.x).toBeGreaterThan(page.viewportSize()!.width / 2);
  await page.keyboard.press('ArrowLeft');
  await expect(mask).toHaveCount(0);
  await jump(page).fill('124');
  await expect(mask).toHaveText('Right Earphone');
  await expect(mask).toHaveCSS('animation-name','none');
  await page.goto(reader('act38side', 20, 171));
  for (const [i, letter] of ['C', 'D', 'E', 'F'].entries()) {
    await jump(page).fill(String(172 + i));
    await expect(mask).toHaveText("'Carnevale Participant " + letter + "'");
    expect(await mask.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  }
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(mask).toHaveText("'Carnevale Participant F'");
  await expect(mask).toHaveCSS('animation-name','none');
});

test('a vertical transmission opens and collapses around its centre, and an unknown voice gets no portrait', async ({ page }) => {
  const mask = channel(page);
  await page.goto(reader('main_15', 12, 110));
  await expect(page.locator('[data-line="110"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveAttribute('data-panel-shape', 'vertical');
  await expect(mask).toHaveText('');
  await expect(mask).toHaveCSS('animation-duration', '0.5s, 0.5s');
  await jump(page).fill('115');
  await jump(page).blur();
  await expect(mask).toHaveCSS('animation-name', 'none');
  const full = await mask.boundingBox();
  await page.keyboard.press('ArrowRight');
  const middle = await mask.evaluate(node => {
    const close = node.getAnimations().find(animation => animation.id === 'story-panel-close')!;
    close.pause();
    close.currentTime = 250;
    const { width, x } = node.getBoundingClientRect();
    return { duration:close.effect!.getTiming().duration, centre:x + width / 2, width };
  });
  expect(middle.duration).toBe(500);
  expect(middle.width).toBeGreaterThan(0);
  expect(middle.width).toBeLessThan(full!.width);
  expect(middle.centre).toBeCloseTo(full!.x + full!.width / 2, 0);
  await page.keyboard.press('ArrowLeft');
  await expect(mask).toHaveCSS('animation-name','none');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveCount(0);
  await page.goto(reader('act51side', 14, 82));
  await expect(mask).toHaveText('???');
  await expect(mask.locator('img, a')).toHaveCount(0);
  await expect(mask).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(mask).toHaveText('???');
});

test('the six-second white fade retains the CG, cancels on Left or seek and skips on a second tap', async ({ page }) => {
  await page.goto(reader('main_14', 43, 146));
  const ending = page.locator('[data-story-ending]');
  const veil = ending.locator('[data-story-veil]');
  const tap = page.getByRole('button', { name:'Turn the page' });
  await expect(page.locator('[data-line="146"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(veil).toHaveCSS('animation-duration', '6s');
  await expect(ending.locator('[data-story-backdrop]')).toHaveAttribute('data-story-backdrop', 'images/50_i34.png');
  await expect(ending.locator('[data-story-matte]')).toHaveCount(0);
  const samples = await veil.evaluate(el => {
    const cover = el.getAnimations()[0];
    cover.pause();
    return [0, 3000, 6000].map(time => {
      cover.currentTime = time;
      const style = getComputedStyle(el);
      return [Number(style.opacity), style.backgroundColor];
    });
  });
  expect(samples[0][0]).toBe(0);
  expect(samples[1][0]).toBeGreaterThan(0);
  expect(samples[1][0]).toBeLessThan(1);
  expect(samples[1][1]).toBe('rgb(255, 255, 255)');
  expect(samples[2]).toEqual([1, 'rgb(255, 255, 255)']);
  await page.keyboard.press('ArrowLeft');
  await expect(ending).toHaveCount(0);
  await expect(page.locator('[data-line="145"]')).toBeVisible();
  await jump(page).fill('147');
  await tap.click();
  await expect(ending).toBeVisible();
  await jump(page).fill('146');
  await expect(ending).toHaveCount(0);
  await jump(page).fill('147');
  await tap.click();
  await expect(ending).toBeVisible();
  await tap.click();
  await expect(page).toHaveURL(/\/story\?view=list&chapter=main_14$/);
});

test('the closing veil opens first, and a plain black fade finishes without extra input', async ({ page }) => {
  const ending = page.locator('[data-story-ending]');
  await page.goto(reader('act13side', 3, 321));
  await expect(page.locator('[data-story-veil]')).toHaveCSS('opacity', '0.6');
  await page.keyboard.press('ArrowRight');
  await expect(ending.locator('[data-story-clear]')).toHaveCSS('animation-duration', '0.5s');
  await expect(ending.locator('[data-story-veil]')).toHaveCSS('animation-delay', '2s');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/part=4#line-0$/);
  await page.goto(reader('act10mini', 1, 338));
  await expect(page.locator('[data-line="338"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(ending.locator('[data-story-veil]')).toHaveCSS('animation-duration', '1s');
  await expect(ending.locator('[data-slot="m"]')).toHaveAttribute('src', /avg_npc_328/);
  await expect(page).toHaveURL(/part=2#line-0$/);
});

test('Script and reduced motion navigate past the white fade immediately', async ({ page }) => {
  for (const mode of ['reduce', 'script']) {
    await page.emulateMedia({ reducedMotion:mode === 'reduce' ? 'reduce' : 'no-preference' });
    await page.goto(reader('main_14', 43, 146));
    await expect(page.locator('[data-line="146"]')).toBeVisible();
    if (mode === 'script') await page.getByRole('button', { name:'Script', exact:true }).click();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-story-ending]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/story\?view=list&chapter=main_14$/, { timeout:4000 });
  }
});
