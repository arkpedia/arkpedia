import { expect, test, type Page } from '@playwright/test';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { STORY_REPLIES_KEY } from '../../lib/story/storyReplies';
import { storyTimingFixture } from './storyTimingFixture';

test.beforeEach(({ page }) => storyTimingFixture(page));
const read = (chapter:string, part:number, line:number) => '/story/read?chapter=' + chapter + '&part=' + part + '#line-' + line;
const button = (p:Page, name:string) => p.getByRole('button', { name, exact:true });
const prompt = (p:Page) => p.getByRole('group', { name:'Choose a reply' });
const dialogue = (p:Page) => p.locator('[data-reader-dialogue]');
const stored = (p:Page, key:string) => p.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

for (const theme of ['light','dark']) test('a waiting prompt has no hidden shortcuts, keeps its address and reveals without answering · ' + theme, async ({ page, browserName }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  await page.goto(read('act8mini', 1, 286));
  await expect(page.locator('[data-line="286"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-287$/);
  await expect(dialogue(page)).toHaveAttribute('data-story-dialogue-at','15.65');
  await expect(dialogue(page)).toHaveAttribute('inert','');
  await expect(prompt(page)).toHaveCount(0);
  const reveal = button(page,'Show choices');
  await expect(reveal).toBeFocused();
  await expect(reveal).toBeInViewport();
  await page.keyboard.press('2');
  // On macOS, WebKit uses Option+Tab to include native buttons in the tab order.
  const nativeTab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(nativeTab);
  await expect(button(page,'Bookmark this line')).toBeFocused();
  await page.keyboard.press('Shift+' + nativeTab);
  await expect(reveal).toBeFocused();
  await page.keyboard.press('Space');
  const replies = prompt(page).getByRole('button');
  await expect(replies).toHaveCount(3);
  await expect(replies.first()).toBeFocused();
  await expect(dialogue(page)).toHaveCSS('opacity','1');
  await expect(reveal).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/#line-287$/);
  expect(await stored(page, STORY_REPLIES_KEY)).toBeNull();
  await page.keyboard.press('Tab');
  await expect(replies.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#line-289$/);
  expect((await stored(page, STORY_REPLIES_KEY))[0].answers).toEqual({ 287:1 });
  await page.keyboard.press('ArrowLeft');
  await expect(replies.nth(1)).toHaveAttribute('aria-pressed','true');
  await expect(reveal).toHaveCount(0);
  expect(await stored(page, STORY_PROGRESS_KEY)).toBeNull();
});

test('a sole reply accepts a deliberate right arrow before the end of a 32.8 second hold', async ({ page }) => {
  await page.goto(read('main_17',24,275));
  await expect(prompt(page).getByRole('button')).toHaveCount(2);
  await page.keyboard.press('1');
  await expect(dialogue(page)).toHaveAttribute('data-story-dialogue-at','32.8');
  const reveal = button(page,'Show choices');
  await expect(reveal).toBeFocused();
  await reveal.dispatchEvent('keydown', { key:'ArrowRight', repeat:true });
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page).toHaveURL(/#line-277$/);
  await expect(prompt(page)).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-279$/);
  expect((await stored(page, STORY_REPLIES_KEY))[0].answers).toMatchObject({ 275:0, 277:0 });
  await page.keyboard.press('ArrowLeft');
  await expect(prompt(page).getByRole('button')).toHaveAttribute('aria-pressed','true');
  await expect(reveal).toHaveCount(0);
});

test('a held choice is immediately readable on a bookmark, seek, Script, or reduced motion', async ({ page }) => {
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await page.goto(read('act8mini',1,286));
  await expect(seek).toHaveValue('287');
  await page.keyboard.press('ArrowRight');
  const reveal = button(page,'Show choices');
  await expect(reveal).toBeVisible();
  await button(page,'Bookmark this line').click();
  expect((await stored(page, STORY_FAVORITES_KEY))[0]).toMatchObject({ id:'act8mini', part:1, line:287, answers:{} });
  await button(page,'Script').click();
  await expect(page.locator('#line-287 [data-answer="0"]')).toBeInViewport();
  await button(page,'Scene').click();
  await expect(prompt(page)).toBeVisible();
  await expect(reveal).toHaveCount(0);
  await seek.fill('287');
  await seek.fill('288');
  await expect(prompt(page)).toBeVisible();
  await seek.fill('287');
  await button(page,'Next line').click();
  await expect(reveal).toBeVisible();
  await page.emulateMedia({ reducedMotion:'reduce' });
  await expect(prompt(page)).toBeVisible();
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await expect(reveal).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(seek).toHaveValue('287');
  await button(page,'Reader bookmarks').click();
  await page.locator('a[href$="#bookmark-287"]').click();
  await expect(page).toHaveURL(/#bookmark-287$/);
  await expect(prompt(page)).toBeVisible();
  expect((await stored(page, READER_BOOKMARKS_KEY))[0]).toEqual(['act8mini',1,286]);
  expect(await stored(page, STORY_PROGRESS_KEY)).toBeNull();
});

test('a scene tap reveals a scrollable set of replies without selecting one on a narrow phone', async ({ page, isMobile }) => {
  await page.setViewportSize({ width:320, height:480 });
  await page.goto(read('act25side',5,142));
  await expect(page.locator('[data-line="142"]')).toBeVisible();
  for (let i=0; i<3; i++) await button(page,'Increase text size').click();
  await page.keyboard.press('ArrowRight');
  const reveal = button(page,'Show choices');
  await expect(reveal).toBeVisible();
  expect(await reveal.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  if (isMobile) await page.touchscreen.tap(155,205);
  else await page.mouse.click(155,205);
  await expect(prompt(page)).toBeVisible();
  await expect(page).toHaveURL(/#line-143$/);
  const area = dialogue(page);
  await expect(area).toHaveAttribute('role','region');
  await expect(area).toHaveAttribute('data-below','true');
  await area.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(prompt(page).getByRole('button').last()).toBeInViewport();
  await expect(area).not.toHaveAttribute('data-below');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await stored(page, STORY_REPLIES_KEY)).toBeNull();
  await page.keyboard.press('3');
  await expect(page).toHaveURL(/#line-145$/);
});

test('a finite hold expires naturally without taking focus from a different reader tool', async ({ page }) => {
  await page.goto(read('act3d0',1,52));
  await expect(page.locator('[data-line="52"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialogue(page)).toHaveAttribute('data-story-dialogue-at','2');
  await expect(prompt(page)).toHaveCount(0);
  const bookmark = button(page,'Bookmark this line');
  await bookmark.focus();
  await expect(prompt(page)).toBeVisible();
  await expect(bookmark).toBeFocused();
  await expect(dialogue(page)).not.toHaveAttribute('inert');
  await page.keyboard.press('1');
  await expect(page).not.toHaveURL(/#line-53$/);
});

test('mutually exclusive pictures and waits reach the next decision only on their chosen path', async ({ page }) => {
  await page.goto(read('act42side',24,61));
  const expected = ['images/61_i20.png','backgrounds/61_g8_catastrophicsquare.png','backgrounds/61_g6_pcsderivativemaze.png'];
  for (const [i, file] of expected.entries()) {
    await expect(prompt(page).getByRole('button')).toHaveCount(3);
    await page.keyboard.press(String(i+1));
    await expect(page).toHaveURL(/#line-66$/);
    await expect(dialogue(page)).toHaveAttribute('data-story-dialogue-at',i === 0 ? '4' : '8');
    const pictures = await page.locator('[data-story-backdrop]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-story-backdrop')));
    expect(pictures.filter(p => p && expected.includes(p))).toEqual([file]);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#line-66$/);
    await expect(prompt(page).getByRole('button')).toHaveCount(2);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/#line-61$/);
  }
});

test('optional in-game log flags leave both the printed text and the full Script available', async ({ page }) => {
  for (const [id,part,n,flag] of [['main_17',5,277,'true'], ['act49side',1,0,'false']] as const) {
    await page.goto(read(id,part,n));
    const partText = dialogue(page).locator('[data-line="' + n + '"]');
    await expect(partText).toHaveAttribute('data-story-hide-log',flag);
    await expect(partText).toBeVisible();
    const text = await partText.innerText();
    expect(text.trim().length).toBeGreaterThan(0);
    await button(page,'Script').click();
    const transcript = page.locator('#line-' + n);
    await expect(transcript).toHaveAttribute('data-story-hide-log',flag);
    await expect(transcript.getByRole('button')).toContainText(text);
    await button(page,'Scene').click();
    await expect(page).toHaveURL(read(id,part,n));
  }
});

test('a closing wait reaches the shared scene after the chosen reply and clears the previous portrait', async ({ page }) => {
  for (const n of [106,111,114]) {
    await page.goto(read('act14side',2,n));
    await expect(page.locator('[data-line="' + n + '"]')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#line-116$/);
    if (n === 106) {
      await expect(dialogue(page)).not.toHaveAttribute('data-story-dialogue-at');
      await expect(page.locator('[data-story-passing-cast]')).toHaveCount(0);
    } else {
      await expect(dialogue(page)).toHaveAttribute('data-story-dialogue-at','1');
      await expect(page.locator('[data-story-passing-cast]')).toHaveAttribute('data-story-lens-end','1');
    }
    await expect(page.locator('[data-slot]:not([data-story-passing-cast] [data-slot])')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(new RegExp('#line-' + n + '$'));
  }
});

test('Amiya keeps the selected neutral portrait when all three routes rejoin', async ({ page }) => {
  for (const [source, pose] of [[314,2],[317,7],[319,8]]) {
    await page.goto(read('main_17',10,source));
    await expect(page.locator('[data-line="' + source + '"]')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#line-321$/);
    const actor = page.locator('[data-performer=m] [data-slot=m]');
    await expect(actor).toHaveCount(1);
    const file = decodeURIComponent(await actor.getAttribute('src') ?? '');
    expect(file).toContain('avg_1037_amiya3_1#' + pose + '$1.png');
    await expect(page.locator('[data-performer=m][data-dim]')).toHaveCount(0);
  }
});

test('a repeated pose in a skipped answer and focus-only changes keep the intended cast', async ({ page }) => {
  const image = async (slot:string) => {
    const actor = page.locator('[data-performer="' + slot + '"] [data-slot="' + slot + '"]');
    await expect(actor).toHaveCount(1);
    return decodeURIComponent(await actor.getAttribute('src') ?? '');
  };
  await page.goto(read('act13side',11,128));
  await expect(prompt(page)).toBeVisible();
  await page.keyboard.press('2');
  await expect(page).toHaveURL(/#line-134$/);
  expect(await image('m')).toContain('avg_237_gravel_1.png');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('3');
  await expect(page).toHaveURL(/#line-138$/);
  expect(await image('m')).toContain('avg_237_gravel_1#6.png');
  await page.goto(read('act16mini',3,25));
  await expect(page.locator('[data-line="25"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-30$/);
  expect(await image('l')).toContain('char_002_amiya_5.png');
  expect(await image('r')).toContain('avg_230_savage_1#5$1.png');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-32$/);
  expect(await image('l')).toContain('char_002_amiya_4.png');
  expect(await image('r')).toContain('avg_230_savage_1#5$1.png');
});
