import { test, expect } from '@playwright/test';

const streams = Array.from({ length: 6 }, (_, i) => ({
  userLogin: 'streamer' + i, displayName: 'Streamer ' + i, title: 'Building an Endfield factory',
  gameName: 'Arknights: Endfield', viewerCount: 42, thumbnailUrl: 'https://static-cdn.jtvnw.net/previews-ttv/live_user_streamer' + i + '-640x360.jpg',
  startedAt: '2026-12-01T10:00:00Z', url: 'https://www.twitch.tv/streamer' + i,
}));
const videos = Array.from({ length: 8 }, (_, i) => ({
  videoId: 'endfieldQA' + i, title: 'Arknights: Endfield guide ' + i, channelLabel: 'Creator ' + i,
  thumbnail: 'https://i.ytimg.com/vi/endfieldQA' + i + '/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=endfieldQA' + i,
  publishedAt: '2026-12-01T10:00:00Z', isLivestream: false, liveStatus: 'none',
}));

test('Endfield Community opens from the header, browses streams and searches only the videos', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  await page.route('**/api/twitch-streams?edition=endfield', route => route.fulfill({ json: { available: true, streams } }));
  await page.route('**/api/endfield/community-videos', route => route.fulfill({ json: { available: true, videos } }));
  await page.route(/^https:\/\/(?:i\.ytimg\.com|static-cdn\.jtvnw\.net)\//, route =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>' }));
  await page.goto('/endfield');
  if (mobile) await page.getByRole('button', { name: 'Open menu' }).click();
  const link = page.getByRole('link', { name: 'Community', exact: true });
  await expect(link).toHaveAttribute('href', '/endfield/community');
  await link.click();
  await expect(page.getByRole('heading', { name: 'Community', level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-edition', 'endfield');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://www.arkpedia.net/endfield/community');
  const live = page.getByRole('region', { name: 'Live on Twitch', exact: true }).first();
  const grid = page.getByRole('region', { name: 'YouTube videos' });
  await expect(live.locator('.video-card')).toHaveCount(streams.length);
  await expect(live.locator('.video-card').first()).toHaveAttribute('href', streams[0].url);
  await expect(live.locator('.scroll-row-controls button').last()).toBeEnabled();
  await live.locator('.scroll-row-controls button').last().click();
  await expect(live.locator('.scroll-row-controls button').first()).toBeEnabled();
  await expect(grid.locator('.video-card')).toHaveCount(videos.length);
  const search = grid.getByRole('searchbox', { name: 'Search videos or creators' });
  const creator = grid.getByRole('combobox', { name: 'Creator' });
  await creator.click();
  await page.getByRole('option', { name: 'Creator 3' }).click();
  await expect(grid.locator('.video-card')).toHaveCount(1);
  await expect(grid.locator('.video-card')).toHaveAttribute('href', videos[3].url);
  await expect(page).toHaveURL(/creator=Creator(?:%20|\+)3/);
  await creator.press('Enter');
  await creator.press('Home');
  await creator.press('Enter');
  await expect(creator).toContainText('All creators');
  await expect(grid.locator('.video-card')).toHaveCount(videos.length);
  await search.fill('creator 5');
  await expect(grid.locator('.video-card')).toHaveCount(1);
  await expect(grid.locator('.video-card')).toHaveAttribute('href', videos[5].url);
  await expect(grid.locator('.video-card')).toHaveAttribute('target', '_blank');
  await expect(live.locator('.video-card')).toHaveCount(streams.length);
  await search.fill('none found');
  await expect(grid.getByText('No matching videos or creators.')).toBeVisible();
  await grid.getByRole('button', { name: 'Clear search' }).click();
  await expect(grid.locator('.video-card')).toHaveCount(videos.length);
  await expect(page.locator('main iframe')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Endfield distinguishes an empty feed from an outage and keeps direct links', async ({ page }) => {
  let failure = false;
  await page.route('**/api/twitch-streams?edition=endfield', route => route.fulfill({
    status: failure ? 503 : 200, json: { available: !failure, streams: failure ? streams : [] },
  }));
  await page.route('**/api/endfield/community-videos', route => route.fulfill({
    status: failure ? 503 : 200, json: { available: !failure, videos: [] },
  }));
  await page.goto('/endfield/community');
  await expect(page.getByText('No one’s live on Twitch right now.')).toBeVisible();
  await expect(page.getByText('No recent Endfield videos.')).toBeVisible();
  failure = true;
  await page.reload();
  await expect(page.getByText('We can’t check who is live at the moment.')).toBeVisible();
  await expect(page.getByText('YouTube videos are unavailable right now.')).toBeVisible();
  await expect(page.locator('main .video-card')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Browse Twitch' })).toHaveAttribute('href', 'https://www.twitch.tv/directory/category/arknights-endfield');
  await expect(page.getByRole('link', { name: 'Search YouTube' })).toHaveAttribute('href', /search_query=Arknights\+Endfield/);
});
