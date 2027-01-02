import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { catalogueReader } from '../../lib/story/storyRelease';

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
  const details = process.env.STORY_STAGE_FIXTURE_DIR;
  if (details) await page.route(/\/stage-detail\/(h17-[1-4]|h10-1_adverse_environment|bp-9|bp-ex-[1-8])\.json$/, route =>
    route.fulfill({ path:join(details, new URL(route.request().url()).pathname.split('/').pop()!),
      contentType:'application/json', headers:{ 'Access-Control-Allow-Origin':'*' } }));
  const local = process.env.STORY_READER_FIXTURE_DIR;
  if (local) await page.route(/\/story-reader\/(main_10|main_17|act34side)\.json$/, route =>
    route.fulfill({ path:join(local, new URL(route.request().url()).pathname.split('/').pop()!),
      contentType:'application/json', headers:{ 'Access-Control-Allow-Origin':'*' } }));
});

test('the standalone H10 operation opens its only indexed Adverse Environment destination', async ({ page }) => {
  await page.goto('/story?view=list&q=H10-1');
  await page.locator('.story-list-card[href="/story?chapter=main_10"]').press('Enter');
  const list = page.locator('details[data-story-stages="main_10"]');
  const link = list.getByRole('link', { name:'Open stage H10-1', exact:true });
  await expect(list).toHaveAttribute('open');
  await expect(link).toHaveAttribute('href', '/stages/browse?s=h10-1_adverse_environment');
  await expect(list.locator('a[href*="adverse_environment"]')).toHaveCount(3);
  await link.click();
  await expect(page.locator('h1')).toContainText('H10-1');
  await expect(page.locator('h1')).toContainText('Operation Helios-1');
  await page.goBack();
  await expect(list).toHaveAttribute('open');
  await expect(link).toBeInViewport();
});

test('a mode chapter links to the established Terminal search and comes back to the original chapter', async ({ page }) => {
  await page.goto('/story?view=list&q=rogue_2');
  await page.locator('.story-list-card[href="/story?chapter=rogue_2"]').press('Enter');
  const link = page.locator('[data-story-stage-mode="rogue_2"]');
  await expect(link).toHaveAttribute('href', '/stages/content/rogue_2');
  await expect(page.locator('details[data-story-stages]')).toHaveCount(0);
  await link.click();
  await expect(page.locator('h1')).toContainText('Mizuki & Caerula Arbor');
  await page.locator('input[type="search"]').fill('Cistern');
  await expect(page.locator('.stage-card').filter({ hasText:'Cistern' }).first()).toBeVisible();
  await page.goBack();
  await expect(link).toBeVisible();
  await expect(page).toHaveURL(url => url.searchParams.get('chapter') === 'rogue_2' && url.searchParams.get('q') === 'rogue_2');
  await page.goto('/story?view=list&chapter=act1sandbox');
  await expect(page.locator('[data-story-chapter="act1sandbox"]')).toBeVisible();
  await expect(page.locator('[data-story-stage-mode]')).toHaveCount(0);
});

test('a battle-only exact search opens its stage list and visits the H17-1 page without changing progress', async ({ page }) => {
  await page.goto('/story?view=list&q=H17-1');
  const card = page.locator('.story-list-card[href="/story?chapter=main_17"]');
  await expect(card).toContainText('H17-1');
  await card.press('Enter');
  const list = page.locator('details[data-story-stages="main_17"]');
  await expect(list).toHaveAttribute('open');
  const active = list.locator('[data-story-match]');
  await expect(active).toHaveText('H17-1');
  await expect(active).toBeInViewport();
  for (const number of [1,2,3,4]) {
    await expect(list.getByRole('link', { name:'Open stage H17-' + number })).toHaveAttribute('href', '/stages/browse?s=h17-' + number);
  }
  await expect(page.locator('[data-story-battle^="hard_17"]')).toHaveCount(0);
  const progress = page.locator('.story-chapter-total > span');
  await expect(progress).toHaveText('0 / 24 read');
  const saved = () => page.evaluate(() => localStorage.getItem('arkpedia.story-progress.v1'));
  const before = await saved();
  await active.click();
  await expect(page).toHaveURL(/\/stages\/browse\?s=h17-1$/);
  await expect(page.locator('h1')).toContainText('H17-1');
  await expect(page.locator('h1')).toContainText('Urgent Contingency');
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === '/story' && url.searchParams.get('chapter') === 'main_17' &&
    url.searchParams.get('view') === 'list' && url.searchParams.get('q') === 'H17-1');
  await expect(list).toHaveAttribute('open');
  await expect(list.locator('[data-stage-slug="h17-1"]')).toBeInViewport();
  await expect(progress).toHaveText('0 / 24 read');
  expect(await saved()).toEqual(before);
});

test('Path of Life keeps the stage list folded and exposes BP-9 and every EX page without placeholder episodes', async ({ page }) => {
  await page.goto('/story?view=list&chapter=act34side');
  const list = page.locator('details[data-story-stages="act34side"]');
  await expect(list.locator('summary')).toBeVisible();
  await expect(list).not.toHaveAttribute('open');
  const before = await page.locator('.story-chapter-part').count();
  await list.locator('summary').press('Enter');
  const ninth = list.getByRole('link', { name:'Open stage BP-9' });
  await expect(ninth).toHaveAttribute('href', '/stages/browse?s=bp-9');
  for (let n = 1; n <= 8; n++) {
    await expect(list.getByRole('link', { name:'Open stage BP-EX-' + n })).toHaveAttribute('href', '/stages/browse?s=bp-ex-' + n);
  }
  await expect(list.locator('[href*="challenge_mode"], [href*="story/read"]')).toHaveCount(0);
  await expect.poll(() => list.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expect(page.locator('.story-chapter-part')).toHaveCount(before);
  await list.getByRole('link', { name:'Open stage BP-EX-8' }).click();
  await expect(page.locator('h1')).toContainText('BP-EX-8');
  await expect(page.locator('h1')).toContainText('Sophontheatrum');
  await page.goBack();
  await expect(list).toHaveAttribute('open');
  await ninth.click();
  await expect(page.locator('h1')).toContainText('Fortress of Civilization');
});
