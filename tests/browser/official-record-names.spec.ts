import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/*
 * Operator, outfit and branch names follow the reader's LANGUAGE (lib/i18n/officialRecordNames.ts):
 * Japanese, Korean and Simplified Chinese read their own client's names from one small file each,
 * fetched only for that language; every other language makes no request and keeps English.
 *
 * The files come from a stub, so the test checks the page and not tonight's import. The names
 * are display only: search, links and the address keep the English name.
 */
const OPERATOR = 'Amiya';
const OUTFIT = 'Newsgirl';
const SKIN_ID = 'char_002_amiya@winter#1';
const BRANCH = 'Core Caster';
const EVENT = "[Side Story] Grani and the Knights' Treasure";
const NAMES = {
  ja: { operator: 'アーミヤ', outfit: '冬の朝の報せ', branch: '中堅術師', event: '騎兵と狩人' },
  ko: { operator: '아미야', outfit: '겨울 아침 소식', branch: '코어 캐스터', event: '기병과 사냥꾼' },
} as const;

const FILE = /\/official-names-([A-Za-z-]+)\.json(?:\?|$)/;

async function open(page: Page, path: string, lang: string) {
  const asked: string[] = [];
  page.on('request', request => { const found = FILE.exec(new URL(request.url()).pathname); if (found) asked.push(found[1]); });
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(url => FILE.test(url.pathname), route => {
    const code = FILE.exec(new URL(route.request().url()).pathname)![1] as keyof typeof NAMES;
    const names = NAMES[code];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      version: 1, lang: code,
      operators: names ? { [OPERATOR]: names.operator } : {},
      outfits: names ? { [SKIN_ID]: names.outfit } : {},
      branches: names ? { [BRANCH]: names.branch } : {},
      events: names ? { [EVENT]: names.event } : {},
      banners: {},
    }) });
  });
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}lang=${lang}`);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  return asked;
}

test('in Japanese the roster card reads the official name, and search and the link keep English', async ({ page }) => {
  // Searched by its English name, which the reader can still type.
  const asked = await open(page, `/operators?q=${OPERATOR}`, 'ja');
  const card = page.locator('.roster-card').filter({ has: page.locator('.op-name', { hasText: NAMES.ja.operator }) });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.op-name')).toHaveAttribute('lang', 'ja');
  await expect(card.locator(`[lang="ja"]`, { hasText: NAMES.ja.branch })).toHaveCount(1);
  await expect(card).toHaveAttribute('href', `/operators/${OPERATOR}`);
  expect([...new Set(asked)]).toEqual(['ja']);
});

test('a page without the regional table names an event by the language\'s file, by the short form it prints', async ({ page }) => {
  // The story list prints "Grani and the Knights' Treasure"; the file keys the event's full name.
  await open(page, '/story?view=list&q=Grani', 'ja');
  const title = page.locator('.story-list-title', { hasText: NAMES.ja.event });
  await expect(title).toHaveCount(1);
  await expect(page.locator('.story-list-title', { hasText: 'Grani and the Knights' })).toHaveCount(0);
  await expect(page).toHaveURL(/q=Grani/);
});

test('in Korean the operator page reads its official name and branch, and keeps its English title', async ({ page }) => {
  await open(page, `/operators/${OPERATOR}`, 'ko');
  await expect(page.locator('h1')).toHaveText(NAMES.ko.operator);
  await expect(page.locator('h1 [lang="ko"]')).toHaveCount(1);
  await expect(page.locator(`span[lang="ko"]`, { hasText: NAMES.ko.branch })).toHaveCount(1);
  await expect(page).toHaveTitle(new RegExp(OPERATOR));
  expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(`/operators/${OPERATOR}`);
});

test('in Japanese an outfit card and its dialog read the official names', async ({ page }) => {
  await open(page, `/skins?q=${OUTFIT}`, 'ja');
  const card = page.locator('.skin-card').filter({ has: page.locator('.skin-card-name', { hasText: NAMES.ja.outfit }) });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.skin-card-operator')).toHaveText(NAMES.ja.operator);
  await expect(card.locator('.skin-card-name')).toHaveAttribute('lang', 'ja');
  await card.click();
  const dialog = page.locator('dialog.skin-modal');
  await expect(dialog.locator('h2 [lang="ja"]')).toHaveText(NAMES.ja.outfit);
  // The address still names the outfit in English (written after a short batch, useSkinGalleryState).
  await expect.poll(() => new URL(page.url()).searchParams.get('skin')).toBe(OUTFIT);
});

test('in Japanese a tier list tile and preview use the official name and keep the operator ID and link', async ({ page }) => {
  await open(page, '/polls/tier-list', 'ja');
  const icon = (name: string) => page.getByRole('button', { name, exact: true }).and(page.locator('[data-kind="icons"]'));
  const tile = icon(NAMES.ja.operator);
  await expect(tile).toHaveCount(1);
  await expect(tile).toHaveAttribute('data-item', 'op:char_002_amiya');
  await expect(tile).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(tile).toHaveAttribute('title', NAMES.ja.operator);
  await expect(icon(OPERATOR)).toHaveCount(0);
  await tile.click();
  const preview = page.getByRole('dialog', { name: NAMES.ja.operator, exact: true });
  await expect(preview.locator('h2[lang="ja"]')).toHaveText(NAMES.ja.operator);
  await expect(preview.locator('.gacha-preview-link')).toHaveAttribute('href', `/operators/${OPERATOR}`);
  await page.keyboard.press('Escape');
  await expect(tile).toBeFocused();
});

test('English and a language with no official client fetch no names and keep English', async ({ page }) => {
  for (const lang of ['en', 'zh-TW', 'fr']) {
    const asked = await open(page, `/operators/${OPERATOR}`, lang);
    await expect(page.locator('h1')).toHaveText(OPERATOR);
    await expect(page.locator('span', { hasText: BRANCH }).first()).toBeVisible();
    expect(asked, lang).toEqual([]);
  }
});

test('the home community line names the current event, operator and outfit officially', async ({ page }) => {
  // A real event both Global and JP hold (event-official-names.spec.ts), and three current
  // videos naming it, the operator and the outfit. Its English label is shortened, so only the
  // record the subject carries can find the official name.
  const EVENT = '[Celebration] Critical Phase Transition';
  const now = Date.now();
  const until = now + 5 * 86_400_000;
  const video = (videoId: string, title: string, channelLabel: string) => ({ videoId, title, channelLabel,
    publishedAt: new Date(now - 3_600_000).toISOString(), thumbnail: '/arkpedia-logo.webp', url: `https://www.youtube.com/watch?v=${videoId}`, isLivestream: false, liveStatus: 'none' });
  const table = JSON.parse(readFileSync('data/regional-schedules.json', 'utf8')) as { servers: Record<string, { events: Record<string, { localName?: string }> }> };
  const jpEvent = table.servers.jp.events[EVENT]?.localName?.trim();
  expect(jpEvent, 'the bundled table still names this event on JP').toBeTruthy();
  await page.route('**/api/twitch-streams', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ streams: [] }) }));
  await page.route(url => url.pathname === '/', async route => {
    const html = await (await route.fetch()).text();
    const body = html.replace(/(<script id="__NEXT_DATA__" type="application\/json"[^>]*>)([\s\S]*?)(<\/script>)/, (_, open: string, json: string, close: string) => {
      const data = JSON.parse(json);
      const props = data.props.pageProps;
      props.featuredVideos = [
        video('aaaaaaaaaaa', 'Arknights Critical Phase Transition guide', 'Channel A'),
        video('bbbbbbbbbbb', `Arknights ${OPERATOR} analysis`, 'Channel B'),
        video('ccccccccccc', `Arknights ${OUTFIT} skin showcase`, 'Channel C'),
      ];
      props.videoContext = {
        events: [{ name: 'Critical Phase Transition', key: EVENT, aliases: ['Critical Phase Transition'], until }],
        operators: [{ name: OPERATOR, aliases: [OPERATOR], until }],
        skins: [{ name: `${OPERATOR} · ${OUTFIT}`, key: SKIN_ID, model: OPERATOR, aliases: [OUTFIT], until }],
      };
      // The page carries only today's rows of the regional table; give it this event's.
      const regional = props.__contentTables['regional-schedules'];
      for (const server of ['en', 'jp']) regional.servers[server].events[EVENT] = table.servers[server].events[EVENT];
      return open + JSON.stringify(data).replace(/</g, '\\u003c') + close;
    });
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  await open(page, '/', 'ja');
  // The reason lines (the video titles above them are the creators' own and stay as written).
  const reason = (start: string) => page.locator('.front-community-panel .front-community-item p.hint').filter({ hasText: new RegExp(`^${start}`) });
  await expect(reason('開催中のイベント')).toHaveText(`開催中のイベント · ${jpEvent}`);
  await expect(reason('現在入手可能')).toHaveText(`現在入手可能 · ${NAMES.ja.operator}`);
  await expect(reason('販売中のコーデ')).toHaveText(`販売中のコーデ · ${NAMES.ja.operator} · ${NAMES.ja.outfit}`);
});
