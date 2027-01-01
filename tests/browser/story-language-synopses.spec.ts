import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pin from '../../config/story-language-synopses.json';
import { catalogueReader } from '../../lib/story/storyRelease';
import { STORY_LANGUAGE_KEY, storyLanguageTags, type StoryLanguage } from '../../lib/story/storyLanguages';
import { synopsisBucket } from '../../lib/story/storySynopsisRows.mjs';
import { cleanStoryText } from '../../lib/story/storyText';
import { storyTimingFixture } from './storyTimingFixture';

const labels = { en:'English', jp:'日本語', kr:'한국어', cn:'简体中文', tw:'繁體中文' };
const language = (page:Page) => page.locator('.story-chapter-dialog > header').getByRole('combobox', { name:'Story language' });
const select = async (page:Page, locale:StoryLanguage) => {
  await language(page).click();
  await page.getByRole('option', { name:labels[locale], exact:true }).click();
  await expect(language(page)).toContainText(labels[locale]);
};
const episode = (page:Page,id:string,part:number) => page.locator('.story-chapter-part')
  .filter({ has:page.locator('.story-chapter-name[href="/story/read?chapter=' + id + '&part=' + part + '"]') });
const synopsis = (id:string,part:number,locale:StoryLanguage):{text:string; english:string} => {
  const file = './public/story-reader-supplement/' + pin.revision + '/synopses/' +
    locale + '/' + synopsisBucket(id,locale) + '.json';
  return JSON.parse(readFileSync(file,'utf8')).rows[id + '/' + part];
};
const expected = (id:string,part:number,locale:StoryLanguage) => cleanStoryText(synopsis(id,part,locale).text);

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(!catalogueReader, 'The locally compiled catalogue has its own revision.');
  await storyTimingFixture(page);
  await page.route('**/gamedata/story/**', route => route.abort());
  await page.emulateMedia({ colorScheme:isMobile ? 'light' : 'dark', reducedMotion:'reduce' });
  await page.addInitScript(({ key, theme }) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem(key, 'jp');
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version:1, analytics:false, externalMedia:false, externalMediaChosen:true, savedAt:Date.now(),
    }));
  }, { key:STORY_LANGUAGE_KEY, theme:isMobile ? 'light' : 'dark' });
});

