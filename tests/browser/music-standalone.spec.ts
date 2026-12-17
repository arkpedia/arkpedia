import { expect, test, type Page } from '@playwright/test';
import { stubMonsterSiren } from './monster-siren-stub';
import { stubYouTube } from './youtube-stub';

// Match the OBS Chromium autoplay policy. Exercise an explicit refusal separately.
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const audio = (page: Page) => page.locator('audio[data-music-audio]');
const sample = ['7-bzQIqT2to', 'TT5ZZs9ioRM', 'd3jylNWjb3k'];

async function openSetup(page: Page, theme: string) {
  await page.addInitScript(({ theme, sample }) => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia.music-playlists.v1', JSON.stringify([
      { id: 'mix', name: 'Stream mix', tracks: sample },
      { id: 'solo', name: 'One track', tracks: sample.slice(1, 2) },
      { id: 'risk', name: 'Excluded', tracks: sample.slice(2) },
      { id: 'missing', name: 'Unavailable', tracks: ['missing_123'] },
    ]));
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: (url: string) => { sessionStorage.setItem('copied', url); },
    } });
  }, { theme, sample });
  await stubYouTube(page);
  await page.goto('/music?view=library');
  await button(page, 'More player actions').click();
  await button(page, 'Stream overlay').click();
  await button(page, 'Standalone').click();
}

async function choose(page: Page, list: string) {
  await page.getByRole('combobox', { name: 'Music for OBS' }).click();
  await page.getByRole('option', { name: list, exact: true }).click();
}

async function copy(page: Page, type: 'source' | 'dock') {
  await button(page, `Copy ${type} URL`).click();
  await expect(page.getByRole('dialog', { name: 'Stream overlay' }).getByRole('status')).toContainText(/URL copied/);
  return page.evaluate(() => sessionStorage.getItem('copied')!);
}

