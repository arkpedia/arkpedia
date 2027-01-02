import { expect, test, type Page } from '@playwright/test';
import { storyTimingFixture } from './storyTimingFixture';
import { showFullScript } from './storyScriptFixture';

const story = '/story/read?chapter=main_10&part=1#line-147';
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const pane = (page:Page) => page.locator('[data-reader-transcript]');
const rows = (page:Page) => pane(page).locator('[id^=line-]');

test.beforeEach(async ({ page, isMobile }) => {
  await storyTimingFixture(page);
  await page.setViewportSize(isMobile ? { width:390, height:844 } : { width:1512, height:767 });
  await page.addInitScript(light => localStorage.setItem('theme', light ? 'light' : 'dark'), isMobile);
});

test('Portrait adds each speech above the previous one without scrolling or selecting the text', async ({ page, isMobile }) => {
  await page.goto(story);
  await expect(button(page, 'Scene')).toContainText('Landscape');
  await expect(button(page, 'Script')).toContainText('Portrait');
  await button(page, 'Script').click();
  const first = rows(page).first();
  await expect(first).toHaveId('line-147');
  await expect(rows(page).nth(1)).toHaveId('line-146');
  await expect(page.locator('#line-148')).toHaveCount(0);
  await expect(first.locator('a img')).toBeInViewport();
  await expect(rows(page).nth(1).locator('a img')).toBeInViewport();

  // Pause at the start of the actual animation, independent of frame rate.
  await pane(page).evaluate(article => {
    const observer = new MutationObserver(() => {
      const slide = article.getAnimations({ subtree:true }).find(a => a.id === 'story-portrait-turn');
      if (!slide) return;
      slide.pause();
      slide.currentTime = 0;
      observer.disconnect();
    });
    observer.observe(article, { subtree:true, childList:true });
  });
  const text = first.locator('button').first();
  if (isMobile) await text.tap(); else await text.click();
  await expect(first).toHaveId('line-148');
  await expect(rows(page).nth(1)).toHaveId('line-147');
  const motion = await pane(page).evaluate(article => {
    const [latest, previous] = article.querySelectorAll('[id^=line-]');
    const slide = article.getAnimations({ subtree:true }).find(a => a.id === 'story-portrait-turn')!;
    const from = previous.getBoundingClientRect().top;
    const height = latest.getBoundingClientRect().height;
    slide.currentTime = Number(slide.effect!.getTiming().duration) / 2;
    const midway = previous.getBoundingClientRect().top - from;
    slide.finish();
    return { height, midway, delta:previous.getBoundingClientRect().top - from };
  });
  expect(motion.midway).toBeGreaterThan(0);
  expect(motion.midway).toBeLessThan(motion.height);
  expect(motion.delta).toBeCloseTo(motion.height);
  await page.keyboard.press('ArrowRight');
  await expect(first).toHaveId('line-149');
  await expect(pane(page)).toBeFocused();
  await expect(pane(page)).toHaveJSProperty('scrollTop', 0);
  await expect(first).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(first).toBeInViewport({ ratio:.98 });
  await page.keyboard.press('Space');
  await expect(first).toHaveId('line-150');
  await expect(pane(page)).toHaveJSProperty('scrollTop', 0);
  await page.keyboard.press('ArrowLeft');
  await expect(first).toHaveId('line-149');
  await page.keyboard.press('ArrowLeft');
  await expect(first).toHaveId('line-148');
  await expect(page.locator('#line-149')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(first.locator('a')).toBeFocused();
});

test('Portrait follows replies in Focus and Auto, without motion or alternate branches when reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_0&part=0#line-68');
  await button(page, 'Focus reading').click();
  await button(page, 'Portrait').click();
  const first = rows(page).first();
  await expect(first).toHaveId('line-68');
  await first.locator('[data-answer="1"]').click();
  await expect(first).toHaveId('line-74');
  await expect(rows(page).nth(1)).toHaveId('line-68');
  await expect(page.locator('#line-70, #line-79')).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(first).toHaveId('line-68');
  await button(page, 'Start auto-play').click();
  await expect(first).toHaveId('line-74', { timeout:8000 });
  expect(await pane(page).evaluate(el => el.getAnimations({ subtree:true }).map(a => a.id))).not.toContain('story-portrait-turn');
  await page.keyboard.press('a');
  await expect(rows(page).nth(1)).toHaveId('line-68');
  await expect(page.locator('#line-70, #line-79')).toHaveCount(0);
  await button(page, 'Landscape').click();
  await expect(page.locator('[data-line="74"]')).toBeVisible();
});

test('History preserves browsing on resize, returns to the current line and offers the full Script', async ({ page }) => {
  await page.goto(story);
  await button(page, 'Script').click();
  const earlier = page.locator('#line-100');
  await earlier.evaluate(el => el.scrollIntoView({ block:'start', behavior:'instant' }));
  await expect(earlier).toBeInViewport();
  await expect(rows(page).first()).not.toBeInViewport();
  await page.setViewportSize({ width:420, height:728 });
  await expect(earlier).toBeInViewport();
  await button(page, 'Return to current line').click();
  await expect(rows(page).first()).toBeInViewport();
  await expect(page).toHaveURL(/#line-147$/);
  await showFullScript(page);
  await expect(rows(page).first()).toHaveId('line-0');
  await expect(page.locator('#line-147 + #line-148')).toBeAttached();
  await expect(page.locator('#line-147')).toBeInViewport();
});