test('only opening a synopsis requests its edition, and a language switch keeps it open', async ({ page }) => {
  const requests:string[] = [];
  page.on('request', req => { if (req.url().includes('/synopses/')) requests.push(req.url()); });
  await page.goto('/story?view=list&chapter=main_0');
  const row = episode(page,'main_0',0);
  const text = row.locator('details > p');
  await expect(row.locator('summary')).toBeVisible();
  await expect(language(page)).toContainText(labels.jp);
  await expect(text).toHaveCount(0);
  await select(page,'en');
  await expect(text).toHaveAttribute('lang','en');
  await expect(text).toBeHidden();
  const bundled = await text.textContent();
  expect(createHash('sha256').update(bundled!).digest('hex')).toBe(synopsis('main_0',0,'jp').english);
  await row.locator('summary').press('Enter');
  await expect(text).toBeVisible();
  await expect(text).toHaveText(bundled!);
  await row.locator('summary').press('Space');
  await expect(text).toBeHidden();
  await select(page,'kr');
  await expect(text).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await row.locator('summary').press('Enter');
  for (const locale of ['kr','cn','tw','jp','en'] as const) {
    if (locale !== 'kr') await select(page,locale);
    await expect(text).toHaveAttribute('lang',storyLanguageTags[locale]);
    if (locale !== 'en') await expect(text).toHaveText(expected('main_0',0,locale));
    else await expect(text).toHaveText(bundled!);
    await expect(row.locator('details [role="status"]')).toHaveCount(0);
    expect(await text.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  expect(requests.every(url => new URL(url).origin === new URL(page.url()).origin && !new URL(url).search)).toBe(true);
  expect(requests.some(url => url.includes('/synopses/en/'))).toBe(false);
  await row.locator('summary').press('Space');
  await expect(text).toHaveText(bundled!);
  await expect(text).toBeHidden();
  const count = requests.length;
  await select(page,'cn');
  await expect(text).toHaveCount(0);
  expect(requests).toHaveLength(count);
  await row.locator('summary').press('Enter');
  await expect(text).toHaveText(expected('main_0',0,'cn'));
  const mark = row.locator('.story-read-check');
  await expect(mark).toHaveAttribute('aria-pressed','false');
  await mark.press('Space');
  await expect(mark).toHaveAttribute('aria-pressed','true');
  await expect(text).toBeVisible();
  await row.locator('.story-chapter-name').click();
  await page.getByRole('button',{ name:'Back to chapter', exact:true }).click();
  await expect(text).toHaveText(expected('main_0',0,'cn'));
  await expect(text).toBeVisible();
  await expect(mark).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.story-chapter-part details[open]')).toHaveCount(1);
});

test('a delayed translation cannot replace a newer edition and a corrupt response can be retried', async ({ page }) => {
  let release!:()=>void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/synopses/jp/**', async route => { await gate; await route.continue().catch(() => {}); });
  await page.route('**/synopses/cn/**', route => route.fulfill({ json:{ version:1 } }));
  await page.goto('/story?view=list&chapter=main_0');
  const row = episode(page,'main_0',0);
  const started = page.waitForRequest('**/synopses/jp/**');
  await row.locator('summary').click();
  await started;
  await expect(row.locator('details p')).toHaveCount(0);
  await select(page,'kr');
  await expect(row.locator('details p')).toHaveText(expected('main_0',0,'kr'));
  release();
  await expect(row.locator('details p')).toHaveAttribute('lang','ko');
  await select(page,'cn');
  await expect(row.locator('details [role="status"]')).toContainText('Showing English');
  await expect(row.locator('details p')).toHaveAttribute('lang','en');
  await page.unroute('**/synopses/cn/**');
  await row.getByRole('button', { name:'Retry', exact:true }).click();
  await expect(row.locator('details p')).toHaveText(expected('main_0',0,'cn'));
  await expect(row.locator('details [role="status"]')).toHaveCount(0);
});

test('hidden stories and archive endings use their exact addresses, including known Taiwan gaps', async ({ page }) => {
  const requests:string[] = [];
  page.on('request', req => { if (req.url().includes('/synopses/')) requests.push(req.url()); });
  for (const [id,index] of [['act13side',24],['rogue_1',1],['rogue_2',13],['rogue_6',9],['act21mini',0]] as const) {
    await page.goto('/story?view=list&chapter=' + id);
    const row = episode(page,id,index);
    await expect(row.locator('summary')).toBeAttached();
    if (id === 'rogue_1') {
      await expect(page.locator('.story-chapter-part')).toHaveCount(5);
      await expect(page.locator('.story-chapter-part summary')).toHaveCount(4);
    }
    if (id === 'act13side') {
      await select(page,'en');
      await expect(row.locator('details p')).toHaveCount(0);
      expect(requests).toHaveLength(0);
      await row.locator('summary').click();
      await expect(row.locator('details p')).toHaveText(expected(id,index,'en'));
      expect(requests.every(url => url.endsWith('/synopses/en/0.json'))).toBe(true);
      await row.locator('summary').click();
      await expect(row.locator('details p')).toHaveCount(0);
    }
    await select(page,'tw');
    await row.locator('summary').click();
    const missing = pin.missingTW.includes(id + '/' + index);
    await expect(row.locator('details p')).toHaveAttribute('lang',missing ? 'en' : 'zh-Hant');
    if (missing) {
      await expect(row.locator('details [role="status"]')).toContainText('Showing English');
      await expect(row.locator('details button')).toHaveCount(0);
    }
    if (id !== 'act21mini') {
      await expect(row.locator('details p')).toHaveText(expected(id,index,missing ? 'en' : 'tw'));
      await select(page,'en');
      await expect(row.locator('details p')).toHaveText(expected(id,index,'en'));
    }
  }
});