for (const theme of ['dark', 'light']) {
  test(`standalone OBS controls playback after the player and dock close (${theme})`, async ({ page, browser, context }, info) => {
    test.setTimeout(100_000);
    const capture = process.env.ARKPEDIA_QA_CAPTURE;
    const name = `${info.project.name}-${theme}`;
    const mobile = info.project.name === 'mobile';
    const fallback = mobile && theme === 'light';
    await openSetup(page, theme);
    await choose(page, 'Unavailable');
    await expect(button(page, 'Create OBS links')).toBeDisabled();
    await choose(page, 'Excluded');
    await expect(button(page, 'Create OBS links')).toBeDisabled();
    await choose(page, 'Stream mix');
    const dialog = page.getByRole('dialog', { name: 'Stream overlay' });
    await expect(dialog).toContainText('2 of 3 songs');
    await expect(button(page, 'Create OBS links')).toBeEnabled();
    if (capture) await page.screenshot({ path: `${capture}/standalone-${name}.png`, scale: 'css' });
    await button(page, 'Create OBS links').click();
    const sourceURL = await copy(page, 'source');
    const dockURL = await copy(page, 'dock');
    expect(new URL(sourceURL).hash !== new URL(dockURL).hash).toBe(true);
    expect(await dialog.locator('.modal-box').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (capture) await page.screenshot({ path: `${capture}/links-${name}.png`, scale: 'css' });
    await page.close();

    const source = await browser.newPage({ viewport: { width: 480, height: 112 } });
    const dock = await browser.newPage({ viewport: { width: mobile ? 320 : 410, height: 600 } });
    await dock.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    try {
      const siren = await stubMonsterSiren(source);
      if (fallback) await source.addInitScript(() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function() {
          if (!navigator.userActivation.hasBeenActive) return Promise.reject(new DOMException('Autoplay', 'NotAllowedError'));
          return play.call(this);
        };
      });
      await dock.goto(dockURL);
      await expect(dock.getByRole('status')).toContainText('Waiting');
      await source.goto(sourceURL);
      await expect(button(dock, 'Play')).toBeEnabled();
      expect(siren.resolves).toEqual([]);
      await button(dock, 'Play').click();
      if (fallback) {
        await expect(dock.getByRole('status')).toContainText('Interact');
        await source.mouse.click(200, 60);
      }
      await expect(source.locator('[data-layout]')).toContainText('Synthetech');
      await expect(audio(source)).toHaveJSProperty('paused', false);
      await expect(dock.getByRole('status')).toHaveText('Playing');
      await expect(dock.locator('iframe, audio, video')).toHaveCount(0);
      expect(await dock.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (capture) await dock.screenshot({ path: `${capture}/dock-${name}.png`, scale: 'css' });
      await button(dock, 'Pause').click();
      await expect(audio(source)).toHaveJSProperty('paused', true);
      await expect(source.locator('[data-layout]')).toHaveCount(0);
      await dock.getByRole('slider', { name: 'Seek' }).press('PageUp');
      await dock.getByRole('slider', { name: 'Volume' }).press('Home');
      await expect.poll(() => audio(source).evaluate((el: HTMLAudioElement) => el.currentTime)).toBeGreaterThan(2);
      await expect(audio(source)).toHaveJSProperty('volume', 0);
      await button(dock, 'Next track').click();
      await expect(source.locator('[data-layout]')).toContainText('逃亡part2');
      await button(dock, 'Previous track').click();
      await expect(source.locator('[data-layout]')).toContainText('Synthetech');
      await dock.getByRole('checkbox', { name: 'Stream-safe' }).uncheck();
      await dock.getByRole('searchbox').fill('Speed of Light');
      await dock.getByRole('button', { name: /Speed of Light/ }).click();
      await expect(source.locator('[data-layout]')).toContainText('Speed of Light');
      await dock.getByRole('checkbox', { name: 'Shuffle' }).check();
      await dock.getByRole('combobox', { name: 'Repeat' }).click();
      await dock.getByRole('option', { name: 'Repeat: all' }).click();
      await expect(dock.getByRole('status')).toHaveText('Playing');
      await dock.reload();
      await expect(dock.getByRole('checkbox', { name: 'Shuffle' })).toBeChecked();
      await expect(dock.getByRole('combobox', { name: 'Repeat' })).toContainText('Repeat: all');
      await expect(dock.getByRole('slider', { name: 'Volume' })).toHaveValue('0');
      await dock.close();
      const before = await audio(source).evaluate((el: HTMLAudioElement) => el.currentTime);
      await expect.poll(() => audio(source).evaluate((el: HTMLAudioElement) => el.currentTime)).toBeGreaterThan(before + 1);
      const setup = await context.newPage();
      await openSetup(setup, theme);
      await button(setup, 'Change music').click();
      await choose(setup, 'One track');
      await button(setup, 'Update music').click();
      await expect(source.locator('[data-layout]')).toHaveCount(0);
      expect(await copy(setup, 'source') === sourceURL).toBe(true);
      expect(await copy(setup, 'dock') === dockURL).toBe(true);
      const again = await browser.newPage();
      try {
        await again.goto(dockURL);
        await button(again, 'Play').click();
        await expect(source.locator('[data-layout]')).toContainText('逃亡part2');
        // A duplicate source takes over without producing two audio streams.
        const replacement = await browser.newPage();
        try {
          await stubMonsterSiren(replacement);
          await replacement.goto(sourceURL);
          await expect(audio(source)).toHaveCount(0);
          await expect(audio(replacement)).toHaveCount(1);
          await expect(audio(replacement)).toHaveJSProperty('paused', true);
          await expect(again.getByRole('status')).toHaveText('Ready');
          await button(again, 'Play').click();
          await expect(audio(replacement)).toHaveJSProperty('paused', false);
          await button(setup, 'Revoke links').click();
          await expect(audio(replacement)).toHaveCount(0);
        } finally { await replacement.close(); }
        await expect(again.getByRole('status')).toContainText('revoked');
      } finally { await again.close(); }
    } finally { await source.close(); if (!dock.isClosed()) await dock.close(); }
  });
}
