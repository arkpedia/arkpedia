import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { unpackPageProps } from '../../lib/content/pageRows';
import type { StoryStats } from '../../lib/story/nativeStory';
import { restoreStoryProps } from '../../lib/story/storyPageData';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { catalogueReader } from '../../lib/story/storyRelease';
import stageContents from '../../data/stages-content.json';
import supplement from '../../config/story-supplement.json';
import type { Section, SectionTag } from '../../lib/story/storyChapters';
import review from '../../scripts/tests/fixtures/story-monster-hunter.json';

const title = 'Thunder in the Azure Dream';
const reader = 'https://arknights.timo.beer/story.html#side&act50side&';
const tags: Record<string, SectionTag> = { 'Before Operation': 'before', 'After Operation': 'after' };
const sections = review.act50side.infoUnlockDatas.map((row, index): Section =>
  [index, row.storyCode, row.storyName, tags[row.avgTag] ?? '']);

for (const theme of ['dark', 'light']) test(`Thunder retains every Timo link without native metadata (${theme})`, async ({ page }) => {
  await page.addInitScript(({ theme, key }) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem(key, JSON.stringify({ native_act50side: [1] }));
  }, { theme, key: STORY_PROGRESS_KEY });

  await page.route('**/story-reader/act50side.json*', route => route.fulfill({ status: 404 }));
  // Exercise the current chapter alongside a stale fallback row from an older release.
  await page.route(/\/story\?/, async route => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    const html = await response.text();
    const match = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html)!;
    const data = JSON.parse(match[1]);
    const props = restoreStoryProps(unpackPageProps(data.props.pageProps));
    data.props.pageProps = props;
    props.chapters = { ...props.chapters, act50side: sections };
    props.library = [
      ...props.library!.filter(entry => !['act50side', 'native_act50side'].includes(entry.id)),
      { id: 'act50side', title, category: 'side', url: reader + '0' },
      { id: 'native_act50side', title, category: 'side', url: '/story/read?chapter=act50side' },
    ];
    await route.fulfill({ response, body: html.replace(match[1], JSON.stringify(data).replace(/</g, '\\u003c')) });
  });

  await page.goto(`/story?view=list&q=${encodeURIComponent(title)}`);
  const card = page.getByRole('link', { name: new RegExp(title) });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Unread');
  await card.press('Enter');
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('8 stages · 18 parts');
  await expect(dialog.getByRole('link', { name: 'Start reading' })).toHaveAttribute('href', reader + '0');
  const before = dialog.getByRole('link', { name: /TD-1 Shellbound Cowards, before/ });
  const after = dialog.getByRole('link', { name: /TD-1 Shellbound Cowards, after/ });
  await expect(before).toHaveAttribute('href', reader + '1');
  await expect(after).toHaveAttribute('href', reader + '2');
  await expect(after).toHaveAttribute('target', '_blank');
  await expect(dialog.getByRole('link', { name: /TD-ST-2 The Hunt Goes On/ })).toHaveAttribute('href', reader + '17');

  await dialog.getByRole('button', { name: 'Mark TD-ST-1 Sandstorm Rising as read' }).click();
  await expect(dialog.getByRole('link', { name: 'Continue reading' })).toHaveAttribute('href', reader + '1');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}'), STORY_PROGRESS_KEY))
    .toMatchObject({ act50side: [0], native_act50side: [1] });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  const bookmark = await page.request.get('/story/read?chapter=act50side&part=2', { maxRedirects: 0 });
  expect(bookmark.status()).toBe(200);
});

const anchorParts = ['Prologue', 'Ending 1', 'Ending 2', 'Ending 3', 'Ending 4', 'Part 1', 'Part 2'];
const anchorTimo = 'https://arknights.timo.beer/story.html#sandbox&sandbox_2&';

