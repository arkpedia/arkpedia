// Run after build.mjs with the same output path. No network or screen permissions.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { defaultOutput } from './sources.mjs';
import { chromium } from 'playwright';
import { bossSignatures, signatures } from '../../../lib/is-planner/visionSignatures.ts';

const url = pathToFileURL(process.argv[2] ?? defaultOutput).href;
const browser = await chromium.launch();
try {
  async function verify(width, colorScheme) {
    const page = await browser.newPage({ viewport: { width, height: 820 }, offline: true, colorScheme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 200)); });
    page.on('request', request => { if (request.url() !== url) errors.push(request.url().slice(0, 100)); });
    page.setDefaultTimeout(7000);
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto(url);
    assert.equal(await page.title(), 'IS7 · Floor maps | Arkpedia offline v5');
    assert.equal(await page.locator('.portable-head .eyebrow').textContent(), 'Arkpedia · Offline test v5');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.evaluate(() => isSecureContext && typeof navigator.mediaDevices?.getDisplayMedia === 'function'), true);
    assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);
    const ending = page.getByRole('combobox', { name: 'Ending' });
    const checklist = page.locator('summary').filter({ hasText: 'Ending checklist' });
    const stored = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('is7.portable.floors.v3')));
    await ending.selectOption({ label: 'Reconcile' });
    await checklist.click();
    const firstStep = page.getByRole('checkbox', { name: 'Complete Reboot first.' });
    await firstStep.check();
    await ending.selectOption({ label: 'Reshape' });
    assert.equal(await firstStep.isChecked(), false);
    await ending.selectOption({ label: 'Reconcile' });
    assert.equal(await firstStep.isChecked(), true);
    await checklist.click();
    const floor = page.getByRole('combobox', { name: 'Floor', exact: true });
    assert.equal(await floor.inputValue(), '1');
    assert.equal(await floor.locator('option').count(), 6);
    await floor.selectOption('2');
    await button('Try example').click();
    await button('Movement items').click();
    await page.locator('dialog img').first().waitFor();
    assert.equal(await page.evaluate(async () => {
      const images = Array.from(document.images);
      await Promise.all(images.map(image => image.decode()));
      return images.every(image => image.src.startsWith('data:image/webp;') && image.naturalWidth > 0);
    }), true);
    await page.keyboard.press('Escape');
    await button('Confirm move').click();
    assert.equal(await page.getByRole('spinbutton', { name: 'Energy', exact: true }).inputValue(), '4');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await floor.selectOption('6');
    await button('Start at A3').click();
    await page.getByRole('button', { name: /Use layout .*Boss/i }).click();
    await page.getByRole('button', { name: /A3 .*You/ }).waitFor();
    await floor.selectOption('5');
    await button('Draw manually').click();
    await button('+ Energy').click();
    await page.reload();
    assert.equal(await floor.inputValue(), '5');
    assert.equal(await page.getByRole('spinbutton', { name: 'Energy', exact: true }).inputValue(), '1');
    await checklist.click();
    assert.equal(await firstStep.isChecked(), true);
    await checklist.click();
    await button('New map').click();
    await button('Start over').click();
    await page.reload();
    assert.equal((await stored()).maps[5], null);
    await floor.selectOption('6');
    await page.getByRole('button', { name: /A3 .*You/ }).waitFor();
    for (const f of ['4', '3', '2', '1']) {
      await floor.selectOption(f);
      await button('Draw manually').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }

    // Substitute only the browser picker with a moving canvas stream. Never capture a desktop.
    await page.evaluate(async ({ boss, scout, combat }) => {
      const { icons, artifacts, guide } = JSON.parse(document.getElementById('data').textContent);
      if (artifacts.length !== 272 || Object.keys(icons).length !== 233) throw Error('Incomplete inventory');
      const pictures = {};
      await Promise.all(Object.entries(icons).map(async ([key, src]) => {
        if (!src.startsWith('data:image/webp;')) throw Error('External inventory artwork');
        const image = new Image();
        image.src = src;
        await image.decode();
        pictures[key] = image;
      }));
      const beacon = pictures[artifacts.find(item => item.name === 'Pulsating Beacon').icon];
      const engine = new Image();
      engine.src = guide.floor2.artifacts.find(item => item.name === 'Standard Engine').icon;
      await engine.decode();
      Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value(options) {
        if (options.audio !== false || options.video.displaySurface !== 'window') throw Error('Wrong source');
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 540;
        const ctx = canvas.getContext('2d');
        const stream = canvas.captureStream(10);
        const track = stream.getVideoTracks()[0];
        window.testTrack = track;
        track.getSettings = () => ({ displaySurface: 'window' });
        const interval = setInterval(() => {
          if (track.readyState === 'ended') {
            clearInterval(interval);
            document.body.dataset.stopped = 'true';
            return;
          }
          const { scene } = document.body.dataset;
          if (scene === 'engine' || scene === 'beacon') {
            ctx.fillStyle = '#22252a';
            ctx.fillRect(0, 0, 1080, 540);
            const icon = scene === 'engine' ? engine : beacon;
            const scale = 64 / Math.max(icon.naturalWidth, icon.naturalHeight);
            const w = icon.naturalWidth * scale, h = icon.naturalHeight * scale;
            ctx.drawImage(icon, 272 - w / 2, 252 - h / 2, w, h);
            if (scene === 'engine') {
              ctx.fillStyle = '#000';
              ctx.fillRect(290, 266, 16, 24);
              ctx.font = 'bold 20px Arial';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = '#fff';
              ctx.fillText('2', 298, 278);
            }
            return;
          }
          const level = scene === 'third' ? 3 : scene ? 2 : 1;
          const x = level === 3 ? 240 : scene === 'move' ? 440 : 340;
          const y = level === 2 ? 400 : 254;
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, 1080, 540);
          // Give floor 2 one matching road, one extra link and one clear gap.
          if (scene === 'roads') {
            ctx.fillStyle = '#12251a';
            ctx.fillRect(0, 0, 1080, 540);
            for (const [icon, left, top] of [[combat, 418, 378], [combat, 418, 278], [scout, 318, 278]]) {
              for (let i = 0; i < 81; i++) {
                ctx.fillStyle = '#' + icon.slice(3 * i, 3 * i + 3);
                ctx.fillRect(left + i % 9 * 5, top + Math.floor(i / 9) * 5, 5, 5);
              }
            }
            ctx.fillStyle = '#b0b1b2';
            ctx.fillRect(370, 398, 40, 4);
            ctx.fillRect(438, 330, 4, 40);
            const gap = ctx.createLinearGradient(324, 330, 356, 370);
            gap.addColorStop(0, '#10251a');
            gap.addColorStop(1, '#172920');
            ctx.fillStyle = gap;
            ctx.fillRect(324, 330, 32, 40);
          }
          // Gold HUD numeral in parentheses, drawn independently of the grid.
          ctx.fillStyle = '#f7b900';
          for (let row = 0; row <= 10; row++) {
            const bend = Math.round((row - 5) ** 2 / 15);
            ctx.fillRect(510 + bend, 33 + row, 2, 1);
            ctx.fillRect(516 + level * 5 - bend, 33 + row, 2, 1);
          }
          for (let n = 0; n < level; n++) ctx.fillRect(516 + n * 5, 33, 2, 11);
          ctx.fillStyle = '#fff';
          ctx.fillRect(x - 24, y - 3, 8, 12);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#fff';
          ctx.beginPath();
          for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            ctx.moveTo(x + 20 * dx, y + 20 * dy);
            ctx.lineTo(x + 36 * dx, y + 36 * dy);
          }
          ctx.stroke();
          ctx.fillStyle = '#80a030';
          if (level === 1) ctx.fillRect(731, 145, 18, 18);
          if (level === 2) ctx.fillRect(531, 91, 18, 18);
          if (level === 3) for (let i = 0; i < 81; i++) {
            ctx.fillStyle = '#' + boss.slice(3 * i, 3 * i + 3);
            ctx.fillRect(718 + i % 9 * 5, 232 + Math.floor(i / 9) * 5, 5, 5);
          }
        }, 100);
        return Promise.resolve(stream);
      } });
    }, { boss: bossSignatures.BATTLE_MID_BOSS_SHDBJG, scout: signatures.EXPEDITION, combat: signatures.BATTLE_NORMAL });
    const scene = name => page.evaluate(next => { document.body.dataset.scene = next; }, name);
    await button('Track window').click();
    await button('Start tracking').click();
    await page.getByRole('button', { name: /A2 .*You/ }).waitFor();
    await scene('second');
    await page.getByRole('button', { name: /A1 .*You/ }).waitFor();
    assert.equal(await floor.inputValue(), '2');
    const links = page.locator('summary').filter({ hasText: 'Connections' });
    await links.filter({ hasText: 'Checking visible links' }).waitFor();
    await scene('roads');
    await links.filter({ hasText: 'Added B1–B2' }).click();
    await button('Undo A1–A2').waitFor();
    await page.getByText(/Matches the template .*A1–B1/).waitFor();
    await button('Undo B1–B2').click();
    await links.filter({ hasText: '1 manual' }).waitFor();
    await links.filter({ hasText: 'camera differs' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await scene('move');
    await page.getByRole('button', { name: /B1 .*You/ }).waitFor();
    await scene('third');
    await page.getByRole('button', { name: /F3 .*Boss/ }).waitFor();
    assert.equal(await floor.inputValue(), '3');
    await button('Scan inventory').click();
    await scene('engine');
    await button('Scan window').click();
    const charges = page.getByRole('group', { name: 'Standard Engine · Uses left' });
    await charges.waitFor();
    await button('Review').click();
    assert.equal(await charges.getByRole('button', { name: '2' }).getAttribute('aria-pressed'), 'true');
    await button('Collectibles').click();
    await scene('beacon');
    await button('Scan window').click();
    await page.getByRole('button', { name: /Pulsating Beacon/i }).waitFor();
    await button('Review').click();
    assert.deepEqual((await stored()).owned, []);
    await scene('third');
    await button('Apply inventory').click();
    await button('Movement items · 1').waitFor();
    await button('Scan inventory').click();
    await scene('engine');
    await button('Scan window').click();
    await charges.waitFor();
    await button('Review').click();
    await button('Include').waitFor();
    assert.equal(await button('Apply inventory').isDisabled(), true);
    await scene('third');
    await button('Cancel').click();
    assert.equal((await stored()).maps[3].uses.rogue_6_scrap_M_03, 2);
    await ending.selectOption({ label: 'Reboot' });
    await checklist.filter({ hasText: /Pulsating Beacon .*Conflicts with Reboot/i }).waitFor();
    await ending.selectOption({ label: 'Reconcile' });
    await checklist.click();
    const beaconStep = page.getByRole('checkbox', { name: /Uncharted Tree/i });
    assert.equal(await beaconStep.isChecked(), true);
    assert.equal(await beaconStep.isDisabled(), true);
    await checklist.click();
    for (const mode of ['Walk', 'Spend', 'Save']) {
      await button(mode).click();
      assert.equal(await button(mode).getAttribute('aria-pressed'), 'true');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await button('Pause').click();
    await button('Resume').click();
    await floor.selectOption('2');
    await button('Resume').waitFor();
    await page.getByRole('button', { name: /B1 .*You/ }).waitFor();
    assert.equal(await page.evaluate(() => window.testTrack.enabled), false);
    await floor.selectOption('3');
    assert.equal(await page.evaluate(() => window.testTrack.enabled), false);
    await button('Resume').click();
    assert.equal(await page.evaluate(() => window.testTrack.enabled), true);
    await button('Reset run').click();
    await button('Reset').click();
    await page.waitForSelector('body[data-stopped]');
    await page.reload();
    assert.equal(await floor.inputValue(), '1');
    assert.equal(await ending.inputValue(), '');
    assert.deepEqual((await stored()).owned, []);
    assert.deepEqual((await stored()).checkedSteps, {});
    assert.deepEqual((await stored()).maps, {});
    for (const f of ['1', '2', '3', '5', '6']) {
      await floor.selectOption(f);
      await button('Draw manually').waitFor();
    }
    await button('Track window').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Passed six floors, offline icons, synthetic 1→2→3, road corrections, protected undo, inventory, charges, ending progress, route modes, reset and reload', width, colorScheme);
  }
  for (const theme of ['dark', 'light']) {
    await Promise.all([verify(1280, theme), verify(390, theme)]);
  }
} finally {
  await browser.close();
}
