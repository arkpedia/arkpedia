import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const source = 'data/is-planner/guide-7.json';
test.skip(!existsSync(source) || !JSON.parse(readFileSync(source, 'utf8')).floor2, 'Data pin predates the optional Floor 2 layouts');
const path = '/game-modes/is?season=7&floor=2&view=route';
const open = (page: Page) => page.getByRole('button', { name: 'Read map' }).click();

// Use only generated pixels. The page never reaches the browser's screen picker.
test('One window frame is released on read, wrong surface, and close', async ({ page }) => {
  await page.addInitScript(() => {
    const modes = ['monitor', 'pending', 'window'];
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: async (options: DisplayMediaStreamOptions) => {
      const mode = modes.shift();
      if (options.audio !== false || typeof options.video !== 'object' || options.video.displaySurface !== 'window') throw new Error();
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 540;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream();
      const track = stream.getVideoTracks()[0];
      track.getSettings = () => ({ displaySurface: mode === 'monitor' ? 'monitor' : 'window' });
      const stop = track.stop.bind(track);
      track.stop = () => { stop(); document.body.dataset.stopped = mode; };
      if (mode === 'pending') return new Promise<MediaStream>(resolve => {
        document.body.dataset.pending = 'yes';
        window.addEventListener('release-picker', () => resolve(stream), { once: true });
      });
      // A1 player marker and one visible exit on C4.
      ctx.fillStyle = '#fff';
      ctx.fillRect(316, 397, 8, 12);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        ctx.moveTo(340 + 20 * dx, 400 + 20 * dy);
        ctx.lineTo(340 + 36 * dx, 400 + 36 * dy);
      }
      ctx.stroke();
      ctx.fillStyle = '#80a030';
      ctx.fillRect(531, 91, 18, 18);
      return stream;
    } });
  });
  await page.goto(path);
  await open(page);
  const capture = page.getByRole('button', { name: 'Capture window' });
  const body = page.locator('body');
  await capture.click();
  await expect(body).toHaveAttribute('data-stopped', 'monitor');
  await expect(page.getByText(/Capture stopped/)).toBeVisible();
  await capture.click();
  await expect(body).toHaveAttribute('data-pending', 'yes');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.dispatchEvent(new Event('release-picker')));
  await expect(body).toHaveAttribute('data-stopped', 'pending');
  await open(page);
  await capture.click();
  await expect(body).toHaveAttribute('data-stopped', 'window');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: /Use layout 1 · Start A1/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Read map' })).toBeFocused();
});

test('Unrecognized screenshots allow manual start selection and require confirmation', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path);
  await open(page);
  const dialog = page.getByRole('dialog');
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]);
  await dialog.locator('input').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(dialog.getByText(/No clear match/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Use layout/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Set position' }).click();
  await dialog.getByRole('button', { name: 'Start at A1' }).click();
  await dialog.getByRole('button', { name: 'Current tile B1' }).click();
  await expect(dialog.getByText(/The player marker is unclear/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Use layout/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Back', exact: true }).click();
  await dialog.getByRole('button', { name: 'Start at E4' }).click();
  await expect(dialog.getByRole('button', { name: /Use layout/ })).toHaveCount(2);
  await dialog.getByRole('button', { name: /Use layout 9/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('spinbutton', { name: 'Energy', exact: true })).toHaveValue('0');
});
