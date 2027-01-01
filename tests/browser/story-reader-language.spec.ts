import { expect, test, type Page, type Route } from '@playwright/test';
import pin from '../../config/story-catalogue-supplement.json';
import { companionTextUrl } from '../../lib/story/companionText';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { storyTimingFixture } from './storyTimingFixture';

const url = '/story/read?chapter=main_0&part=0#line-0';
const source = 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/40b8daff438a09f3b560b807a8b1c69f16545fda/';
const path = '/gamedata/story/obt/guide/beg/0_welcome_to_guide.txt';
const settings = (page:Page) => page.getByRole('dialog', { name:'Reading settings' });
const open = (page:Page) => page.getByRole('button', { name:'Reading settings' }).click();
const line = (page:Page, row:number) => page.locator('[data-reader-dialogue] [data-line="' + row + '"]');

function sample(speaker:string, greeting:string, left:string, right:string) {
  return [
    `[name="${speaker}"]${greeting}`,
    `[multiline(name="${speaker}",delay=0.04,end=true)]𠮷野🌻か\u3099、${'道'.repeat(40)}。`,
    `[Decision(options="${left};${right}",values="1;2")]`,
    '[Predicate(references="1")]',
    `[name="${speaker}"]${left}`,
    '[Predicate(references="2")]',
    `[name="${speaker}"]${right}`,
    '[Predicate]',
    '…',
  ].join('\n');
}

const jp = sample('案内人', '朝です、{@nickname}。', '東へ', '西へ');
const kr = sample('안내원', '안녕하세요.', '동쪽', '서쪽');
const cn = sample('向导', '你好。', '向东', '向西');
const tw = sample('嚮導', '你好。', '向東', '向西');

function reply(route:Route, body:string) {
  return route.fulfill({ status:200, contentType:'text/plain; charset=utf-8', headers:{ 'Access-Control-Allow-Origin':'*' }, body });
}

async function select(page:Page, label:string) {
  await settings(page).getByRole('combobox', { name:'Story language' }).click();
  await page.getByRole('option', { name:label, exact:true }).click();
}

test.beforeEach(async ({ page }) => {
  await storyTimingFixture(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { configurable:true, value:undefined }));
  const rows = parseNativeStory(sample('Guide', 'Good morning.', 'East', 'West'));
  for (const row of rows) if (row.speaker) row.person = 'char_002_amiya';
  await page.route('**/story-reader/main_0/0.json', route => route.fulfill({
    json:rows, headers:{ 'Access-Control-Allow-Origin':'*' },
  }));
  // No regional request in this suite may leave the browser.
  await page.route('https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/**', route => route.abort());
});

