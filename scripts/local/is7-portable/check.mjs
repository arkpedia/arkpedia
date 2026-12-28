// Run after build.mjs with the same output path. No network or screen permissions.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { defaultOutput } from './sources.mjs';
import { chromium } from 'playwright';
import { guideIndex, openingTeams } from '../../../lib/is-planner/guideNotes.ts';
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
    assert.equal(await page.locator('.portable-head h1').textContent(), 'IS7 Floor maps');
    assert.equal(await page.locator('.portable-credits p').first().textContent(), 'Arkpedia · Offline test v5');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.evaluate(() => isSecureContext && typeof navigator.mediaDevices?.getDisplayMedia === 'function'), true);
    assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);
    const ending = page.getByRole('combobox', { name: 'Ending' });
    const checklist = page.locator('summary').filter({ hasText: 'Ending checklist' });
    const stored = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('is7.portable.floors.v3')));
    const hasRoster = await page.evaluate(() => !!JSON.parse(document.getElementById('data').textContent).operators?.length);
    const difficulty = page.getByRole('combobox', { name: 'Difficulty' });
    if (hasRoster) {
      await difficulty.selectOption('15');
      await ending.selectOption({ label: 'Reshape' });
      await button('Squad & recruitment · 0').click();
      const roster = await page.evaluate(() => JSON.parse(document.getElementById('data').textContent).operators
        .map(({ name, profession }) => [name, profession]));
      const byName = new Map(roster);
      const vouchers = page.locator('dialog details').filter({ has: page.getByText('Starting vouchers · EN game data', { exact: true }) });
      const starters = page.locator('dialog details').filter({ has: page.getByText(/Community openers ·/) });
      const groups = await vouchers.locator(':scope > div').evaluateAll(rows => rows.map(row =>
        [row.querySelector('strong').textContent, row.querySelector('p').textContent]));
      const teams = await starters.locator(':scope > div').evaluateAll(rows => rows.map(row =>
        [row.querySelector('strong').textContent, [...row.querySelectorAll('span')].map(node => node.textContent)]));
      assert.equal(teams.length, openingTeams.length);
      const itemIds = new Set(await page.evaluate(() => {
        const data = JSON.parse(document.getElementById('data').textContent);
        return [...data.artifacts, ...data.guide.floor2.artifacts, ...data.parts].map(item => item.id);
      }));
      const index = guideIndex();
      for (const name of [...index.operators, ...index.background]) assert.ok(byName.has(name), 'Missing EN operator ' + name);
      for (const id of [...index.items, ...index.effects]) assert.ok(itemIds.has(id), 'Missing EN item ' + id);
      for (const [set, names] of teams) {
        assert.equal(names.map(name => byName.get(name)).join(' · '), new Map(groups).get(set));
      }
      await page.getByRole('combobox', { name: 'Starting squad' }).selectOption({ label: 'Tactical Ranged Squad' });
      await button('Sniper').click();
      for (const name of ['Kroos', 'Archetto']) {
        await page.getByPlaceholder('Compare an operator').fill(name);
        await button(name + ' +').click();
      }
      const pick = page.locator('dialog p').filter({ hasText: 'First pick ·' });
      await pick.waitFor();
      assert.match(await pick.locator('../..').innerText(), /Archetto/);
      await page.getByLabel('Hope available').fill('1');
      await page.getByLabel('Kroos · Hope').fill('0');
      await page.getByLabel('Archetto · Hope').fill('6');
      assert.match(await pick.locator('../..').innerText(), /Kroos/);
      await page.keyboard.press('Escape');
      await page.reload();
      assert.equal(await difficulty.inputValue(), '15');
      await difficulty.selectOption('');
      await ending.selectOption('');
      await button('Squad & recruitment · 0').click();
      await page.getByPlaceholder('Find an operator').fill('May');
      await page.getByRole('button', { name: /^May · Sniper/ }).click();
      await page.keyboard.press('Escape');
      await page.reload();
      assert.deepEqual((await stored()).recruited, ['char_133_mm']);
      await button('Squad & recruitment · 1').click();
      await page.getByText('Healing · Gap').waitFor();
      const startSquad = page.getByRole('combobox', { name: 'Starting squad' });
      await startSquad.selectOption({ label: 'Support Squad' });
      await button('Medic').click();
      await page.getByPlaceholder('Compare an operator').fill('Ansel');
      await button('Ansel +').click();
      await page.getByLabel('Hope available').fill('1');
      await page.getByLabel('Ansel · Hope').fill('2');
      await page.getByText('Short by 1 Hope').waitFor();
      assert.deepEqual((await stored()).recruited, ['char_133_mm']);
      await button('Routes').click();
      await page.locator('dialog summary').filter({ hasText: 'Reboot' }).click();
      await button('Plan for Reboot').click();
      await button('Rewards').click();
      await page.getByPlaceholder('Find a collectible, voucher or movement item').fill('Pulsating Beacon');
      await button('Pulsating Beacon +').click();
      await page.getByText('Avoid for Reboot').waitFor();
      await button('Shop').click();
      await page.getByText('What to sell').waitFor();
      await button('Encounters').click();
      await page.getByPlaceholder('Search events or choices').fill('Uncharted Tree');
      await page.getByRole('button', { name: /^Uncharted Tree/ }).click();
      await page.getByText('Try exploring the inside of the tree').waitFor();
      await button('Bosses').click();
      await page.getByPlaceholder('Find a battle or boss').fill('Eternal Rage');
      await page.getByText('Eternal Rage', { exact: true }).waitFor();
      assert.deepEqual((await stored()).owned, []);
      await page.keyboard.press('Escape');
      await page.reload();
      await button('Squad & recruitment · 1').click();
      assert.equal(await startSquad.inputValue(), 'rogue_6_band_4');
      await page.keyboard.press('Escape');
    }
    await ending.selectOption({ label: 'Reconcile' });
    if (hasRoster) {
      const panel = page.getByRole('region', { name: 'Run companion' });
      await panel.getByText('Reconcile team').waitFor();
      await panel.getByText('Anti-air', { exact: true }).click();
      await panel.locator('details[open]').getByText('Alternatives').waitFor();
      await panel.getByText('Anti-air', { exact: true }).click();
      await panel.getByText('Panel settings').click();
      await panel.getByRole('combobox', { name: 'Panel position' }).selectOption('left');
      await panel.getByRole('combobox', { name: 'Panel width' }).selectOption('300');
      await page.reload();
      assert.equal(await panel.getAttribute('data-dock'), 'left');
      await panel.getByText('Panel settings').click();
      assert.equal(await panel.getByRole('combobox', { name: 'Panel width' }).inputValue(), '300');
      await panel.getByText('Panel settings').click();
    }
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
    assert.equal(await page.getByRole('button', { name: /Mark (un)?resolved/i }).count(), 0);
    await button('Confirm move').waitFor();
    assert.equal(await page.getByRole('spinbutton', { name: 'Energy', exact: true }).inputValue(), '4');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await floor.selectOption('6');
    await button('Start at A3').click();
    await page.getByRole('button', { name: /Use layout .*Boss/i }).click();
    await page.getByRole('button', { name: /A3 .*You/ }).waitFor();
    await floor.selectOption('5');
    await button('Draw manually').click();
    if (hasRoster) {
      const applied = page.getByRole('region', { name: 'Applied inventory' });
      await applied.getByRole('img', { name: 'May', exact: true }).waitFor();
      await button('Show names').click();
      await applied.getByText('May', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await button('Hide names').click();
      assert.deepEqual((await stored()).recruited, ['char_133_mm']);
    }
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
          if (scene === 'barrels') {
            if (canvas.width !== 960) canvas.width = 960;
            ctx.fillStyle = '#121212';
            ctx.fillRect(0, 0, 960, 540);
            for (const [x, y, title] of [[704, 161, "Emperor's Collection"], [579, 282, 'Rusted Razor']]) {
              ctx.fillStyle = '#fff';
              ctx.fillRect(x - 12, y - 65, 185, 25);
              ctx.fillStyle = '#bb456a';
              ctx.font = '12px "Arial Narrow", sans-serif';
              ctx.fillText(title, x + 3, y + 4);
            }
            return;
          }
          if (scene === 'obtain') {
            if (canvas.width !== 960) canvas.width = 960;
            ctx.fillStyle = '#121212';
            ctx.fillRect(0, 0, 960, 540);
            for (const [x, title] of [[374, 'Red Sun Crown'], [586, 'Dark Night Cloak']]) {
              ctx.fillStyle = '#eee';
              ctx.font = '16px "Arial Narrow", sans-serif';
              ctx.fillText(title, x - ctx.measureText(title).width / 2, 251);
              ctx.fillStyle = '#444';
              ctx.fillRect(x - 70, 264, 140, 2);
              ctx.fillStyle = '#11896c';
              ctx.fillRect(x - 58, 356, 116, 32);
            }
            return;
          }
          if (scene === 'voucher') {
            if (canvas.width !== 960) canvas.width = 960;
            ctx.fillStyle = '#121212';
            ctx.fillRect(0, 0, 960, 540);
            ctx.font = '16px "Arial Narrow", sans-serif';
            for (const [i, name] of ['Originium Ingot', 'Painted Perro', 'Supporter Rec. Voucher'].entries()) {
              const x = 36 + 179 * i;
              ctx.fillStyle = '#eee';
              ctx.fillText(name, x, 272, 140);
              ctx.fillStyle = '#3a3a3a';
              ctx.fillRect(x, 284, 140, 2);
              ctx.fillStyle = '#11896c';
              ctx.fillRect(x + 12, 378, 116, 29);
            }
            return;
          }
          if (scene === 'titles') {
            // The names remain readable even when the artwork is missing.
            if (canvas.width !== 960) canvas.width = 960;
            ctx.fillStyle = '#141414';
            ctx.fillRect(0, 0, 960, 540);
            ctx.fillStyle = '#fff';
            ctx.fillRect(117, 500, 7, 21);
            ctx.font = '13px Arial';
            ctx.fillStyle = '#48d788';
            ctx.fillText('Blunt Claws - Hot Iron', 694, 306, 111);
            ctx.fillText('Rusted Blade - Revised Training', 430, 306, 159);
            ctx.fillText('Special Mission Clip', 166, 391, 110);
            // No artwork or verified suffix, so this must stay unresolved.
            ctx.fillText("Pitt's Assorted Fruits", 430, 391, 108);
            return;
          }
          if (scene === 'shop') {
            ctx.fillStyle = '#22252a';
            ctx.fillRect(0, 0, canvas.width, 540);
            for (const [item, x, y] of [['Pulsating Beacon', 310, 160], ['Red Sun Crown', 510, 160], ['Dark Night Cloak', 310, 330]]) {
              const image = pictures[artifacts.find(row => row.name === item).icon];
              const scale = 64 / Math.max(image.naturalWidth, image.naturalHeight);
              const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
              ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
            }
            return;
          }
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
    await links.waitFor();
    assert.equal((await links.innerText()).trim().toLowerCase(), 'connections');
    assert.ok(await page.getByRole('checkbox', { name: 'Auto-apply inventory' }).isChecked());
    await scene('roads');
    await links.filter({ hasText: '2 updated' }).click();
    await page.getByText('Added B1–B2', { exact: false }).waitFor();
    await page.getByText('Removed A1–A2', { exact: false }).waitFor();
    await button('Undo A1–A2').waitFor();
    await page.getByText(/Matches the template .*A1–B1/).waitFor();
    await button('Undo B1–B2').click();
    await links.filter({ hasText: '1 manual' }).waitFor();
    assert.doesNotMatch(await links.innerText(), /camera differs/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await scene('move');
    await page.getByRole('button', { name: /B1 .*You/ }).waitFor();
    await scene('third');
    await page.getByRole('button', { name: /F3 .*Boss/ }).waitFor();
    assert.equal(await floor.inputValue(), '3');
    if (hasRoster) {
      const advice = page.getByRole('complementary', { name: 'Live advice' });
      await scene('shop');
      await advice.getByText(/^Shop · /).waitFor();
      assert.deepEqual(await advice.locator('article b').allTextContents(), ['Pulsating Beacon', 'Red Sun Crown', 'Dark Night Cloak']);
      assert.deepEqual((await stored()).owned, []);
      await scene('beacon');
      await advice.getByText(/^Rewards · /).waitFor();
      await advice.getByText('Pulsating Beacon', { exact: true }).waitFor();
      assert.deepEqual((await stored()).owned, []);
      await button('Rewards & shop').click();
      await button('Remove offer Pulsating Beacon').waitFor();
      await button('Shop').click();
      await button('Remove offer Pulsating Beacon').waitFor();
      assert.deepEqual((await stored()).owned, []);
      await page.keyboard.press('Escape');
    }
    await button('Scan inventory').click();
    await scene('engine');
    await button('Scan window').click();
    const charges = page.getByRole('group', { name: 'Standard Engine · Uses left' });
    await charges.waitFor();
    await button('Review').click();
    assert.equal(await charges.getByRole('button', { name: '2' }).getAttribute('aria-pressed'), 'true');
    await page.getByPlaceholder('Find missing parts').fill('Withered Mossball');
    await button('+ Withered Mossball').click();
    await button('Add Withered Mossball').click();
    assert.deepEqual((await stored()).materials, {});
    await button('Collectibles').click();
    await scene('beacon');
    await button('Scan window').click();
    await page.getByRole('button', { name: /Pulsating Beacon/i }).waitFor();
    await button('Review').click();
    assert.deepEqual((await stored()).owned, []);
    await scene('third');
    await button('Apply inventory').click();
    await button('Movement items · 1').waitFor();
    await page.getByText('Withered Mossball ×2').waitFor();
    assert.deepEqual((await stored()).materials, { rogue_6_scrap_G_08: 2 });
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
    const beforeVoucher = await stored();
    await scene('voucher');
    const loot = page.getByRole('complementary', { name: 'Live advice' });
    await loot.getByText('Supporter Rec. Voucher', { exact: true }).waitFor();
    assert.deepEqual(await loot.locator('article b').allTextContents(), ['Originium Ingot', 'Painted Perro', 'Supporter Rec. Voucher']);
    assert.match(await loot.innerText(), /take separately/i);
    assert.match(await loot.innerText(), /Wish Fulfilled/i);
    assert.equal(await loot.locator('[data-pick]').count(), 0);
    assert.deepEqual((await stored()).materials, beforeVoucher.materials);
    assert.deepEqual((await stored()).owned, beforeVoucher.owned);
    assert.deepEqual((await stored()).recruited, beforeVoucher.recruited);
    await scene('obtain');
    const choice = page.getByRole('complementary', { name: 'Live advice' });
    for (const title of ['Red Sun Crown', 'Dark Night Cloak']) await choice.getByText(title, { exact: true }).waitFor();
    assert.deepEqual((await stored()).owned, beforeVoucher.owned);
    assert.deepEqual((await stored()).recruited, beforeVoucher.recruited);
    assert.deepEqual(await choice.locator('article b').allTextContents(), ['Red Sun Crown', 'Dark Night Cloak']);
    assert.equal(await page.getByText('Checking marker').count(), 0);
    await scene('barrels');
    for (const title of ["Emperor's Collection", 'Rusted Razor']) await choice.getByText(title, { exact: true }).waitFor();
    assert.deepEqual((await stored()).owned, beforeVoucher.owned);
    await scene('titles');
    await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('is7.portable.floors.v3')).owned.includes('rogue_6_relic_assign_7'));
    const titles = (await stored()).owned;
    assert.ok(titles.includes('rogue_6_relic_book_1'));
    assert.ok(titles.includes('rogue_6_relic_fight_29'));
    assert.ok(!titles.some(id => id.startsWith('rogue_6_relic_legacy_27')));
    await button('Reset run').click();
    await page.getByRole('combobox', { name: 'Save to local history' }).selectOption('Defeated');
    await page.getByPlaceholder('What worked or went wrong?').fill('Need more anti-air');
    await button('Reset').click();
    await page.waitForSelector('body[data-stopped]');
    await page.reload();
    assert.equal(await floor.inputValue(), '1');
    assert.equal(await ending.inputValue(), '');
    assert.deepEqual((await stored()).owned, []);
    assert.deepEqual((await stored()).recruited, []);
    assert.deepEqual((await stored()).checkedSteps, {});
    assert.deepEqual((await stored()).maps, {});
    assert.deepEqual((await stored()).events, []);
    await button('History').click();
    await page.locator('dialog summary').filter({ hasText: 'Defeated' }).click();
    await page.getByText('Need more anti-air').waitFor();
    await page.locator('dialog li').filter({ hasText: 'Pulsating Beacon' }).first().waitFor();
    await button('Delete this run').click();
    await page.getByText('Finish a run with Reset run to save a review.').waitFor();
    await page.keyboard.press('Escape');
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
