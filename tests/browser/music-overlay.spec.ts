import { expect, test } from '@playwright/test';
import { stubYouTube, youtube } from './youtube-stub';

for (const theme of ['dark', 'light']) {
  test(`music overlay preview and source in a separate browser profile (${theme})`, async ({ page, browser }, info) => {
    const capture = process.env.ARKPEDIA_QA_CAPTURE;
    await page.addInitScript(value => {
      localStorage.setItem('theme', value);
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: (url: string) => { sessionStorage.setItem('copied', url); },
      } });
    }, theme);
    await stubYouTube(page);
    await page.goto('/music?view=library');
    const more = page.getByRole('button', { name: 'More player actions' });
    const menu = page.getByRole('dialog', { name: 'Player actions' });
    const overlay = menu.getByRole('button', { name: 'Stream overlay' });
    await expect(more).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stream overlay' })).toHaveCount(0);
    await more.press('Enter');
    await expect(menu.getByRole('button', { name: 'Close player actions' })).toBeFocused();
    await expect(overlay).toBeEnabled();
    if (capture) {
      await expect(page.locator('.music-library-row').first()).toBeVisible();
      await page.screenshot({ path: `${capture}/more-${info.project.name}-${theme}.png`, scale: 'css', animations: 'disabled', style: 'nextjs-portal { display: none; }' });
    }
    await page.keyboard.press('Tab');
    await expect(overlay).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    const dialog = page.getByRole('dialog', { name: 'Stream overlay' });
    await expect(dialog).toContainText('Speed of Light');
    const layouts = [['banner', 480, 112], ['slim', 480, 56], ['cover', 256, 256]] as const;
    const origin = new URL(page.url()).origin;
    for (const [layout, width, height] of layouts) {
      await dialog.getByRole('button', { name: layout }).click();
      await expect(dialog).toContainText(`${width} × ${height}`);
      await expect(dialog.locator('[data-layout]')).toHaveAttribute('data-layout', layout);
      expect(await dialog.locator('.modal-box').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      if (capture) await page.screenshot({ path: `${capture}/setup-${info.project.name}-${theme}-${layout}.png`, scale: 'css' });
    }
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await page.getByRole('searchbox', { name: 'Search all songs' }).fill('Speed of Light');
    await page.locator('.music-library-row[data-song-id="d3jylNWjb3k"] .music-song-row-main').click();
    await expect.poll(async () => (await youtube(page))?.state).toBe(1);
    const seek = page.locator('.music-seek:visible').first();
    await seek.focus();
    await seek.press('PageUp');
    await seek.press('PageUp');
    await seek.press('PageUp');
    await more.click();
    await overlay.click();
    await dialog.getByRole('button', { name: 'Start sharing' }).click();
    await expect(dialog.getByRole('button', { name: 'Stop sharing' })).toBeVisible();
    if (capture) await page.screenshot({ path: `${capture}/active-${info.project.name}-${theme}.png`, scale: 'css' });
    const receiver = await browser.newPage();
    try {
      for (const [layout, width, height] of layouts) {
        await dialog.getByRole('button', { name: layout }).click();
        await dialog.getByRole('button', { name: 'Copy URL' }).click();
        await expect(dialog.getByRole('status')).toContainText('URL copied');
        const url = await page.evaluate(() => sessionStorage.getItem('copied')!);
        expect(url.startsWith(`${origin}/music-overlay?layout=${layout}#`)).toBe(true);
        await receiver.setViewportSize({ width, height });
        await receiver.goto(url);
        const frame = receiver.locator(`[data-layout="${layout}"]`);
        await expect(frame).toContainText('Speed of Light');
        await expect(frame).toContainText('DJ Okawari');
        await expect(receiver.locator('iframe, audio, video, nav, #__next button, dialog')).toHaveCount(0);
        expect(await receiver.evaluate(() => [document.documentElement, document.body].every(el =>
          getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)'))).toBe(true);
        expect(await frame.boundingBox()).toMatchObject({ x: 0, y: 0, width, height });
        if (capture) {
          await receiver.waitForFunction(() => document.images[0]?.naturalWidth > 0);
          await receiver.screenshot({ path: `${capture}/source-${info.project.name}-${theme}-${layout}.png`, omitBackground: true });
        }
      }
      await dialog.getByRole('button', { name: 'Close stream overlay' }).click();
      await expect(more).toBeFocused();
      const player = page.getByRole('region', { name: 'Player', exact: true });
      await player.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(receiver.locator('[data-layout]')).toHaveCount(0);
      await player.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(receiver.locator('[data-layout]')).toHaveCount(1);
      await more.click();
      await expect(overlay).toHaveText('Stream overlay on');
      await overlay.click();
      await dialog.getByRole('button', { name: 'Stop sharing' }).click();
      await expect(receiver.locator('[data-layout]')).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Start sharing' }).click();
      await expect(receiver.locator('[data-layout]')).toHaveCount(1);
      await dialog.getByRole('button', { name: 'Revoke link' }).click();
      await expect(receiver.locator('[data-layout]')).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: 'Copy URL' })).toHaveCount(0);
      // Moving the transport controls between rows replaces the menu opener.
      if (info.project.name === 'desktop') {
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator('.music-transport-left .music-player-more-btn')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
      }
    } finally { await receiver.close(); }
  });
}
