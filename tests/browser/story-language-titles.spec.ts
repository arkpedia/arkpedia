import { expect, test, type Locator, type Page } from '@playwright/test';
import { catalogueReader } from '../../lib/story/storyRelease';
import { STORY_LANGUAGE_KEY } from '../../lib/story/storyLanguages';
import { storyTimingFixture } from './storyTimingFixture';

const language = (scope:Page | Locator) => scope.getByRole('combobox', { name:'Story language' });
const chapter = (page:Page) => page.locator('.story-chapter-dialog > header');
const nav = (page:Page) => page.locator('[data-story-nav]');
const select = async (page:Page, owner:Locator, label:string) => {
  await language(owner).click();
  await page.getByRole('option', { name:label, exact:true }).click();
  await expect(language(owner)).toContainText(label);
};

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(!catalogueReader, 'The locally compiled catalogue has its own revision.');
  await storyTimingFixture(page);
  await page.route('**/gamedata/story/**', route => route.abort());
  await page.emulateMedia({ colorScheme:isMobile ? 'light' : 'dark', reducedMotion:'reduce' });
  await page.addInitScript(theme => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version:1, analytics:false, externalMedia:false, externalMediaChosen:true, savedAt:Date.now(),
    }));
  }, isMobile ? 'light' : 'dark');
});

test('the shelf loads only selected title metadata, then the reader follows the same section address in all five languages', async ({ page }) => {
  const requests:string[] = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (/\/gamedata\/story\/|\/story-reader(?:-supplement)?\//.test(path)) requests.push(path);
  });
  await page.goto('/story?view=list&q=Mixed-Fruit');
  const card = page.locator('.story-list-card[href="/story?chapter=uniequip_002_haak"]');
  await expect(card).toContainText('Mixed-Fruit Medical Caddy');
  await expect(language(nav(page))).toContainText('English');
  await select(page, nav(page), '繁體中文');
  await expect(card).toContainText('什錦果味醫用箱');
  await expect(card.locator('.story-list-title [lang="zh-Hant"]')).toHaveText('阿, GEE X');
  const query = page.getByRole('searchbox', { name:'Search stories' });
  await query.fill('什錦果味醫用箱');
  await expect(page).toHaveURL(url => url.searchParams.get('q') === '什錦果味醫用箱');
  await expect(card).toContainText('什錦果味醫用箱');
  expect(requests.filter(path => !path.endsWith('/titles/tw.json'))).toEqual([]);
  expect(requests.filter(path => path.endsWith('/titles/tw.json'))).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await card.click();
  const dialog = page.getByRole('dialog', { name:'阿, GEE X' });
  await expect(language(chapter(page))).toContainText('繁體中文');
  const part = dialog.locator('.story-chapter-name');
  await expect(part).toHaveText('什錦果味醫用箱');
  await expect(part).toHaveAttribute('lang','zh-Hant');
  await expect(part).toHaveAttribute('href','/story/read?chapter=uniequip_002_haak&part=0');
  await expect(page).toHaveURL(url => url.searchParams.get('chapter') === 'uniequip_002_haak' &&
    url.searchParams.get('q') === '什錦果味醫用箱');
  await part.click();
  const picker = page.locator('[data-story-section] [role="combobox"]');
  const dialogText = page.locator('[data-reader-dialogue]');
  await expect(picker).toContainText('什錦果味醫用箱');
  await expect(dialogText).toHaveAttribute('lang','zh-Hant');
  await expect(page.locator('h1')).toContainText('阿, GEE X');
  for (const [label, lang, group, title] of [
    ['日本語','ja','ア, GEE X','フルーツ味の救急箱'],
    ['한국어','ko','아, GEE X','모듬 과일맛 의료 상자'],
    ['简体中文','zh-Hans','阿, GEE X','什锦果味医用箱'],
    ['English','en','Aak, GEE X','Mixed-Fruit Medical Caddy'],
  ]) {
    await page.getByRole('button', { name:'Reading settings' }).click();
    await select(page, page.getByRole('dialog', { name:'Reading settings' }), label);
    await page.keyboard.press('Escape');
    await expect(picker.locator('bdi')).toHaveText(title);
    await expect(picker.locator('bdi')).toHaveAttribute('lang', lang);
    await expect(page.locator('h1')).toContainText(group);
    await expect(dialogText).toHaveAttribute('lang',lang);
    await expect(page).toHaveURL(url => url.searchParams.get('chapter') === 'uniequip_002_haak' && url.searchParams.get('part') === '0');
  }
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_LANGUAGE_KEY)).toBeNull();
  expect(requests.filter(path => path.includes('/gamedata/story/'))).toEqual([]);
});

test('the exact translated IS2 archive alias takes precedence and stays on its original section', async ({ page }) => {
  await page.goto('/story?view=list&q=Opening');
  await select(page, nav(page), '日本語');
  const query = page.getByRole('searchbox', { name:'Search stories' });
  const card = page.locator('.story-list-card[href="/story?chapter=rogue_1"]');
  await expect(card).toContainText('開幕');
  await query.fill('開幕');
  await expect(page).toHaveURL(url => url.searchParams.get('q') === '開幕');
  await card.press('Enter');
  const match = page.locator('.story-chapter-part[data-story-match]');
  await expect(match.locator('.story-episode-sub span[lang="ja"]')).toHaveText('開幕');
  await expect(match.locator('.story-chapter-name')).toHaveAttribute('href','/story/read?chapter=rogue_1&part=0');
  await expect(page.locator('.story-chapter-part')).toHaveCount(5);
  await select(page, chapter(page), 'English');
  await expect(page.locator('.story-chapter-part').first().locator('.story-episode-sub span[lang="en"]')).toHaveText('Opening');
});