for (const native of [true, false]) test('Relaunch Anchor ' + (native
  ? 'opens all seven Reclamation Algorithm parts in the reader with separate Timo links'
  : 'keeps all seven Timo destinations on an older reader pin'), async ({ page, isMobile, browserName }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 804 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const root = process.env.STORY_READER_FIXTURE_DIR ?? 'public/story-reader';
  const compiled = existsSync(join(root, 'sandbox_2.json'));
  const requested = new Set<string>();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/(?:story-reader|story-reader-supplement\/[a-f0-9]{40})\/sandbox_2(?:\/\d+)?\.json(?:\?.*)?$/, async route => {
    await pending;
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (!native) return route.fulfill({ status: 404, headers });
    const path = new URL(route.request().url()).pathname;
    const file = path.slice(path.lastIndexOf('sandbox_2'));
    requested.add(file);
    // Let the checked build serve its real eight files. The older direct
    // reader route can still use a fixture when testing a local import.
    if (path.startsWith('/story-reader-supplement/')) {
      expect(path).toBe('/story-reader-supplement/' + supplement.revision + '/' + file);
      return route.continue();
    }
    if (compiled) return route.fulfill({ path: join(root, file), headers });
    // Older builds still exercise the native controls without changing the shipped pin.
    const chapter: StoryStats = {
      title: 'Relaunch Anchor', url: anchorTimo + '0', revision: 'a'.repeat(40), minutes: 15, cast: [], pairs: [],
      sections: anchorParts.map((title, index) => ({ index, title, code: '', tag: '', minutes: 1, cast: [], pairs: [],
        art: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
        path: 'obt/sandboxperm/sandbox_2/section_' + index })),
    };
    const json = file === 'sandbox_2.json' ? chapter : [{ kind: 'narration', text: file }];
    return route.fulfill({ json, headers });
  });
  await page.goto('/story?chapter=sandbox_2');
  const dialog = page.getByRole('dialog', { name: 'Relaunch Anchor' });
  const stage = dialog.locator('[data-story-stage-mode="sandbox_2"]');
  const hasTerminal = catalogueReader && Object.hasOwn(stageContents, 'sandbox_2');
  const progress = () => page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY);
  const prior = await progress();
  const positions = () => dialog.locator('.story-continue, .story-chapter-name').evaluateAll(nodes =>
    nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    }));
  let waiting;
  try {
    await expect(dialog.locator('.story-chapter-rows')).toHaveAttribute('aria-busy', 'true');
    await expect(dialog.locator('.story-chapter-name')).toHaveText(anchorParts);
    await expect(dialog.locator('.story-continue')).toBeVisible();
    await expect(dialog.locator('.story-continue[href], .story-chapter-name[href]')).toHaveCount(0);
    await expect(dialog.locator('.story-chapter-actions, .story-chapter-rows').locator('a[href]')).toHaveCount(0);
    await expect(dialog.locator('.story-chapter-actions[inert], .story-chapter-rows[inert]')).toHaveCount(2);
    // The game's Terminal is independent of the reader pin. It is the
    // only active link until the local or Timo episode targets resolve.
    await expect(dialog.getByRole('link')).toHaveCount(hasTerminal ? 1 : 0);
    if (hasTerminal) {
      await expect(stage).toHaveAccessibleName('Stage pages');
      await expect(stage).toHaveAttribute('href', '/stages/content/sandbox_2');
      await stage.focus();
      await expect(stage).toBeFocused();
    }
    await page.evaluate(async () => { await document.fonts.ready; });
    waiting = await positions();
  } finally { release(); }
  await expect(dialog.locator('.story-chapter-rows')).toHaveAttribute('aria-busy', 'false');
  if (hasTerminal) await expect(stage).toBeFocused();
  expect(await progress()).toEqual(prior);
  await expect(dialog.getByText('Reclamation Algorithm', { exact: true })).toHaveCount(1);
  await expect(dialog).not.toContainText(/Interlude|Abnormal Spectrum|Bresk|16-\d/);
  const parts = dialog.locator('.story-chapter-part');
  await expect(parts).toHaveCount(anchorParts.length);
  const local = '/story/read?chapter=sandbox_2&part=';
  for (const [i, name] of anchorParts.entries()) {
    const link = parts.nth(i).locator('.story-chapter-name');
    await expect(link).toContainText(name);
    await expect(link).toHaveAttribute('href', (native ? local : anchorTimo) + i);
    if (native) await expect(parts.nth(i).locator('.story-episode-external')).toHaveAttribute('href', anchorTimo + i);
    else await expect(link).toHaveAttribute('target', '_blank');
  }
  const start = dialog.getByRole('link', { name: 'Start reading' });
  await expect(start).toHaveAttribute('href', (native ? local : anchorTimo) + '0');
  if (!native) {
    await expect(dialog.locator('.story-episode-foot')).toHaveCount(0);
    return;
  }
  expect(await positions(), 'the start action and all seven part targets stay in place').toEqual(waiting);
  const art = parts.first().locator('.story-episode-art');
  await expect(art).toBeVisible();
  await expect.poll(() => art.evaluate(image => {
    const footer = image.parentElement!.querySelector('.story-episode-foot')!;
    return footer.getBoundingClientRect().top - image.getBoundingClientRect().bottom;
  })).toBeGreaterThanOrEqual(-1);
  // On macOS, WebKit includes links in the focus order with Option-Tab.
  const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  await start.focus();
  await page.keyboard.press(tab);
  await expect(dialog.locator('.story-chapter-actions .story-episode-external')).toBeFocused();
  await page.keyboard.press('Shift+' + tab);
  await expect(start).toBeFocused();
  await start.press('Enter');
  const picker = page.getByRole('combobox', { name: 'Story section' });
  for (const [i, name] of anchorParts.entries()) {
    if (i) {
      await picker.click();
      const options = page.getByRole('listbox', { name: 'Story section' }).getByRole('option');
      await expect(options).toHaveText(anchorParts);
      await options.nth(i).click();
    }
    await expect(page).toHaveURL(local + i);
    await expect(picker).toContainText('Relaunch Anchor');
    await expect(picker).toContainText(name);
    await expect.poll(() => requested.has('sandbox_2/' + i + '.json')).toBe(true);
    await expect(page.getByRole('article', { name: 'Scene' }).locator('[data-line="0"]')).toBeVisible();
  }
});

