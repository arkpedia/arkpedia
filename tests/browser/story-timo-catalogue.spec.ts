import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { catalogueReader } from '../../lib/story/storyRelease';

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(!catalogueReader, 'The local compiler owns a separate catalogue.');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.addInitScript(theme => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version:1, analytics:false, externalMedia:false, externalMediaChosen:true, savedAt:Date.now(),
    }));
  }, isMobile ? 'light' : 'dark');
  await page.route(/story-audio|\.(mp4|mp3|m4a|ogg|wav)(?:\?|$)/i, route => route.abort());
  const local = process.env.STORY_READER_FIXTURE_DIR;
  if (local) {
    await page.route(/\/story-reader\/(main_7|main_8|main_9|main_10|act21side|act46side)\.json$/, route =>
      route.fulfill({ path:join(local, new URL(route.request().url()).pathname.split('/').pop()!),
        contentType:'application/json', headers:{ 'Access-Control-Allow-Origin':'*' } }));
  }
});

test('alternate story names lead to one readable episode and preserve old links and progress', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('arkpedia.story-progress.v1')) return;
    localStorage.setItem('arkpedia.story-progress.v1', JSON.stringify({ rogue_1:[0,5,6,8,9,91], other:[2] }));
    localStorage.setItem('arkpedia.reader-bookmarks.v1', JSON.stringify([['rogue_1',7,3]]));
  });
  await page.goto('/story?view=list&q=True+Mastermind');
  await page.locator('.story-list-card[href="/story?chapter=rogue_1"]').press('Enter');
  const list = page.locator('.story-chapter-rows');
  await expect(list).toHaveAttribute('aria-busy','false');
  await expect(list.locator('.story-chapter-part')).toHaveCount(5);
  const part = list.locator('[data-story-match]');
  await expect(part).toContainText('True Mastermind');
  await expect(part.locator('.story-chapter-name')).toHaveText('Ridiculous Comedy');
  const total = page.locator('.story-chapter-total > span');
  await expect(total).toHaveText('4 / 5 read');
  const play = page.locator('.story-continue');
  await expect(play).toHaveAttribute('href', '/story/read?chapter=rogue_1&part=2');
  await part.locator('.story-read-check').click();
  await expect(total).toHaveText('5 / 5 read');
  const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.story-progress.v1')!));
  expect(await progress()).toEqual({ rogue_1:[0,2,5,6,8,9,91], other:[2] });
  await page.locator('.story-chapter-total button').click();
  await expect(total).toHaveText('0 / 5 read');
  expect(await progress()).toEqual({ rogue_1:[91], other:[2] });
  await play.click();
  await expect(page.locator('[data-line="3"]')).toBeVisible();
  await page.goto('/story/read?chapter=rogue_1&part=7#line-3');
  await expect(page.locator('[data-line="3"]')).toBeVisible();
  await expect(page).toHaveURL(/part=7#line-3$/);
  const navigation = page.locator('[data-story-section]');
  await expect(navigation).toContainText('Ridiculous Comedy');
  await navigation.getByRole('combobox').click();
  await expect(page.getByRole('option')).toHaveCount(5);
  await page.keyboard.press('Escape');
  await navigation.getByRole('button', { name:'Next', exact:true }).click();
  await expect(page).toHaveURL(/chapter=rogue_1&part=3(?:#.*)?$/);
  await page.goto('/story?view=list&chapter=act17d7');
  await expect(list).toHaveAttribute('aria-busy','false');
  await expect(list.locator('.story-chapter-part')).toHaveCount(4);
  await expect(list.locator('.story-chapter-part').first().locator('[data-story-battle="act17d7_01"]')).toHaveCount(1);
});

test('chapters start on scripts, exclude teaser progress and retain collaboration links without prefetching', async ({ page }) => {
  const requests:string[] = [];
  await page.route('https://arknights.timo.beer/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.route('**/story-reader/limbus_pilgrimage.json', route => route.fulfill({ status:404, json:{} }));
  const host = 'https://arknights.timo.beer/';
  const list = page.locator('.story-chapter-rows');
  const links = list.locator('a.story-chapter-name');
  const play = page.locator('.story-continue');
  await page.addInitScript(() => localStorage.setItem('arkpedia.story-progress.v1', JSON.stringify({ act46side:[0,1] })));
  for (const id of ['main_10', 'act46side']) {
    await page.goto('/story?view=list&chapter=' + id);
    await expect(list).toHaveAttribute('aria-busy','false');
    await expect(list).not.toContainText('Opening video');
    await expect(links.first()).toHaveAttribute('href', '/story/read?chapter=' + id + '&part=1');
    await expect(play).toHaveAttribute('href', '/story/read?chapter=' + id + '&part=' + (id === 'act46side' ? 2 : 1));
  }
  await expect(links).toHaveCount(24);
  await expect(page.getByText('1 / 24 read', { exact:true })).toBeVisible();
  await expect(links.last()).toHaveAttribute('href', '/story/read?chapter=act46side&part=24');
  await page.goto('/story?view=list&chapter=limbus_pilgrimage');
  await expect(list).toHaveAttribute('aria-busy','false');
  await expect(links).toHaveCount(19);
  const pilgrimage = host + 'side/pilgrimage-of-compassion/';
  for (const link of [links.first(),play]) {
    await expect(link).toHaveAccessibleName(/Timo.*reader.*new tab/);
    await expect(link).toHaveAttribute('href', pilgrimage + '8-5-1-before');
  }
  await expect(links.nth(1)).toHaveAttribute('href', pilgrimage + '8-5-1-after');
  await expect(links.last()).toHaveAttribute('href', pilgrimage + '8-5-14');
  expect(requests).toEqual([]);
});

for (const [chapter, query, groups] of [
  ['act1sandbox', 'mantic-1-click', [['main-1-click'], [], [], ['mantic-1-click','trademan-1-click']]],
  ['sandbox_1', 'main2-1-op', [[], ['main1-1-op'], ['main2-1-op'], ['main3-1-op'],
    ['miner-1-op','xbele-1-ed','clking-1-react','cook-1-op']]],
] as const) test('Reclamation field dialogue preserves sparse chapter positions and focus in ' + chapter, async ({ page }) => {
  await page.goto('/story?view=list&q=' + query);
  await page.locator('.story-list-card[href="/story?chapter=' + chapter + '"]').press('Enter');
  const list = page.locator('.story-chapter-rows');
  await expect(list).toHaveAttribute('aria-busy', 'false');
  const rows = list.locator('.story-chapter-part');
  await expect(rows).toHaveCount(groups.length);
  expect(await rows.evaluateAll(articles => articles.map(article =>
    [...article.querySelectorAll('[data-story-route]')].map(button => button.getAttribute('data-story-route'))))).toEqual(groups);
  const match = list.locator('[data-story-match]');
  await expect(match).toHaveAttribute('data-story-route', query);
  await expect(match).toBeInViewport();
  const progress = page.locator('.story-chapter-total > span');
  await expect(progress).toHaveText('0 / ' + groups.length + ' read');
  const saved = () => page.evaluate(() => localStorage.getItem('arkpedia.story-progress.v1'));
  const before = await saved();
  await match.press('Enter');
  const book = page.locator('[data-lore-route="' + query + '"]');
  await expect(book.locator('[data-lore-part]').first()).toBeVisible();
  await expect(book).toHaveAttribute('data-lore-language', 'en');
  await page.keyboard.press('Escape');
  await expect(match).toBeFocused();
  await expect(rows).toHaveCount(groups.length);
  await expect(progress).toHaveText('0 / ' + groups.length + ' read');
  expect(await saved()).toEqual(before);
});

test('JT8-1 keeps the external cutscene between the existing before and after episodes', async ({ page }) => {
  const requests:string[] = [];
  await page.route('https://arknights.timo.beer/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/story?view=list&q=JT8-1');
  await page.locator('.story-list-card[href="/story?chapter=main_8"]').press('Enter');
  const rows = page.locator('.story-chapter-part');
  await expect(rows).toHaveCount(39);
  const link = page.locator('[data-story-cutscene="JT8-1"]');
  await expect(link).toBeVisible();
  await expect(link).toHaveAccessibleName(/Timo.*JT8-1.*cutscene.*new tab/);
  await expect(link).toHaveAttribute('href', 'https://arknights.timo.beer/main/chapter-8/jt8-1-battle');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const before = rows.filter({ has:link });
  await expect(before.locator('.story-chapter-name')).toHaveAttribute('href', '/story/read?chapter=main_8&part=33');
  await expect(rows.filter({ has:page.locator('[href="/story/read?chapter=main_8&part=34"]') })
    .locator('[data-story-cutscene]')).toHaveCount(0);
  await expect(page.locator('[data-story-battle="main_08-15"]')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('a stage search reveals its actual numbered position in a chapter with sparse indices', async ({ page }) => {
  await page.goto('/story?view=list&q=7-18');
  const card = page.locator('.story-list-card[href="/story?chapter=main_7"]');
  await expect(card).toContainText('7-18');
  await card.press('Enter');
  const matched = page.locator('[data-story-match] .story-chapter-name');
  await expect(matched).toHaveAttribute('href', '/story/read?chapter=main_7&part=17');
  await expect(matched).toBeInViewport();
  await expect(page.locator('[data-story-match] .story-episode-external')).toHaveAttribute('href', /#main&main_7&17$/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox', { name:'Search stories' })).toHaveValue('7-18');
});

test('read a previously absent module and return to its exact shelf and dialog', async ({ page }) => {
  const downloads: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.includes('/story-reader-supplement/')) downloads.push(url.pathname.split('/').slice(3).join('/'));
  });
  await page.goto('/story?view=list&category=module&q=uniequip_002_mcnist');
  await page.locator('.story-list-card[href="/story?chapter=uniequip_002_mcnist"]').click();
  const start = page.locator('.story-continue');
  await expect(start).toHaveAttribute('href', '/story/read?chapter=uniequip_002_mcnist&part=0');
  expect([...new Set(downloads)]).toEqual(['uniequip_002_mcnist.json']);
  await start.click();
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  await expect(page.locator('a[href$="/excel/uniequip_table.json"]').first()).toBeAttached();
  expect([...new Set(downloads)]).toEqual(['uniequip_002_mcnist.json', 'uniequip_002_mcnist/0.json']);
  await page.locator('[data-story-back="chapter"]').click();
  await expect(page.locator('[data-story-chapter="uniequip_002_mcnist"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox', { name:'Search stories' })).toHaveValue('uniequip_002_mcnist');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a mixed chapter preserves its existing People links and keeps an external fallback if the supplement fails', async ({ page }) => {
  await page.goto('/story?view=list&chapter=main_9');
  const parts = page.locator('.story-chapter-part');
  const first = parts.first().locator('.story-chapter-name');
  await expect(first).toHaveAttribute('href', '/story/read?chapter=main_9&part=0');
  await expect(first).toHaveText('Recap');
  const second = parts.nth(1);
  await expect(second.locator('.story-chapter-name')).toHaveAttribute('href', '/story/read?chapter=main_9&part=1');
  const person = second.locator('.story-episode-cast a').first();
  await expect(person).toHaveAttribute('href', /^\/story\/people\?person=/);
  const destination = await person.getAttribute('href');
  await page.route('**/story-reader-supplement/*/main_9.json', route => route.fulfill({ status:404 }));
  await page.reload();
  await expect(first).toHaveAttribute('href', /#main&main_9&0$/);
  await expect(second.locator('.story-chapter-name')).toHaveAttribute('href', '/story/read?chapter=main_9&part=1');
  await expect(person).toHaveAttribute('href', destination!);
});

test('a recovered companion choice opens its matching response and reloads at the same line', async ({ page }) => {
  await page.goto('/story/read?chapter=act21side&part=28#line-10');
  const answers = page.locator('[data-reader-choice="10"] [data-answer]');
  await expect(answers).toHaveCount(3);
  await answers.first().click();
  await expect(page.locator('[data-line="12"]')).toBeVisible();
  await expect(page).toHaveURL(/#line-12$/);
  await page.reload();
  await expect(page.locator('[data-line="12"]')).toBeVisible();
});

test('tapping into timed chat keeps its source delay while seeking restores the full line', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  for (const [chapter, part, line, delay] of [
    ['rogue_1_month_team_1', 0, 2, '0.5'], ['act17d7', 2, 4, '2'],
  ] as const) {
    await page.goto('/story/read?chapter=' + chapter + '&part=' + part + '#line-' + (line - 1));
    const seek = page.getByRole('slider', { name:'Jump to line' });
    await expect(seek).toHaveValue(String(line));
    await page.getByRole('button', { name:'Next line', exact:true }).click();
    await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('data-story-dialogue-at', delay);
    await seek.fill(String(line));
    await seek.fill(String(line + 1));
    const text = page.locator('[data-line="' + line + '"]');
    await expect(text).toBeVisible();
    await expect(text).toHaveText(/.{20,}/);
    await expect(page.locator('[data-reader-dialogue]')).not.toHaveAttribute('data-story-dialogue-at', delay);
  }
});