test('changing only story text preserves the chosen path, cast, profile, log and public address', async ({ page }) => {
  const requested:string[] = [];
  await page.route(source + '*' + path, route => {
    const language = route.request().url().slice(source.length, source.length + 2);
    requested.push(language);
    return reply(route, { jp, kr, cn, tw }[language] ?? '');
  });
  await page.goto(url);
  await expect(line(page, 0)).toHaveText('Good morning.');
  expect(requested).toEqual([]);
  await open(page);
  await select(page, '日本語');
  await settings(page).getByRole('textbox', { name:'Doctor name' }).fill('Ren');
  await expect(line(page, 0)).toHaveText('朝です、Ren。');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang', 'ja');
  const profile = page.locator('[data-reader-dialogue] a');
  await expect(profile).toHaveText('案内人');
  await expect(profile).toHaveAttribute('href', '/story/people?person=char_002_amiya');
  await expect(page.locator('a[href*="raw.githubusercontent.com"]')).toHaveAttribute('href', source + 'jp' + path);
  await page.getByRole('button', { name:'Bookmark this line', exact:true }).click();
  await page.getByRole('button', { name:'Reader bookmarks' }).click();
  const saved = page.getByRole('dialog', { name:'Reader bookmarks' });
  await expect(saved.locator('a span[lang="ja"]')).toContainText('朝です、Ren。');
  await page.keyboard.press('Escape');
  await page.getByRole('slider', { name:'Jump to line' }).fill('3');
  await page.locator('[data-answer="1"]').click();
  await expect(line(page, 6)).toHaveText('西へ');
  for (const [label, tag, text] of [['한국어','ko','서쪽'], ['简体中文','zh-Hans','向西'], ['繁體中文','zh-Hant','向西']]) {
    await open(page);
    await select(page, label);
    await expect(line(page, 6)).toHaveText(text);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang', tag);
    await expect(profile).toHaveAttribute('href', '/story/people?person=char_002_amiya');
    await expect(page).toHaveURL(/#line-6$/);
  }
  expect(requested).toEqual(['jp','kr','cn','tw']);
  await page.reload();
  await expect(line(page, 6)).toHaveText('向西');
  await page.getByRole('button', { name:'Reader bookmarks' }).click();
  await expect(saved.locator('a span[lang="zh-Hant"]')).toContainText('你好。');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name:'Dialogue log' }).click();
  const dialog = page.getByRole('dialog', { name:'Dialogue log' });
  await expect(dialog.locator('ol')).toHaveAttribute('lang', 'zh-Hant');
  await dialog.getByRole('searchbox').fill('向西');
  await expect(dialog.locator('li')).toHaveCount(2);
  await expect(dialog.locator('ol')).not.toContainText('向東');
  await dialog.getByRole('searchbox').press('Escape');
  await expect(dialog.getByRole('searchbox')).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name:'Script', exact:true }).click();
  await expect(page.locator('[data-reader-transcript]')).toHaveAttribute('lang', 'zh-Hant');
  await expect(page.locator('#line-6')).toContainText('向西');
  await open(page);
  await settings(page).getByRole('button', { name:'Reset reading settings' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#line-6')).toContainText('West');
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_LANGUAGE_KEY)).toBeNull();
});

test('retry handles a failed text request, malformed and unavailable sections stay explicitly English', async ({ page }) => {
  let attempts = 0;
  await page.route(source + 'jp' + path, route => ++attempts === 1 ? route.abort() : reply(route, jp));
  await page.route(source + 'tw' + path, route => reply(route, 'Too short'));
  await page.goto(url);
  await expect(line(page, 0)).toHaveText('Good morning.');
  await open(page);
  await select(page, '日本語');
  await expect(settings(page).getByRole('status')).toContainText('Showing English');
  await expect(line(page, 0)).toHaveText('Good morning.');
  await settings(page).getByRole('button', { name:'Retry' }).click();
  await expect(line(page, 0)).toHaveText('朝です、ドクター。');
  await select(page, '繁體中文');
  await expect(settings(page).getByRole('status')).toContainText('Translation unavailable');
  await expect(line(page, 0)).toHaveText('Good morning.');
  const requests:string[] = [];
  page.on('request', request => { if (request.url().startsWith(source)) requests.push(request.url()); });
  await page.goto('/story/read?chapter=act21mini&part=0#line-0');
  await expect(page.locator('[data-line="0"]')).toBeAttached();
  await open(page);
  await expect(settings(page).getByRole('status')).toContainText('Translation unavailable');
  expect(requests).toEqual([]);
  await select(page, 'English');
  await expect(settings(page).getByRole('status')).toHaveCount(0);
});

test('a delayed language choice cannot overwrite the newer language or expose the reader URL', async ({ page }) => {
  let resolve!:()=>void;
  const held = new Promise<void>(done => { resolve = done; });
  await page.route(source + 'jp' + path, async route => { await held; await reply(route, jp); });
  await page.route(source + 'kr' + path, route => reply(route, kr));
  await page.goto(url);
  await expect(line(page, 0)).toBeVisible();
  await open(page);
  const pending = page.waitForRequest(source + 'jp' + path);
  await select(page, '日本語');
  const request = await pending;
  expect(await request.headerValue('referer')).toBeNull();
  await expect(settings(page).getByRole('status')).toContainText('Loading story text');
  await select(page, '한국어');
  await expect(line(page, 0)).toHaveText('안녕하세요.');
  resolve();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang', 'ko');
  await expect(line(page, 0)).toHaveText('안녕하세요.');
});