test('local chapter cards pair each native episode with its own thumbnail, cast and Timo address', async ({ page }) => {
  await page.goto('/story?chapter=act11d0');
  const part = page.locator('.story-chapter-part').first();
  await expect(part.locator('.story-chapter-name')).toHaveAttribute('href', '/story/read?chapter=act11d0&part=0');
  await expect(part.locator('.story-episode-art')).toHaveAttribute('src', /\.(png|webp)/);
  await expect(part.locator('.story-episode-cast a').first()).toHaveAttribute('href', /^\/story\/people\?person=.+/);
  await expect(part.locator('.story-episode-foot')).toContainText(/~\d+ min/);
  await expect(part.locator('.story-episode-external')).toHaveAttribute('href', /#side&act11d0&0$/);
  await expect(part.locator('p')).not.toBeEmpty();
  await page.locator('.story-continue').click();
  await expect(page).toHaveURL(/\/story\/read\?chapter=act11d0&part=0/);
});

test('offscreen episode artwork waits for the chapter panel to scroll', async ({ page }) => {
  await page.goto('/story?chapter=act30side');
  const art = page.locator('.story-episode-art');
  await expect(art.first()).toHaveAttribute('src', /\.(png|webp)/);
  await expect(art.last()).not.toHaveAttribute('src', /.+/);
  await art.last().scrollIntoViewIfNeeded();
  await expect(art.last()).toHaveAttribute('src', /\.(png|webp)/);
});
