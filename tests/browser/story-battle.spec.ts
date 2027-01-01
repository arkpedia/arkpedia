import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { catalogueReader } from '../../lib/story/storyRelease';
import { STORY_LANGUAGE_KEY } from '../../lib/story/storyLanguages';

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(!catalogueReader, 'The local compiler owns a separate catalogue.');
  await page.emulateMedia({ reducedMotion:'reduce', colorScheme:isMobile ? 'light' : 'dark' });
  await page.addInitScript(theme => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version:1, analytics:false, externalMedia:false, externalMediaChosen:true, savedAt:Date.now(),
    }));
  }, isMobile ? 'light' : 'dark');
  await page.route(/story-audio|\.(mp4|mp3|m4a|ogg|wav)(?:\?|$)/i, route => route.abort());
  const local = process.env.STORY_READER_FIXTURE_DIR;
  if (local) await page.route(/\/story-reader\/(main_0|main_7|main_14|main_17|act33side|act38side|act49side)\.json$/, route =>
    route.fulfill({ path:join(local, new URL(route.request().url()).pathname.split('/').pop()!),
      contentType:'application/json', headers:{ 'Access-Control-Allow-Origin':'*' } }));
});

test('a stage-only search finds named and system dialogue on demand and returns to the same focus and query', async ({ page }) => {
  const requests:string[] = [];
  page.on('request', req => { if (req.url().includes('/battle/')) requests.push(new URL(req.url()).pathname); });
  await page.goto('/story?view=list&q=S7-1');
  const card = page.locator('.story-list-card[href="/story?chapter=main_7"]');
  await expect(card).toContainText('S7-1');
  await card.press('Enter');
  const open = page.locator('[data-story-battle="sub_07-1-1"]');
  await expect(open).toHaveAttribute('data-story-match', 'true');
  await expect(open).toBeInViewport();
  await expect(page.locator('.story-chapter-part')).toHaveCount(20);
  expect(requests).toHaveLength(0);
  await expect(page).toHaveURL(url => url.searchParams.get('chapter') === 'main_7' && url.searchParams.get('q') === 'S7-1');
  const url = page.url();
  await open.press('Enter');
  const body = page.locator('[data-battle-transcript="sub_07-1-1"]');
  const rows = body.locator('ol > li');
  await expect(rows).toHaveCount(6);
  await expect(rows.first().locator('strong')).toHaveText('12F');
  await expect(rows.nth(2).locator('strong')).toHaveCount(0);
  await expect(rows.nth(2)).toContainText('Interference Mines');
  await expect(body.locator('a, audio, video')).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatch(/^\/story-reader-supplement\/[a-f0-9]{40}\/battle\/en\/\d+\.json$/);
  await page.keyboard.press('Escape');
  await expect(body).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect(open).toBeInViewport();
  expect(page.url()).toBe(url);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox', { name:'Search stories' })).toHaveValue('S7-1');
});

test('a regional stage name finds the correct transcript and follows the selected edition without extra requests', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, 'tw'), STORY_LANGUAGE_KEY);
  const requests:string[] = [];
  page.on('request', req => { if (req.url().includes('/battle/')) requests.push(new URL(req.url()).pathname); });
  await page.goto('/story?view=list&q=' + encodeURIComponent('埋伏-1'));
  const card = page.locator('.story-list-card[href="/story?chapter=main_7"]');
  await expect(card).toContainText('S7-1 · 埋伏-1');
  await card.press('Enter');
  await expect(page.locator('.story-chapter-rows')).toHaveAttribute('aria-busy','false');
  const open = page.locator('[data-story-battle="sub_07-1-1"]');
  await expect(open).toHaveAttribute('data-story-match','true');
  await expect(open.locator('span[lang="zh-Hant"]')).toHaveText('S7-1 · 埋伏-1');
  expect(requests).toHaveLength(0);
  await open.press('Enter');
  const body = page.locator('[data-battle-transcript="sub_07-1-1"]');
  await expect(body.locator('ol[lang="zh-Hant"] > li')).toHaveCount(6);
  for (const [label, tag, name] of [
    ['日本語','ja','潜伏-1'], ['한국어','ko','매복-1'], ['简体中文','zh-Hans','埋伏-1'], ['English','en','Ambush-1'],
  ]) {
    await body.getByRole('combobox', { name:'Story language' }).click();
    await page.getByRole('option', { name:label, exact:true }).click();
    await expect(body.locator('ol')).toHaveAttribute('lang', tag);
    await expect(body.locator('xpath=ancestor::dialog[1]').locator('header h2')).toHaveText('S7-1 · ' + name);
  }
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await expect(open.locator('span[lang="en"]')).toHaveText('S7-1 · Ambush-1');
  await expect(page.locator('.story-chapter-total > span')).toHaveText('0 / 20 read');
  expect(requests.map(name => name.split('/').at(-2))).toEqual(['tw','jp','kr','cn','en']);
});