test('distinct stage and episode names stay attached to the same Japanese operation', async ({ page }) => {
  await page.goto('/story?view=list&chapter=main_17');
  await select(page, chapter(page), '日本語');
  const stage = page.locator('[data-story-battle="main_17-17"]');
  await expect(stage.locator('span[lang="ja"]')).toHaveText('17-18 · 魂はひっそりと');
  await expect(page.locator('.story-chapter-name[href="/story/read?chapter=main_17&part=19"]')).toHaveText('静寂な魂');
});

test('the site locale cannot select story text, and nested battle selections update the chapter and shelf', async ({ page }) => {
  const requests:string[] = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (/\/titles\/|\/gamedata\/story\/|\/story-reader\/[^/]+\/\d+\.json/.test(path)) requests.push(path);
  });
  await page.route('**/api/site-text*', route => route.fulfill({ json:{ lang:'ja', name:'日本語', version:'test', messages:{} } }));
  await page.route('**/official-story-titles-ja.json', route => route.fulfill({ json:{
    version:1, lang:'ja', groups:{ main_0:{ title:'Site title', sections:[] } },
  } }));
  await page.goto('/story?view=list&chapter=main_0&lang=ja');
  const dialog = page.locator('.story-chapter-dialog');
  const title = dialog.locator(':scope > header h2');
  await expect(title).toHaveText('Site title');
  await expect(language(chapter(page))).toContainText('English');
  expect(requests).toEqual([]);
  await select(page, chapter(page), '한국어');
  await expect(title).toHaveText('암흑 시대·상');
  await expect(dialog.locator('.story-chapter-name').first()).toHaveText('프롤로그 - 상');
  const open = page.locator('[data-story-battle="tr_06"]');
  await open.click();
  const nested = page.locator('[data-battle-transcript="tr_06"]');
  await expect(language(nested)).toContainText('한국어');
  await select(page, nested, '繁體中文');
  await expect(nested.locator('ol')).toHaveAttribute('lang','zh-Hant');
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await expect(language(chapter(page))).toContainText('繁體中文');
  await expect(title).toHaveText('黑暗時代·上');
  await expect(dialog.locator('.story-chapter-name').first()).toHaveText('序章·上');
  await page.keyboard.press('Escape');
  await expect(language(nav(page))).toContainText('繁體中文');
  const card = page.locator('.story-list-card[href="/story?chapter=main_0"]');
  await expect(card).toContainText('黑暗時代·上');
  await expect(page).toHaveURL(url => url.searchParams.get('lang') === 'ja');
  await select(page, nav(page), 'English');
  await expect(card).toContainText('Site title');
  expect(requests.map(path => path.split('/').pop())).toEqual(['kr.json','tw.json']);
});

test('missing Traditional Chinese and corrupt metadata leave the correct English labels and stable links', async ({ page }) => {
  await page.goto('/story?view=list&chapter=act21mini');
  const title = page.locator('.story-chapter-dialog > header h2 span').first();
  const row = page.locator('.story-chapter-part').first();
  await expect(row).toContainText('Soil Sickness');
  const initial = await title.innerText();
  await page.route('**/titles/jp.json', route => route.fulfill({ json:{ version:1, groups:{} } }));
  await select(page, chapter(page), '简体中文');
  await expect(title).toHaveText('丛林症结');
  await select(page, chapter(page), '日本語');
  await expect(title).toHaveText(initial);
  await expect(title).toHaveAttribute('lang', 'en');
  await expect(row).toContainText('Soil Sickness');
  await select(page, chapter(page), '繁體中文');
  await expect(row.locator('.story-episode-sub strong[lang="en"]')).toHaveText('English');
  await expect(page.locator('.story-chapter-part .story-episode-sub strong[lang="en"]')).toHaveCount(7);
  await row.locator('.story-chapter-name').click();
  await expect(page).toHaveURL(/chapter=act21mini&part=0/);
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang','en');
  await expect(page.getByText('Translation unavailable for this section. Showing English.')).toBeVisible();
});

test('a verified title cannot hide an unavailable script or change the operation address', async ({ page }) => {
  await page.goto('/story?view=list&q=1-1');
  await select(page, nav(page), '한국어');
  const card = page.locator('.story-list-card[href="/story?chapter=main_1"]');
  await expect(card).toContainText('1-1 · 절해고도');
  await card.click();
  const row = page.locator('.story-chapter-name').first();
  await expect(row).toHaveText('절해고도');
  await expect(row).toHaveAttribute('href','/story/read?chapter=main_1&part=0');
  await expect(page).toHaveURL(url => url.searchParams.get('chapter') === 'main_1');
  await row.click();
  await expect(page.locator('[data-story-section] bdi')).toHaveText('1-1 · 절해고도');
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang','en');
  await expect(page.getByText('Could not load this language. Showing English.')).toBeVisible();
  await expect(page).toHaveURL(/chapter=main_1&part=0/);
});