test('an unspaced regional paragraph reveals intact characters and Auto gives time to read them', async ({ page }) => {
  await page.route(source + 'jp' + path, route => reply(route, jp));
  await page.goto(url);
  await expect(line(page, 0)).toBeVisible();
  await open(page);
  await select(page, '日本語');
  await expect(line(page, 0)).toContainText('朝です');
  await page.keyboard.press('Escape');
  await page.clock.install({ time:new Date('2026-12-30T10:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T10:00:01Z'));
  await page.keyboard.press('a');
  await page.clock.runFor(1800);
  const words = line(page, 1).locator('[data-story-word]');
  await expect(words).toHaveCount(46);
  await expect(words.nth(0)).toHaveText('𠮷');
  await expect(words.nth(2)).toHaveText('🌻');
  await expect(words.nth(3)).toHaveText('か\u3099');
  await page.clock.runFor(3800);
  await expect(line(page, 1)).toBeAttached();
  await page.clock.runFor(2800);
  await expect(page.locator('[data-answer="0"]')).toHaveText('1東へ');
  await expect(page.getByRole('button', { name:'Start auto-play' })).toBeDisabled();
});

test('a held translation cannot advance in English, even via the Auto shortcut', async ({ page }) => {
  let release!:()=>void;
  const held = new Promise<void>(done => { release = done; });
  await page.route(source + 'jp' + path, async route => { await held; await reply(route, jp); });
  await page.addInitScript(key => localStorage.setItem(key, 'jp'), STORY_LANGUAGE_KEY);
  const requested = page.waitForRequest(source + 'jp' + path);
  await page.goto(url);
  await requested;
  const auto = page.getByRole('button', { name:'Start auto-play' });
  try {
    await expect(line(page, 0)).toHaveText('Good morning.');
    await expect(auto).toBeDisabled();
    await page.keyboard.press('a');
    await expect(auto).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/#line-0$/);
  } finally { release(); }
  await expect(line(page, 0)).toHaveText('朝です、ドクター。');
  await expect(auto).toBeEnabled();
  await expect(auto).toHaveAttribute('aria-pressed', 'false');
});

test('a saved choice shows only its selected reply after switching the edition', async ({ page }) => {
  await page.route(source + 'jp' + path, route => reply(route, jp));
  await page.goto(url.replace('#line-0', '#line-2'));
  await page.locator('[data-answer="1"]').click();
  await expect(line(page, 6)).toHaveText('West');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-answer="1"]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name:'Bookmark this line', exact:true }).click();
  await open(page);
  await select(page, '日本語');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-answer="1"]')).toContainText('西へ');
  await page.getByRole('button', { name:'Reader bookmarks' }).click();
  const saved = page.getByRole('dialog', { name:'Reader bookmarks' });
  await expect(saved.locator('a span[lang="ja"]')).toHaveText('西へ');
  await expect(saved).not.toContainText('東へ');
});