test('BW-S-1 follows Chill Out without a seventh slot and loads each Chinese transcript independently', async ({ page }) => {
  const requests:string[] = [];
  page.on('request', req => { if (req.url().includes('/battle/')) requests.push(new URL(req.url()).pathname); });
  await page.goto('/story?view=list&q=BW-S-1');
  await page.locator('.story-list-card[href="/story?chapter=act13mini"]').press('Enter');
  await expect(page.locator('.story-chapter-rows')).toHaveAttribute('aria-busy','false');
  const parts = page.locator('.story-chapter-part');
  await expect(parts).toHaveCount(6);
  await expect(parts.last()).toContainText('Chill Out');
  const trigger = parts.last().locator('[data-story-battle="act13mini_s01"]');
  await expect(trigger).toHaveAttribute('data-story-match', 'true');
  await trigger.press('Enter');
  const body = page.locator('[data-battle-transcript="act13mini_s01"]');
  await expect(body.locator('ol > li strong')).toHaveText(['Luo Xiaohei','Ink Spirit','Dusk','Luo Xiaohei','Dusk']);
  await expect(body.locator('a, audio, video')).toHaveCount(0);
  const language = body.getByRole('combobox', { name:'Story language' });
  await language.click();
  await page.getByRole('option', { name:'简体中文' }).click();
  await expect(body.locator('ol[lang="zh-Hans"] > li strong')).toHaveText(['罗小黑','墨魉','夕','罗小黑','夕']);
  await language.click();
  await page.getByRole('option', { name:'繁體中文' }).click();
  await expect(body.locator('ol[lang="zh-Hant"] > li strong')).toHaveText(['羅小黑','墨魎','夕','羅小黑','夕']);
  await expect(body.locator('ol > li').first()).toContainText('小傢伙');
  await expect(body.getByRole('status')).toHaveCount(0);
  await expect(body.getByRole('button', { name:'Retry' })).toHaveCount(0);
  expect(requests.map(name => name.split('/').at(-2))).toEqual(['en','cn','tw']);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('.story-chapter-total > span')).toHaveText('0 / 6 read');
});

test('TR-6 includes its final four lines, switches local language and falls back to an intact transcript', async ({ page }) => {
  await page.goto('/story?view=list&chapter=main_0');
  const open = page.locator('[data-story-battle="tr_06"]');
  await open.click();
  const body = page.locator('[data-battle-transcript="tr_06"]');
  await expect(body.locator('ol > li')).toHaveCount(13);
  await expect(body.locator('ol > li').last()).toContainText('Yes. Jessica, make sure');
  const language = body.getByRole('combobox', { name:'Story language' });
  await language.click();
  await page.getByRole('option', { name:'日本語' }).click();
  await expect(body.locator('ol[lang="ja"] > li')).toHaveCount(13);
  await expect(body.locator('ol')).not.toContainText('Yes. Jessica, make sure');
  await page.route('**/battle/kr/*.json', route => route.fulfill({ json:{ version:1, stages:{} } }));
  await language.click();
  await page.getByRole('option', { name:'한국어' }).click();
  await expect(body.getByRole('status')).toContainText('Showing English');
  await expect(body.locator('ol[lang="en"] > li')).toHaveCount(13);
  await expect(body.locator('ol > li').last()).toContainText('Yes. Jessica, make sure');
  await body.locator('xpath=ancestor::dialog[1]').locator('header button').first().click();
  await expect(open).toBeFocused();
});