test('archived TW sections load in place, while missing modules stay explicitly English', async ({ page }) => {
  const id = 'uniequip_002_ling';
  const bucket = companionTextUrl(id, 0, 'jp');
  test.skip(!bucket, 'Supplemental stories are excluded from this local catalogue.');
  const reads:string[] = [];
  page.on('request', request => {
    const target = new URL(request.url());
    if ((target.hostname === 'raw.githubusercontent.com' && /\.(txt|json)$/.test(target.pathname)) ||
      /\/(jp|tw)\/\d+\.json$/.test(target.pathname)) reads.push(target.pathname);
  });
  await page.goto('/story/read?chapter=' + id + '&part=0#line-2');
  await expect(line(page, 2)).toBeVisible();
  const original = await line(page, 2).innerText();
  expect(reads).toEqual([]);
  await open(page);
  await select(page, '日本語');
  await expect(settings(page).getByRole('status')).toContainText('Saved lines are approximate');
  await page.keyboard.press('Escape');
  await expect(line(page, 2)).not.toHaveText(original);
  await expect(line(page, 2)).toHaveText(/[\p{Script=Han}\p{Script=Hiragana}]/u);
  await expect(page).toHaveURL(/#line-2$/);
  await expect(page.locator('a[href*="raw.githubusercontent.com"]')).toHaveAttribute('href', /\/jp\/gamedata\/excel\/uniequip_table\.json$/);
  await page.goto('/story/read?chapter=act13mini&part=0#line-0');
  await expect(line(page, 0)).toHaveText(/[\p{Script=Hiragana}]/u);
  await expect(page.locator('a[href*="raw.githubusercontent.com"]')).toHaveAttribute('href',
    /\/gamedata\/ja_JP\/story\/activities\/act13mini\/level_act13mini_st01\.txt$/);
  await open(page);
  await select(page, '繁體中文');
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang', 'zh-Hant');
  await expect(settings(page).getByRole('status')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('a[href*="raw.githubusercontent.com"]')).toHaveAttribute('href',
    'https://raw.githubusercontent.com/aelurum/ArknightsGameData/' + pin.archiveTaiwanRevision +
    '/zh_TW/gamedata/story/activities/act13mini/level_act13mini_st01.txt');
  await expect(line(page, 0)).toHaveText(/\p{Script=Han}/u);
  await expect(page).toHaveURL(/#line-0$/);
  await page.goto('/story/read?chapter=uniequip_002_mcnist&part=0#line-0');
  await expect(line(page, 0)).toBeVisible();
  await open(page);
  await expect(settings(page).getByRole('status')).toContainText('Showing English');
  await page.keyboard.press('Escape');
  await expect(line(page, 0)).toHaveText(/[A-Za-z]{3,}/);
  await expect(page).toHaveURL(/#line-0$/);
  expect(reads).toEqual([bucket, companionTextUrl('act13mini', 0, 'jp'), companionTextUrl('act13mini', 0, 'tw')]);
});

test('retired English scripts expose all four verified translations on the canonical line', async ({ page }) => {
  test.skip(!companionTextUrl('act17d1', 0, 'jp'), 'Supplemental stories are excluded from this local catalogue.');
  const copied:string[] = [];
  await page.route('https://raw.githubusercontent.com/**', route => {
    const url = new URL(route.request().url());
    if (/\.(txt|json)$/.test(url.pathname)) copied.push(url.pathname);
    return route.abort();
  });
  await page.goto('/story/read?chapter=act17d1&part=0#line-3');
  const current = line(page, 3);
  await expect(current).toBeVisible();
  const original = await current.innerText();
  for (const [label, locale, script] of [['日本語','ja_JP',/[\p{Script=Han}\p{Script=Hiragana}]/u],
    ['한국어','ko_KR',/\p{Script=Hangul}/u], ['简体中文','zh_CN',/\p{Script=Han}/u],
    ['繁體中文','tw',/\p{Script=Han}/u]] as const) {
    await open(page);
    await select(page, label);
    await page.keyboard.press('Escape');
    await expect(current).toHaveText(script);
    await expect(page).toHaveURL(/#line-3$/);
    await expect(page.locator('a[href*="raw.githubusercontent.com"]')).toHaveAttribute('href',
      new RegExp('/' + locale + '/gamedata/story/activities/act17d1/level_act17d1_entry\\.txt$'));
  }
  await open(page);
  await select(page, 'English');
  await page.keyboard.press('Escape');
  await expect(current).toHaveText(original);
  expect(copied).toEqual([]);
});

test('a companion decision retains its chosen branch across language changes', async ({ page }) => {
  test.skip(!companionTextUrl('act21side', 28, 'jp'), 'Supplemental stories are excluded from this local catalogue.');
  await page.goto('/story/read?chapter=act21side&part=28#line-10');
  const choices = page.locator('[data-answer]');
  await expect(choices).toHaveCount(3);
  const original = await choices.allTextContents();
  await open(page);
  await select(page, '日本語');
  await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang', 'ja');
  await page.keyboard.press('Escape');
  await expect(choices).toHaveCount(3);
  expect(await choices.allTextContents()).not.toEqual(original);
  await choices.nth(1).click();
  await expect(page).not.toHaveURL(/#line-10$/);
  const selected = page.url();
  await open(page);
  await select(page, 'English');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(selected);
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/#line-10$/);
  await expect(choices.nth(1)).toHaveAttribute('aria-pressed', 'true');
});