test('the AMa-10 terminal preserves selected replies across a return and leaves episode progress alone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia.reader-doctor.local.v1', 'Kite'));
  await page.goto('/story?view=list&chapter=main_17');
  const open = page.locator('[data-story-battle="main_17-17"]');
  const progress = page.locator('.story-chapter-total > span');
  await expect(open).toBeVisible();
  await expect(progress).toHaveText('0 / 24 read');
  const pageState = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => /story|reader/i.test(key)).sort());
  const initial = await pageState();
  await open.click();
  const body = page.locator('[data-battle-transcript="main_17-17"]');
  await expect(body.locator('fieldset')).toHaveCount(13);
  await expect(body.locator('[data-battle-answer]')).toHaveCount(18);
  await expect(body).toContainText('Dr. Kite');
  const options = body.locator('fieldset').first().locator('button');
  await options.nth(1).click();
  await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(options.first()).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => body.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await open.click();
  await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  expect(await pageState()).toEqual(initial);
  await expect(progress).toHaveText('0 / 24 read');
  await expect(page.locator('[data-story-battle="main_17-16"]')).toHaveCount(0);
});

test('14-11 keeps the two named speaker groups between the original before and after positions', async ({ page }) => {
  await page.goto('/story?view=list&chapter=main_14');
  const open = page.locator('[data-story-battle="main_14-10"]');
  await expect(open).toContainText('14-11');
  const row = page.locator('.story-chapter-row').filter({ has:open });
  const episodes = row.locator('.story-chapter-name');
  await expect(episodes.first()).toHaveAttribute('href', /chapter=main_14&part=20$/);
  await expect(episodes.last()).toHaveAttribute('href', /chapter=main_14&part=22$/);
  await open.click();
  const body = page.locator('[data-battle-transcript="main_14-10"]');
  await expect(body.locator('ol strong')).toHaveText(['Logos', /^Nezzsalem/, /^Nezzsalem/, /^Nezzsalem/]);
  await body.getByRole('combobox', { name:'Story language' }).click();
  await page.getByRole('option', { name:'简体中文' }).click();
  await expect(body.locator('ol[lang="zh-Hans"] strong')).toHaveCount(4);
  await expect(body.locator('ol strong').first()).toHaveText('逻各斯');
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
});

test('BB-9 and TA-11 include the named operation speeches in their checked order', async ({ page }) => {
  await page.goto('/story?view=list&chapter=act33side');
  await page.locator('[data-story-battle="act33side_09"]').click();
  const babel = page.locator('[data-battle-transcript="act33side_09"] ol li');
  await expect(babel).toHaveCount(17);
  await expect(babel.nth(13)).toContainText('I thought we would have more time');
  await expect(babel.nth(15)).toContainText('But the truth is too cruel');
  await expect(babel.nth(16)).toContainText('Goodbye, Amiya');
  await page.keyboard.press('Escape');
  await page.goto('/story?view=list&chapter=act49side');
  await page.locator('[data-story-battle="act49side_11"]').click();
  const cycle = page.locator('[data-battle-transcript="act49side_11"] ol li');
  await expect(cycle).toHaveCount(25);
  await expect(cycle.first().locator('strong')).toHaveText('Sui');
  await expect(cycle.last().locator('strong')).toHaveText('Wang');
});

test('failed English text can be retried without leaving the chapter', async ({ page }) => {
  await page.route('**/battle/en/*.json', route => route.fulfill({ status:404 }), { times:1 });
  await page.goto('/story?view=list&chapter=act38side');
  await page.locator('[data-story-battle="act38side_10"]').click();
  const body = page.locator('[data-battle-transcript="act38side_10"]');
  await expect(body.getByRole('status')).toContainText('could not be loaded');
  await body.getByRole('button', { name:'Retry' }).click();
  await expect(body.locator('ol > li')).toHaveCount(7);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-story-chapter="act38side"]')).toBeVisible();
});
