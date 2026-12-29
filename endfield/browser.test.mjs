import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, expect } from '@playwright/test';

const baseURL = process.env.ENDFIELD_URL || 'http://127.0.0.1:3396';
let browser;
// What every page asks www for (endfield/lib/live.ts). Unanswered unless a test answers it, so the
// tests read the export's own records and never the live site.
const live = /\/api\/(?:endfield\/|sponsor-campaigns)/;
const answer = { headers: { 'access-control-allow-origin': '*' } };
before(async () => {
  browser = await chromium.launch();
  const open = browser.newPage.bind(browser);
  browser.newPage = async options => {
    const page = await open(options);
    await page.route(live, route => route.fulfill({ ...answer, status: 503 }));
    return page;
  };
});
after(async () => { await browser?.close(); });

test('the legacy export leaves indexing to www and uses the Arkpedia favicon', async t => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  t.after(() => page.close());
  for (const path of ['/', '/news', '/operators/ardelia', '/music', '/music/discover']) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200, path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/essential-icons/Arkpedia.webp');
    if (!path.startsWith('/music')) {
      const canonical = 'https://www.arkpedia.net/endfield' + (path === '/' ? '' : path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
    }
  }
  const icon = await page.request.get('/essential-icons/Arkpedia.webp');
  assert.equal(icon.status(), 200);
  assert.equal(icon.headers()['content-type'], 'image/webp');
});

async function fits(page) {
  const problems = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    clipped: [...document.querySelectorAll('nav a, [role="tab"]')].filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent),
  }));
  assert.deepEqual(problems, { overflow: false, clipped: [] });
}

test('a post-launch 2.0 roster opens published operators and weapons from both views', async t => {
  // Use real, already published profiles in the next-data response. No fake
  // profile routes or assumed URLs for the upcoming catalogue are necessary.
  const { tsImport } = await import('tsx/esm/api');
  const { snapshotRecords } = await tsImport('./lib/files.ts', import.meta.url);
  const { versionData } = await tsImport('./lib/pageData.ts', import.meta.url);
  const previous = await versionData(snapshotRecords, '1-7');
  const [operator] = previous.operators;
  const [weapon, firstPass, secondPass] = previous.weapons;
  const page = await browser.newPage({ baseURL, reducedMotion: 'reduce' });
  t.after(() => page.close());
  const root = new URL(baseURL).pathname.replace(/\/$/, '');
  const guide = await snapshotRecords.read('endfield-patches.json');
  const preview = [...(guide.previews ?? []), ...guide.versions].find(row => row.version === '2.0' && row.announced);
  const { operators, weapons } = preview.announced;
  const target = ({ name, id }) => ({ name, id });
  operators[0] = { ...operators[0], title: operator.name, targets: [target(operator)] };
  weapons[0] = { ...weapons[0], title: weapon.name, targets: [target(weapon)] };
  weapons[2] = { ...weapons[2], targets: [{ name: firstPass.name }, { name: secondPass.name }] };
  const pageData = await versionData({
    ...snapshotRecords,
    read: file => file === 'endfield-patches.json' ? Promise.resolve(guide) : snapshotRecords.read(file),
  }, '2-0');
  await page.route('**/_next/data/**/versions/2-0.json*', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.pageProps.announced = pageData.announced;
    await route.fulfill({ response, json });
  });
  for (const expanded of [false, true]) {
    for (const row of [operator, weapon, firstPass, secondPass]) {
      const kind = row === operator ? 'operators' : 'weapons';
      const href = row === operator ? row.href : '/weapons?item=' + row.id;
      await page.goto(root + '/versions/1-7');
      await page.getByRole('link', { name: 'Next version 2.0' }).click();
      const section = page.locator('#' + kind);
      if (expanded) await section.locator('h2 button').click();
      const image = section.locator(`a[href="${root}${href}"] img:visible`);
      await expect(image).toHaveCount(1);
      await image.click();
      await expect(page).toHaveURL(root + href);
      await expect(page.getByRole('link', { name: /Open full-size artwork/ })).toHaveCount(0);
      if (row === operator) await expect(page.getByRole('heading', { name: row.name, exact: true })).toBeVisible();
      else {
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText(row.name);
        await expect(dialog).toContainText('ATK · Lv 1');
      }
    }
  }
});

test('all guide jumps track a visible section on intermediate desktops', async t => {
  const page = await browser.newPage({ baseURL, viewport: { width: 1110, height: 800 }, reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.goto('/versions/2-0#skins');
  const nav = page.getByRole('navigation', { name: 'Jump to section' });
  const marker = nav.locator('a[aria-current="location"]:visible');
  await expect(marker).toHaveAttribute('href', '#skins');
  const order = await nav.locator('a').evaluateAll(nodes => nodes.map(a => a.hash));
  assert.deepEqual(order, await page.locator('main section[id]').evaluateAll(nodes => nodes
    .filter(node => !['operators', 'weapons'].includes(node.id))
    .sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)
    .map(node => '#' + node.id)));
  for (const width of [1110, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.mouse.move(width / 2, 400);
    for (let i = 0; i < 10; i++) {
      const y = await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, 55);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y);
      await expect(marker).toHaveCount(1);
    }
    for (const hash of order) {
      await nav.locator(`a[href="${hash}"]`).click();
      await expect(marker).toHaveAttribute('href', hash);
      await expect(page.locator(hash + ' h2')).toBeFocused();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(marker).toHaveAttribute('href', '#skins');
    await fits(page);
  }
});

for (const width of [1440, 390]) {
  for (const theme of ['dark', 'light']) {
    test(`Home art opens the selected version guide at ${width} in ${theme}`, async t => {
      const phone = width === 390;
      const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, hasTouch: phone, reducedMotion: 'reduce' });
      t.after(() => page.close());
      page.setDefaultTimeout(6000);
      await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
      const panel = page.locator('main .front-hero-row > section').first();
      for (const [version, title] of [['2.0', "The Pallid's End"], ['1.7', 'Meeting You']]) {
        await page.goto('/');
        if (version === '1.7') await panel.getByRole('button', { name: 'Previous version' }).click();
        const guide = panel.getByRole('link', { name: new RegExp(title) });
        const destination = '/versions/' + version.replace('.', '-');
        await expect(guide).toHaveAttribute('href', destination);
        const art = guide.locator('img');
        if (phone) await art.tap();
        else await art.click();
        await expect(page).toHaveURL(destination);
        await expect(page.locator('h1')).toContainText(title);
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    });

    test(`Skin offers and return to the version guide at ${width} in ${theme}`, async t => {
      const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
      t.after(() => page.close());
      await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
      await page.goto('/');
      await page.getByRole('button', { name: width < 900 ? 'Open menu' : 'Database' }).click();
      await page.getByRole('link', { name: 'Skins', exact: true }).click();
      await expect(page).toHaveURL('/skins');
      const cards = page.locator('main article');
      const gift = cards.filter({ hasText: "Sunshine's Regression" });
      const bundle = cards.filter({ hasText: 'Court of Shedding Plum' });
      await expect(gift).toContainText('Free login gift');
      await expect(gift).toContainText('Regular price · 84 Origeometries or $21.99');
      await expect(gift).toContainText('Log in after Version 2.0');
      await expect(bundle).toContainText('98 Origeometries or $23.99');
      await expect(bundle).toContainText('Adornments Mall');
      await expect(bundle).toContainText('128 Origeometries or $29.99 for a limited time');
      await expect(gift.getByRole('link', { name: /Official guide for/ })).toHaveAttribute('href', /gryphline\.com\/version_briefing\//);
      const guide = { name: 'Version 2.0 guide' };
      await expect(gift.getByRole('link', guide)).toHaveAttribute('href', '/versions/2-0');
      await fits(page);
      await bundle.getByRole('link', guide).click();
      await expect(page).toHaveURL('/versions/2-0');
      await expect(page.locator('h1')).toContainText("The Pallid's End");
      await page.locator('#skins').getByRole('link', { name: /Sunshine/ }).click();
      await expect(page).toHaveURL('/skins?q=Perlica');
      await expect(cards).toHaveCount(1);
      await gift.getByRole('link', guide).press('Enter');
      await expect(page).toHaveURL('/versions/2-0');
      await expect(page.locator('#skins')).toContainText('Court of Shedding Plum');
      await fits(page);
    });

    test(`2.0 uses the patch roster and preserves slides and off-screen sources at ${width} in ${theme}`, async t => {
      const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
      t.after(() => page.close());
      page.setDefaultTimeout(6000);
      await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
      await page.goto('/versions/2-0');
      const nav = page.getByRole('navigation', { name: 'Jump to section' });
      await expect(nav.getByRole('combobox')).toHaveCount(width === 390 ? 1 : 0);
      const cover = page.getByRole('button', { name: 'View version artwork' });
      const portrait = page.locator('#operators-0');
      const weapons = page.locator('#weapons');
      const published = await portrait.getByRole('link').count() > 0;
      if (!published) await expect(portrait.locator('img')).toHaveAttribute('src', /warfarin-tile\.webp$/);
      await expect(weapons.locator('img:visible').nth(1)).toBeVisible();
      await expect(weapons.locator('#weapons-0')).toContainText('Sword');
      const hero = await cover.boundingBox();
      const roster = await portrait.boundingBox();
      const links = await nav.boundingBox();
      assert.ok(width === 390 ? hero.width >= 340 && hero.y < roster.y : hero.x + hero.width < roster.x);
      assert.ok(links.y > roster.y + roster.height);
      if (published) {
        await expect(portrait.getByRole('link')).toHaveAttribute('href', '/operators/warfarin');
      } else {
        await portrait.getByRole('button').click();
        await expect(page.getByRole('dialog').locator('img').first()).toHaveAttribute('src', /warfarin\.webp$/);
        await page.keyboard.press('Escape');
      }
      await weapons.locator('h2 button').click();
      await expect(page.locator('#weapons-2')).toBeVisible();
      await expect(page.locator('#weapons-2')).toContainText('Candle Light and Radiant Light');

      await page.goto('/versions/2-0#operators-0');
      await expect(page.locator('#operators-0')).toBeFocused();
      await expect(page.locator('#operators-0')).toContainText('Pursuit of Passion');
      await expect(page.locator('#operators-0 a[target="_blank"]').last()).toHaveText('Watch replay');
      if (width === 1440) {
        const current = nav.locator('[aria-current="location"]');
        for (const [label, hash] of [['Banners', '#headhunting'], ['Skins', '#skins'], ['Rewards', '#gifts'], ['Banners', '#headhunting']]) {
          await nav.getByRole('link', { name: label, exact: true }).click();
          await expect(page.locator(hash + ' h2')).toBeFocused();
          await expect(current).toHaveAttribute('href', hash);
        }
        await page.mouse.move(1100, 400);
        const y = await page.evaluate(() => scrollY);
        await page.mouse.wheel(0, 40);
        await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y);
        await expect(current).toHaveAttribute('href', '#headhunting');
      }
      await fits(page);
    });

    test(`Version overview, disclosures and scroll tracking at ${width} in ${theme}`, async t => {
      const phone = width === 390;
      const page = await browser.newPage({ baseURL, viewport: { width, height: phone ? 844 : 900 }, reducedMotion: 'reduce' });
      t.after(() => page.close());
      page.setDefaultTimeout(6000);
      await page.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
      await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
      const nav = page.getByRole('navigation', { name: 'Jump to section' });
      const current = async (id, label) => {
        const marker = nav.locator('[aria-current="location"]:visible');
        await expect(marker).toHaveCount(1);
        await expect(marker).toContainText(label);
        if (!phone) await expect(marker).toHaveAttribute('href', '#' + id);
        if (phone) {
          const picker = nav.getByRole('combobox');
          await expect(picker).toContainText(label);
          await expect(picker).toHaveAccessibleName('Jump to section, current section ' + label);
        }
      };
      await page.goto('/versions/2-0');
      await page.evaluate(() => document.fonts.ready);
      await current('skins', 'Skins');
      await expect(page.locator('#registration')).toContainText('2,000 Oroberyl');
      await expect(page.locator('#rewards')).toContainText('16,500+ Oroberyl');
      await expect(page.locator('#gifts code')).toHaveText('ENDFIELDV2');
      await expect(page.locator('#skins')).toContainText('$23.99');
      await expect(page.locator('#skins')).toContainText('Regular price · 84 Origeometries or $21.99');
      await expect(page.locator('#areas img:visible')).toHaveCount(4);
      const redeem = page.getByRole('button', { name: /Redeem in game/ });
      await expect(redeem).toHaveAccessibleName(/T-Creds.*107,000.*sticker/);
      await redeem.locator('img').first().click();
      await expect(page.locator('#redeem-ENDFIELDV2')).toContainText('Platform & Account → Exchange Code');
      await redeem.press('Enter');
      await expect(page.locator('#redeem-ENDFIELDV2')).toBeHidden();
      await expect(page.locator('#reward-details')).toBeHidden();
      const picks = page.getByRole('button', { name: /Free 6★ picks/ });
      await expect(picks).toContainText('From Jan 22');
      await picks.click();
      await current('gifts', 'Rewards');
      const signup = page.locator('button[aria-controls="details-claim-details"]');
      await expect(signup.locator('img')).toHaveCount(4);
      await expect(signup).toHaveAccessibleName(/Oroberyl.*2,000.*T-Creds.*10,000/);
      await expect(page.locator('#claim-details')).toBeHidden();
      await signup.locator('img').first().click();
      await expect(page.locator('#claim-details')).toBeVisible();
      await expect(page.locator('#claim-details a')).toHaveAttribute('href', /gryphline\.com\/en-us\/news\/8984/);
      await signup.press('Enter');
      await expect(page.locator('#claim-details')).toBeHidden();
      await page.locator('button[aria-controls="details-anniversary"]').click();
      await expect(page.locator('#anniversary a')).toHaveText(['Official guide', 'Watch replay']);
      await page.getByRole('button', { name: 'Hide reward details' }).click();

      const gameplay = page.locator('#gameplay h2 button');
      await expect(gameplay).toHaveAttribute('aria-expanded', 'false');
      await gameplay.click();
      await expect(gameplay).toHaveAttribute('aria-expanded', 'true');
      await expect(gameplay).toBeInViewport();
      await current('gameplay', 'Gameplay');
      // Gameplay and the last section may share a scroll position until the reader scrolls away.
      await page.mouse.move(width / 2, 600);
      const y = await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, -400);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(y);
      const remaining = await page.evaluate(() => document.documentElement.scrollHeight - scrollY - innerHeight);
      await page.mouse.wheel(0, remaining);
      await current('program', 'More news');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await current('skins', 'Skins');

      await nav.getByRole('link', { name: 'Events', exact: true }).click();
      await expect(page.locator('#events h2')).toBeFocused();
      await current('events', 'Events');
      await page.keyboard.press('Tab');
      await expect(page.locator('#events h2 button')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#events-0')).toBeHidden();
      if (phone) {
        await current('events', 'Events');
        await nav.getByRole('combobox').click();
        const option = page.getByRole('option', { name: 'Events', exact: true });
        await expect(option.locator('[aria-current="location"]')).toBeVisible();
        await option.click();
        await expect(page.locator('#events-0')).toBeVisible();
      }
      await page.goto('/versions/2-0#equipment-1');
      await page.reload();
      await expect(page.locator('#equipment-1')).toBeFocused();
      await expect(page.locator('#equipment-1')).toBeInViewport();
      await current('equipment', 'Equipment');
      await fits(page);
    });

    test(`Endfield search, filtered return, skills and equipment at ${width} in ${theme}`, async t => {
      const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
      t.after(() => page.close());
      page.setDefaultTimeout(6000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {
        if (!request.url().startsWith('https://') || new URL(request.url()).origin === new URL(baseURL).origin || live.test(request.url())) return;
        errors.push(request.url());
      });
      await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
      await page.goto('/');
      const settings = page.getByRole('button', { name: 'Settings', exact: true });
      await settings.click();
      await page.getByRole('group', { name: 'Game server' }).getByRole('button', { name: /^Asia/ }).click();
      const clock = page.getByRole('button', { name: /^Server time/ });
      await expect(clock).toContainText('UTC+8');
      const mode = page.getByRole('button', { name: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme` });
      await expect(mode).toBeVisible();
      await mode.click();
      if (await settings.getAttribute('aria-expanded') !== 'true') await settings.click();
      await page.getByRole('button', { name: `Switch to ${theme} theme` }).click();
      await page.keyboard.press('Escape');
      await fits(page);

      await page.getByRole('button', { name: 'Search Endfield' }).click();
      const search = page.getByRole('combobox', { name: 'Search Endfield' });
      await search.fill('perlica');
      await expect(page.getByRole('option').first()).toContainText('Perlica');
      await search.press('ArrowDown');
      await search.press('Enter');
      await expect(page.getByRole('heading', { name: 'Perlica' })).toBeVisible();
      await expect(page.locator('img[alt="Perlica splash art"]')).toBeVisible();
      const studio = page.getByRole('link', { name: /3D model in Warfarin Studio/ });
      await expect(studio).toHaveAttribute('href', 'https://studio.warfarin.wiki/char?id=chr_0004_pelica');
      await expect(studio).toHaveAttribute('target', '_blank');
      await studio.focus();
      await expect(studio).toBeFocused();
      await expect(page.locator('iframe')).toHaveCount(0);
      const menu = page.getByRole('button', { name: width < 900 ? 'Open menu' : 'Database' });
      await menu.click();
      const wiki = page.getByRole('link', { name: 'SKPORT Wiki' });
      await expect(wiki).toHaveAttribute('href', 'https://wiki.skport.com/endfield');
      await expect(wiki).toHaveAttribute('target', '_blank');
      await wiki.focus();
      await expect(wiki).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      await menu.click();
      await page.getByRole('link', { name: 'Operators', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Navigation' })).toHaveCount(0);
      const field = page.getByRole('searchbox', { name: 'Search operators or skills' });
      await field.fill('no matches here');
      await page.getByRole('button', { name: 'Clear search and filters' }).click();
      const sheet = page.getByRole('button', { name: /^Filters/ });
      if (width < 720) await sheet.click();
      await page.getByRole('group', { name: 'Element' }).getByRole('button', { name: 'Electric' }).click();
      if (width < 720) {
        await page.getByRole('button', { name: 'Done' }).click();
        await expect(sheet).toBeFocused();
      }
      await expect(page).toHaveURL(/element=Electric/);
      await page.reload();
      await expect(clock).toContainText('UTC+8');
      await clock.click();
      await expect(clock).toContainText('UTC−5');
      await expect(page.locator('.roster-card').filter({ hasText: 'Kay' })).toHaveCount(0);
      const perlica = page.locator('.roster-card[href="/operators/perlica"]');
      await perlica.scrollIntoViewIfNeeded();
      const beforeY = await page.evaluate(() => scrollY);
      await perlica.click();
      await expect(page.locator('[data-skill]')).toHaveCount(4);
      await page.locator('nav[aria-label="Operator sections"] button').click();
      await page.getByRole('option', { name: 'Battle Skill', exact: true }).click();
      await expect(page.locator('#operator-battle h3')).toBeInViewport();
      await expect(page).toHaveURL(/skill=battle/);
      await page.reload();
      await expect(page.getByRole('link', { name: /Back/ })).toHaveAttribute('href', '/operators?element=Electric');
      await page.getByRole('link', { name: /Back/ }).click();
      await expect(page).toHaveURL(/operators\?element=Electric/);
      await expect.poll(async () => Math.abs(await page.evaluate(() => scrollY) - beforeY)).toBeLessThan(5);
      await fits(page);

      await field.fill('Instant Protocol Chain');
      await expect(page).toHaveURL(/q=/);
      await page.locator('.roster-card').filter({ hasText: 'Perlica' }).click();
      await expect(page.locator('#operator-combo h3')).toBeInViewport();
      await expect(page.locator('#operator-combo')).toContainText('Instant Protocol');
      await page.goBack();
      await expect(field).toHaveValue('Instant Protocol Chain');
      await page.locator('.roster-card').first().click();
      await expect(page.getByRole('link', { name: /Back/ })).toHaveAttribute('href', /q=Instant/);
      await expect(page.getByRole('heading', { name: 'Perlica' })).toBeVisible();
      await fits(page);

      if (await page.locator('[href^="/weapons?type="]').count()) {
        await expect(page.getByRole('region', { name: 'Credits' })).toContainText('JP');
        await page.getByRole('link', { name: 'Arts Unit' }).click();
        await expect(page).toHaveURL(/weapons\?type=Arts(?:%20|\+)Unit/);
        await expect(page.locator('.roster-card').first()).toContainText('Arts Unit');
        await fits(page);
        const first = page.locator('.roster-card').first();
        await first.click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('Skills · Rank 1');
        await expect(page).toHaveURL(/item=wpn_/);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(first).toBeFocused();
        await first.click();
        await page.reload();
        await expect(dialog).toContainText('Skills · Rank 1');
        await page.getByRole('link', { name: 'Compatible operators' }).click();
        await expect(page).toHaveURL(/weapons\/operators\?weapon=wpn_/);
        await expect(page.locator('.roster-card').filter({ hasText: 'Perlica' })).toHaveCount(1);
      }
      assert.deepEqual(errors, []);
    });
  }
}

for (const width of [1360, 390]) {
  test(`Artwork recovers from failures before and after hydration at ${width}`, async t => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 } });
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let failSplash = true;
    let failPortrait = false;
    const attempts = [];
    await page.route('**/endfield/splash/*.webp', route => {
      attempts.push('splash');
      return failSplash ? route.abort() : route.continue();
    });
    await page.route('**/endfield/operators/Perlica.webp', route => {
      attempts.push('portrait');
      return failPortrait ? route.abort() : route.continue();
    });

    // Hold the scripts until the server-rendered image has already failed.
    const scripts = '**/_next/static/**/*.js*';
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(scripts, async route => { await gate; await route.continue(); });
    try {
      await page.goto('/operators/perlica', { waitUntil: 'commit' });
      await page.locator('img[alt="Perlica splash art"]').waitFor({ state: 'attached', timeout: 6000 });
      // next dev hides the body until its scripts run, preventing lazy images from loading.
      if (await page.locator('style[data-next-hide-fouc]').count()) {
        await page.addStyleTag({ content: 'html body { display: block; }' });
      }
      await page.waitForFunction(() => {
        const image = document.querySelector('img[alt="Perlica splash art"]');
        return image?.complete && !image.naturalWidth;
      }, undefined, { timeout: 6000 });
    } finally {
      release();
      await page.unroute(scripts);
    }
    const portrait = page.getByRole('img', { name: 'Perlica portrait' });
    await expect(portrait).toBeVisible();
    await expect.poll(() => portrait.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await fits(page);

    failPortrait = true;
    await page.reload();
    const retry = page.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    await expect(page.locator('#operator-artwork').getByRole('status')).toContainText('Artwork unavailable');
    attempts.length = 0;
    await retry.click();
    await expect.poll(() => attempts.length).toBe(2);
    await expect(retry).toBeVisible();
    assert.deepEqual(attempts, ['splash', 'portrait']);
    failSplash = false;
    await retry.click();
    const splash = page.getByRole('img', { name: 'Perlica splash art' });
    await expect(splash).toBeVisible();
    await expect.poll(() => splash.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(retry).toHaveCount(0);
    assert.deepEqual(attempts, ['splash', 'portrait', 'splash']);
    assert.deepEqual(errors, []);
  });
}

for (const [width, theme] of [[1360, 'dark'], [360, 'light']]) {
  test(`Official headlines, keyboard categories and unavailable covers at ${width}`, async t => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    const thirdParty = [];
    await page.route('https://web-static.hg-cdn.com/**', route => {
      thirdParty.push(route.request().url());
      return route.abort();
    });
    await page.route('**/content-art/endfield-*.webp', route => route.abort());
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Story art', exact: true })).toHaveAttribute('href', '/archive?section=stories');
    await expect(page.getByRole('link', { name: 'Interactive map' })).toHaveAttribute('href', '/archive?section=maps');
    const cards = page.locator('main a[href^="https://endfield.gryphline.com/en-us/news/"]');
    const homepage = await cards.evaluateAll(links => links.map(link => link.href));
    await page.getByRole('link', { name: 'View all news' }).click();
    await expect(page).toHaveURL(/\/news$/);
    await expect(page.getByRole('link', { name: /Official news/i })).toHaveAttribute('href', 'https://endfield.gryphline.com/en-us/news');
    if (!homepage.length) return;
    await expect(cards.first()).toBeVisible();
    await fits(page);
    assert.deepEqual(await cards.evaluateAll(links => links.slice(0, 3).map(link => link.href)), homepage);
    await expect(cards.first().locator('[data-glyph="nav"]')).toBeVisible();
    await expect(cards.first()).toHaveAttribute('target', '_blank');
    await page.getByRole('tab', { name: 'All' }).press('ArrowRight');
    await expect(page).toHaveURL(/category=news/);
    await page.getByRole('tab', { name: 'News' }).press('ArrowRight');
    await expect(page).toHaveURL(/category=notices/);
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Notices' })).toHaveAttribute('aria-selected', 'true');
    const search = page.getByRole('searchbox', { name: 'Search news' });
    await search.fill('no such announcement exists here');
    await expect(page.getByRole('heading', { name: 'No matching news' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await expect(page.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    await expect(search).toHaveValue('');
    assert.deepEqual(thirdParty, []);
  });
}

for (const width of [320, 390, 1360]) {
  test(`Potential illustrations, shared zoom selection and stable captions at ${width}`, async t => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    const full = [];
    let failNext = false;
    await page.route('**/endfield/potential/*.webp', route => {
      full.push(route.request().url());
      return failNext ? route.abort() : route.continue();
    });
    await page.goto('/operators/perlica');
    const art = page.locator('#operator-artwork img');
    const next = page.getByRole('button', { name: 'Next artwork' });
    await expect(art).toHaveAttribute('alt', 'Perlica splash art');
    await expect(art).toBeVisible();
    if (!await next.count()) return t.skip('No staged potential artwork in this snapshot');
    await expect(page.getByRole('button', { name: 'Start artwork rotation' })).toBeVisible();
    assert.deepEqual(full, []);
    failNext = true;
    await next.click();
    const retry = page.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    failNext = false;
    await retry.click();
    await expect(art).toHaveAttribute('alt', /Potential 1 · The Guide/);
    await expect.poll(() => art.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    assert.equal(full.length, 2);
    await page.getByRole('button', { name: /Enlarge Perlica/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName('Perlica · Artwork');
    await expect(dialog.getByText('Artist · STAR影法师')).toBeVisible();
    const fitted = dialog.locator('#enlarged-artwork');
    const before = await fitted.boundingBox();
    await page.keyboard.press('ArrowRight');
    await expect(fitted.locator('img')).toHaveAttribute('alt', /Potential 1 · The Revelation/);
    await expect(dialog.getByText('Artist · 大明')).toBeVisible();
    await expect(dialog.getByText('3 / 5')).toBeVisible();
    assert.deepEqual(await fitted.boundingBox(), before);
    await dialog.getByRole('button', { name: 'Zoom in' }).click();
    await fitted.press('ArrowRight');
    await expect(fitted.locator('img')).toHaveAttribute('alt', /The Revelation/);
    await dialog.getByRole('button', { name: 'Fit', exact: true }).click();
    await fitted.press('ArrowRight');
    await expect(fitted.locator('img')).toHaveAttribute('alt', /Potential 3 · The Protocol/);
    await dialog.getByRole('button', { name: 'Next artwork' }).click();
    await expect(fitted.locator('img')).toHaveAttribute('alt', /Potential 5 · The Future/);
    await expect.poll(() => fitted.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await fits(page);
    if (width === 390) {
      // Rotate the open phone dialog. A stacked picker once left only 86px for this artwork.
      await page.setViewportSize({ width: 667, height: 375 });
      await expect.poll(async () => (await fitted.locator('img').boundingBox())?.width).toBeGreaterThanOrEqual(400);
      for (const control of await dialog.getByRole('button').all()) await expect(control).toBeInViewport({ ratio: 1 });
      await expect(dialog.locator('[data-current="true"]')).toContainText('Artist');
      await dialog.getByRole('button', { name: 'Previous artwork' }).click();
      await expect(fitted.locator('img')).toHaveAttribute('alt', /Potential 3/);
      await dialog.getByRole('button', { name: 'Next artwork' }).click();
      await expect(fitted.locator('img')).toHaveAttribute('alt', /Potential 5/);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Enlarge Perlica.*The Future/ })).toBeFocused();
    await next.click();
    await expect(art).toHaveAttribute('alt', 'Perlica splash art');
  });
}

/* The artwork's shutter, the rotation countdown and the rank tick (styles/core/motion.css, U5)
   paint only: every box on the page, and its height, are the same with motion on and off, and
   under reduced motion nothing animates at all. */
async function driveArtworkMotion(page, reducedMotion) {
  const played = [];
  await page.exposeFunction('motionPlayed', name => played.push(name));
  await page.addInitScript(() => document.addEventListener('animationstart', event => window.motionPlayed(event.animationName)));
  await page.goto('/operators/perlica');
  const next = page.getByRole('button', { name: 'Next artwork' });
  await expect(page.locator('#operator-artwork img')).toBeVisible();
  if (!await next.count()) return null;
  // The shutter cuts away the picture last fully in, so let the first one arrive.
  await expect.poll(() => page.locator('#operator-artwork img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  if (reducedMotion === 'no-preference') {
    // Rotating with motion on: the countdown bar is the clock, and it is running.
    const bar = page.locator('[data-ef-countdown]');
    await expect(bar).toHaveCount(1);
    assert.deepEqual(await bar.evaluate(node => node.getAnimations().map(animation => [animation.animationName, animation.playState])), [['ef-countdown', 'running']]);
  } else {
    await expect(page.locator('[data-ef-countdown]')).toHaveCount(0);
  }
  await next.click();
  await expect(page.locator('#operator-artwork img')).toHaveAttribute('alt', /Potential 1/);
  await expect.poll(() => page.locator('#operator-artwork img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('[data-ef-turn]')).toHaveCount(0);
  const rank = page.getByRole('slider', { name: 'Battle Skill rank' });
  if (await rank.count()) await rank.press('End');
  await page.waitForTimeout(700);
  if (reducedMotion === 'reduce') assert.deepEqual(await page.evaluate(() => document.getAnimations().length), 0);
  return {
    played,
    ranked: await rank.count() > 0,
    layout: await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      boxes: [...document.querySelectorAll('main *')].filter(node => !node.closest('[data-ef-countdown]')).map(node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [node.tagName, Math.round(x), Math.round(y), Math.round(width), Math.round(height), node instanceof HTMLImageElement || node.closest('[aria-hidden="true"]') ? '' : getComputedStyle(node).opacity];
      }),
    })),
  };
}

test('An operator shared from this site shows a picture the site has', async t => {
  const page = await browser.newPage({ baseURL });
  t.after(() => page.close());
  await page.goto('/operators/ardelia');
  const image = new URL(await page.locator('meta[property="og:image"]').getAttribute('content'));
  assert.equal(image.protocol, 'https:');
  assert.equal((await page.request.get(image.pathname)).status(), 200);
});

test('Endfield artwork motion is paint only and absent under reduced motion', async t => {
  const runs = {};
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1360, height: 844 }, reducedMotion });
    t.after(() => page.close());
    page.setDefaultTimeout(6000);
    runs[reducedMotion] = await driveArtworkMotion(page, reducedMotion);
    if (!runs[reducedMotion]) return t.skip('No staged potential artwork in this snapshot');
  }
  const { reduce, 'no-preference': motion } = runs;
  assert.deepEqual(reduce.played, []);
  assert.ok(motion.played.includes('ef-shutter-out-next') && motion.played.includes('ef-shutter-in-next'), motion.played.join());
  if (motion.ranked) assert.ok(motion.played.includes('ef-tick'), motion.played.join());
  assert.deepEqual(motion.layout, reduce.layout);
});

/* The eight-second rotation cuts the artwork like the reader's own step, going forward: the
   countdown bar's end (finished here rather than waited for) turns to the next picture with
   the shutter, not a bare swap. */
test('Endfield artwork rotation turns with the shutter', async t => {
  const page = await browser.newPage({ baseURL, viewport: { width: 1360, height: 844 }, reducedMotion: 'no-preference' });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  const played = [];
  await page.exposeFunction('rotationPlayed', name => played.push(name));
  await page.addInitScript(() => document.addEventListener('animationstart', event => window.rotationPlayed(event.animationName)));
  await page.goto('/operators/perlica');
  await expect(page.locator('#operator-artwork img')).toBeVisible(); // The button comes with the page's own script.
  if (!await page.getByRole('button', { name: 'Next artwork' }).count()) return t.skip('No staged potential artwork in this snapshot');
  await expect.poll(() => page.locator('#operator-artwork img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  const first = await page.locator('#operator-artwork img').getAttribute('alt');
  await page.mouse.move(0, 0);
  await page.locator('[data-ef-countdown]').evaluate(bar => bar.getAnimations().forEach(animation => animation.finish()));
  await expect(page.locator('#operator-artwork img')).not.toHaveAttribute('alt', first);
  await expect.poll(() => played.includes('ef-shutter-out-next') && played.includes('ef-shutter-in-next'), { message: played.join() }).toBe(true);
  await expect(page.locator('[data-ef-turn]')).toHaveCount(0);
});

/* The overlays (styles/core/motion.css, U2): the record dialog unfolds and the phone drawer
   unrolls on the reader's press, and under reduced motion neither plays, nothing is left in
   document.getAnimations() after either, and nothing plays at load. */
test('Endfield overlays unfold on the press only, and not at all under reduced motion', async t => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion });
    t.after(() => page.close());
    page.setDefaultTimeout(6000);
    const played = [];
    await page.exposeFunction('overlayPlayed', name => played.push(name));
    await page.addInitScript(() => document.addEventListener('animationstart', event => window.overlayPlayed(event.animationName)));
    await page.goto('/operators/perlica');
    await expect(page.locator('#operator-artwork img')).toBeVisible();
    assert.ok(!played.some(name => name === 'ef-panel-unfold' || name === 'ef-drawer-unroll'), played.join());
    await page.getByRole('button', { name: /^Enlarge / }).first().click();
    await expect(page.locator('dialog.account-dialog[open]')).toHaveCount(1);
    await page.waitForTimeout(500);
    if (reducedMotion === 'reduce') assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.account-dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.locator('dialog.ef-nav-drawer[open]')).toHaveCount(1);
    await page.waitForTimeout(500);
    if (reducedMotion === 'reduce') {
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
      assert.deepEqual(played, []);
    } else {
      assert.ok(played.includes('ef-panel-unfold') && played.includes('ef-drawer-unroll'), played.join());
    }
  }
});

test('Endfield Archive art comes forward inside its crop under the pointer, and not under reduced motion', async t => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1360, height: 844 }, reducedMotion });
    t.after(() => page.close());
    await page.goto('/archive');
    const card = page.locator('#archive-records a').first();
    const art = card.locator('img[data-ef-zoom]');
    await expect(art).toBeVisible();
    const box = () => art.evaluate(image => [image.offsetWidth, image.offsetHeight, document.documentElement.scrollHeight]);
    await page.evaluate(() => document.fonts.ready); // A late webfont rewraps the header.
    const rest = await box();
    await card.hover();
    await expect(art).toHaveCSS('scale', reducedMotion === 'reduce' ? 'none' : '1.045');
    if (reducedMotion === 'reduce') assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    assert.deepEqual(await box(), rest);
    assert.equal(await art.evaluate(image => getComputedStyle(image.parentElement).overflow), 'hidden');
    // The home's Versions poster is never animated (the art of an open banner is).
    await page.goto('/');
    await expect(page.locator('img[width="1200"]')).toHaveCount(1);
    await expect(page.locator('img[width="1200"][data-ef-zoom]')).toHaveCount(0);
  }
});

test('Endfield news and Archive pictures stand apart from the page, and alone take the hover edge', async t => {
  for (const theme of ['dark', 'light']) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1360, height: 844 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    for (const [route, cards] of [['/news', 'main a.card'], ['/archive?section=bosses', '[data-section="bosses"] > a']]) {
      await page.goto(route);
      const card = page.locator(cards).first();
      await expect(card).toBeVisible();
      // /news brings its next batch in near the foot of the page (LoadOnScroll), which this window
      // reaches at once: the height is compared only once it has held for half a second.
      await page.evaluate(async () => {
        for (let height = -1, held = 0; held < 5; await new Promise(done => setTimeout(done, 100))) {
          const now = document.documentElement.scrollHeight;
          held = now === height ? held + 1 : 0;
          height = now;
        }
      });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme === 'light'), theme === 'light');
      const read = () => card.evaluate(el => {
        const light = value => {
          const [r, g, b] = value.match(/[\d.]+/g).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
          return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
        };
        const art = getComputedStyle(el.firstElementChild), ink = getComputedStyle(el.querySelector('[data-ef-rule-ink]'));
        const plate = light(art.backgroundColor), ground = light(getComputedStyle(document.body).backgroundColor);
        return { contrast: Math.max(plate, ground) / Math.min(plate, ground), box: getComputedStyle(el).borderTopWidth, edge: art.borderTopColor, ink: ink.color, height: document.documentElement.scrollHeight };
      });
      const rest = await read();
      // The light --panel-2 was 1.03:1 of the page, so a plate with no cover was blank space.
      assert.ok(rest.contrast > 1.1, `${theme} ${route}: the plate is ${rest.contrast.toFixed(2)}:1 of the page`);
      // An edge round the whole card touched the first letter of every line under the picture.
      assert.equal(rest.box, '0px');
      assert.equal(rest.edge, 'rgba(0, 0, 0, 0)');
      await card.hover();
      const lit = await read();
      assert.equal(lit.edge, lit.ink, `${theme} ${route}: the picture's edge and the name take the same yellow`);
      assert.notEqual(lit.ink, rest.ink);
      assert.equal(lit.height, rest.height);
    }
  }
});

/* The version step (styles/core/motion.css, U3): the number types on and the title comes in
   from the pressed side on the press only (the picture's cut waits for its load, so it is not
   asserted here), nothing of it plays at load, and under reduced motion nothing plays and
   nothing is left in document.getAnimations(). */
test('Endfield version step moves on the press only, and not at all under reduced motion', async t => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1360, height: 844 }, reducedMotion });
    t.after(() => page.close());
    page.setDefaultTimeout(6000);
    const played = [];
    await page.exposeFunction('versionPlayed', name => played.push(name));
    await page.addInitScript(() => document.addEventListener('animationstart', event => window.versionPlayed(event.animationName)));
    await page.goto('/');
    const previous = page.getByRole('button', { name: 'Previous version', exact: true });
    const next = page.getByRole('button', { name: 'Next version', exact: true });
    await expect(previous).toBeVisible();
    const step = name => /^ef-(type|step-|reveal-)/.test(name);
    assert.deepEqual(played.filter(step), []);
    await (await previous.isEnabled() ? previous : next).click();
    await page.waitForTimeout(800);
    if (reducedMotion === 'reduce') {
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
      assert.deepEqual(played.filter(step), []);
    } else {
      assert.ok(played.includes('ef-type') && played.some(name => name.startsWith('ef-step-')), played.join());
    }
  }
});

for (const width of [1440, 390]) {
  test(`Operator files, language jumps, optional clips and keyboard search at ${width}`, async t => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    const clips = [];
    const subtitles = [];
    page.on('request', request => {
      if (request.url().includes('/endfield/captions/')) subtitles.push(request.url());
    });
    await page.route('https://endfield.wiki.gg/images/**', route => {
      clips.push([route.request().url(), route.request().headers().referer || '']);
      return route.abort();
    });
    await page.goto('/operators/ardelia');
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--nav-h'));
    if (!(await page.locator('#operator-voiceLines').count())) return t.skip('No operator archive in this release');
    const skills = page.locator('[data-skill]');
    assert.deepEqual(await skills.evaluateAll(rows => rows.map(row => row.dataset.skill)), ['basic', 'battle', 'combo', 'ultimate']);
    const sheet = page.locator('#operator-overview');
    await expect(sheet).toContainText('Lindsay Sheppard');
    const jump = page.locator('nav[aria-label="Operator sections"] button');
    await sheet.getByRole('button', { name: /Skills/ }).click();
    await expect(skills.first().locator('h3')).toBeInViewport();
    const rank = page.getByRole('slider', { name: 'Battle Skill rank' });
    await rank.press('End');
    await expect(rank).toHaveValue('12');
    await expect(page.locator('#operator-battle dl')).toContainText('DMG Multiplier');
    await expect(page.locator('#operator-talents')).toContainText('Friendly Presence');
    await expect(page.locator('#operator-potential')).toContainText('Potential 5');
    // Painted, not only in the document: toContainText passes on hidden words.
    for (const section of ['#operator-talents', '#operator-potential']) {
      const names = page.locator(section).locator('h3');
      assert.ok(await names.count() > 0, `${section} lists its entries`);
      for (const name of await names.all()) await expect(name).toBeVisible();
      for (const tag of await page.locator(section).locator('.label-tag').all()) await expect(tag).toBeVisible();
    }
    await jump.click();
    await page.getByRole('option', { name: 'Files', exact: true }).click();
    await expect(page).toHaveURL(/#files$/);
    const file = page.locator('#operator-files details').filter({ hasText: 'FILE 1' });
    await file.locator('summary').press('Enter');
    await expect(file).toContainText("Mr. Dolly's Game I");
    await expect(file).toHaveAttribute('open', '');
    await sheet.getByRole('button', { name: /Jump to English voice lines/ }).click();
    const voices = page.locator('#operator-voiceLines');
    await expect(voices.locator('h2')).toBeInViewport();
    await expect(voices.locator('[data-line-id]')).toHaveCount(81);
    assert.equal(clips.length, 0);
    assert.equal(subtitles.length, 0);
    await sheet.getByRole('button', { name: /Jump to Japanese voice lines/ }).click();
    await expect(voices.locator('[lang="ja"]').first()).toBeVisible();
    await expect(voices).toContainText('Kanemoto Hisako');
    assert.equal(subtitles.length, 1);
    assert.ok(subtitles[0].endsWith('chr_0025_ardelia-jp.json'));
    const query = page.getByRole('searchbox', { name: 'Search voice lines' });
    await query.fill('no matching text in this recording');
    await expect(voices.locator('[data-line-id]')).toHaveCount(0);
    await query.fill('Operation Prep 1');
    await expect(voices.locator('[data-line-id]')).toHaveCount(1);
    await voices.locator('[data-line-id] button').click();
    await expect.poll(() => clips.length).toBe(1);
    assert.match(clips[0][0], /\/Ardelia-001-JP\.ogg/);
    assert.equal(clips[0][1], '');
    await expect(voices).toContainText('Professor');
    await expect(voices.getByRole('link', { name: /Audio via Endfield Wiki/ })).toHaveAttribute('href', 'https://endfield.wiki.gg/wiki/Ardelia/Dialogue');
    const direct = page.getByRole('combobox', { name: 'Search operators', exact: true });
    if (width < 901) {
      // Ensure the scroll spy has observed the artwork before switching operators.
      // A fast keyboard pick otherwise sometimes beats the next animation frame.
      await page.evaluate(() => scrollTo(0, 0));
      await expect(jump).toContainText('Artwork');
    }
    await direct.fill('perlica');
    await direct.press('ArrowDown');
    await direct.press('Enter');
    await expect(page).toHaveURL(/\/operators\/perlica#voiceLines/);
    await expect(voices.locator('h2')).toBeInViewport();
    await expect(voices).not.toContainText('Kanemoto Hisako');
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search Endfield' }).fill('kanemoto');
    await page.getByRole('option').first().click();
    await expect(page).toHaveURL(/\/operators\/ardelia\?voice=jp#voiceLines/);
    await expect(voices.locator('[lang="ja"]').first()).toBeVisible();
    await expect(voices.locator('[data-line-id]')).toHaveCount(81);
    await fits(page);
  });
}

test('The search button shows its "/" key on a wide bar, and the key opens the search', async t => {
  const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 844 } });
  t.after(() => page.close());
  await page.goto('/operators');
  const key = page.locator('.site-nav .site-search-trigger kbd');
  await expect(key).toBeInViewport({ ratio: 1 });
  await fits(page);
  await expect(async () => {
    await page.keyboard.press('/');
    await expect(page.getByRole('combobox', { name: 'Search Endfield' })).toBeFocused({ timeout: 1000 });
  }).toPass();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1279, height: 844 });
  await expect(key).toBeHidden();
});

for (const width of [1440, 390]) {
  test(`A missing address lists where to carry on at ${width}`, async t => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    const response = await page.goto('/operators/nobody/here');
    assert.equal(response.status(), 404);
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page.locator('[data-error-frame] svg')).toHaveCSS('color', 'rgb(255, 237, 19)');
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await fits(page);
    await page.getByRole('navigation', { name: 'Where to go instead' }).getByRole('link', { name: /^Archive/ }).click();
    await expect(page).toHaveURL(/\/archive$/);
  });
}

test('An expanded information panel retains usable Perlica thumbnails on narrow desktops', async t => {
  const page = await browser.newPage({ baseURL, viewport: { width: 901, height: 640 }, reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.goto('/operators/perlica');
  await page.getByRole('button', { name: 'Widen information panel' }).click();
  await expect(page.getByRole('button', { name: 'Restore artwork width' })).toBeVisible();
  const buttons = await page.locator('#operator-art button').all();
  for (const button of buttons) {
    const rect = await button.boundingBox();
    assert.ok(rect && rect.width >= 24 && rect.height >= 24, 'Artwork navigation keeps a usable target');
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await fits(page);
});

const both = instant => ({ asia: instant, americas: instant });
const banner = (id, kind, name, start, end, operators, more = {}) => ({
  id, group: 'headhunting', kind, name, start: both(start), end: both(end), operators, ...more,
});
const earlier = [{ name: 'Ardelia', id: 'chr_0025_ardelia' }, { name: 'Forerunner', id: 'chr_9998_new' }];
const perlica = { name: 'Perlica', id: 'chr_0004_pelica' };
const calendar = {
  versions: [{
    version: '9.1', title: 'A Test Version', start: '2030-03-01T04:00:00Z', end: '2030-04-12T22:00:00Z', endExpected: true,
    notice: 'https://endfield.gryphline.com/en-us/news/1', cover: '',
    entries: [
      banner('rerun', 'RE-Factor Headhunting', 'Second Banner', '2030-03-01T04:00:00Z', '2030-04-12T22:00:00Z',
        [{ name: 'Newcomer', id: 'chr_9999_new' }], { endExpected: true }),
      banner('first', 'Chartered Headhunting', 'First Banner', '2030-03-01T04:00:00Z', '2030-03-20T16:59:00Z', [perlica], { earlier }),
      banner('later', 'Chartered Headhunting', 'Later Banner', '2030-03-20T17:00:00Z', '2030-04-12T22:00:00Z', [perlica]),
      { id: 'event', group: 'event', kind: 'Challenge Event', name: 'A Long Event', start: both('2030-03-05T04:00:00Z'), end: both('2030-03-12T04:00:00Z') },
    ],
  }, { version: '9.0', title: 'The One Before', start: '2030-01-18T04:00:00Z', end: '2030-02-28T22:00:00Z', notice: '', cover: '', entries: [
    banner('old', 'Chartered Headhunting', 'Old Banner', '2030-01-18T04:00:00Z', '2030-02-28T22:00:00Z', [perlica]),
  ] }],
};

for (const width of [1440, 390]) {
  test(`The home page and calendar show what www says is open at ${width}`, async t => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2030-03-10T12:00:00Z'));
    await page.route(/\/api\/endfield\/events/, route => route.fulfill({ ...answer, json: calendar }));
    await page.route(/\/api\/endfield\/news/, route => route.fulfill({ ...answer, json: { posts: [
      { id: '9001', title: 'A post newer than this build', category: 'news', date: '2030-03-09', cover: '', url: 'https://endfield.gryphline.com/en-us/news/9001', sticky: false },
      { id: '9002', title: 'Not an official link', category: 'news', date: '2030-03-09', cover: '', url: 'https://example.com/', sticky: false },
    ] } }));
    await page.goto('/');
    const names = page.locator('main h3');
    // The new operator's banner first; neither one over nor one to come.
    await expect(names).toHaveText(['First Banner', 'Second Banner']);
    await expect(page.getByRole('list', { name: 'Rate-up operators' }).first().getByRole('link', { name: /Perlica/ })).toHaveAttribute('href', '/operators/perlica');
    // The art shows the name; with no art, the placeholder does.
    await expect(page.locator('main a[aria-label^="First Banner"]').getByText('First Banner')).toBeVisible();
    // The last two rate-ups, still in the Chartered banner: named and linked, and smaller than the new one.
    const still = page.getByRole('list', { name: 'Earlier rate-up operators still available' });
    await expect(still).toHaveCount(1);
    await expect(still.getByRole('listitem')).toHaveText([/Ardelia/, /^Forerunner$/]);
    await expect(still.getByRole('link', { name: /Ardelia/ })).toHaveAttribute('href', '/operators/ardelia');
    const size = async list => (await list.locator('[data-ef-card]').first().boundingBox()).width;
    assert.ok(await size(page.getByRole('list', { name: 'Rate-up operators' }).first()) >= 1.5 * await size(still));
    // The game's card, tall: named at rest, its class opening on hover; the roster portrait stands in for a missing one.
    const card = page.getByRole('link', { name: /Perlica/ }).first();
    const box = await card.boundingBox();
    assert.ok(box.height >= 1.7 * box.width, `A tall card, not ${box.width} by ${box.height}`);
    await expect.poll(() => card.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(card.locator('.op-name')).toBeVisible();
    const word = card.locator('[data-ef-card-word]').first();
    await expect(word).not.toHaveCSS('clip-path', 'inset(0px)');
    await card.hover();
    await expect(word).toHaveCSS('clip-path', 'inset(0px)');
    // An operator this build has no record of is named, with no dead link.
    await expect(page.getByText('Newcomer')).toBeVisible();
    await expect(page.getByRole('link', { name: /Newcomer/ })).toHaveCount(0);
    await expect(page.locator('[data-ef-card]', { hasText: 'Newcomer' })).toHaveCount(0); // Nor a card's hover.
    await expect(page.getByText('Ends in 10 days')).toBeVisible();
    await expect(page.getByText('Ends in about 33 days')).toBeVisible();
    await expect(page.getByRole('link', { name: /A post newer than this build/ })).toBeVisible();
    await expect(page.getByText('Not an official link')).toHaveCount(0);
    await fits(page);

    await page.getByRole('link', { name: 'First Banner: dates and details' }).click();
    const dialog = page.getByRole('dialog', { name: 'First Banner' });
    await expect(dialog).toContainText('Mar 20, 11:59 server time');
    await expect(dialog.getByRole('list', { name: 'Earlier rate-up operators still available' }).getByRole('listitem')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/calendar$/);
    const board = page.getByRole('region', { name: 'Version 9.1 timeline' });
    await expect(board.getByRole('button')).toHaveCount(4);
    await expect(board.getByText('Now', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Coming up' }).locator('..').getByRole('button')).toHaveText([/Later Banner/]);
    await fits(page);
    await page.getByRole('combobox', { name: 'Version' }).click();
    await page.getByRole('option', { name: /The One Before/ }).click();
    await expect(page.getByRole('region', { name: 'Version 9.0 timeline' }).getByRole('button')).toHaveText([/Old Banner/]);
    await expect(page.getByRole('heading', { name: 'Open now' })).toHaveCount(0);
    assert.deepEqual(errors, []);
  });
}

test('An Endfield ad shows in its own places, marked as one, and none is drawn without a campaign', async t => {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.goto('/weapons');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.sponsored-slot')).toHaveCount(0);
  const art = { image: new URL('/essential-icons/Arkpedia.webp', baseURL).href, width: 900, height: 200, alt: 'A test banner' };
  const campaign = { id: 'test', sponsor: 'Sponsor', status: 'active', url: 'https://example.com/', placements: ['home', 'header'], startAt: null, endAt: null, ...art, mainArtwork: art };
  const asked = [];
  await page.route(/\/api\/sponsor-campaigns/, route => {
    asked.push(new URL(route.request().url()).search);
    return route.fulfill({ ...answer, json: { version: 1, campaigns: [{ ...campaign, edition: 'endfield' }, { ...campaign, id: 'arknights' }] } });
  });
  await page.reload();
  const link = page.getByRole('link', { name: /A test banner \(sponsored link to Sponsor/ });
  await expect(link).toHaveAttribute('rel', /sponsored/);
  await expect(page.locator('[data-sponsor-campaign="arknights"]')).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('main .sponsored-slot--home')).toBeVisible();
  assert.ok(asked.length && asked.every(search => search === '?edition=endfield'));
});

test('A weapon stands beside the operators who can use it, and can be changed there', async t => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 360, height: 780 }]) {
    const page = await browser.newPage({ baseURL, viewport, reducedMotion: 'reduce' });
    t.after(() => page.close());
    await page.goto('/weapons?rarity=6');
    // The filter is read from the address after the first paint.
    await expect(page.locator('#main .roster-card').first()).toHaveAttribute('href', /rarity=6/);
    await page.locator('#main .roster-card').first().click();
    const name = await page.getByRole('dialog').locator('h2 span').first().innerText();
    await page.getByRole('link', { name: 'Compatible operators' }).click();
    await expect(page).toHaveURL(/\/weapons\/operators\?weapon=/);
    const weapon = page.locator('main section').first(), tiles = page.locator('main .roster-card');
    await expect(weapon.locator('h2').first()).toContainText(name, { ignoreCase: true });
    await expect(tiles.first()).toBeVisible();
    const [left, right] = [await weapon.boundingBox(), await tiles.first().boundingBox()];
    if (viewport.width > 900) assert.ok(left.x + left.width <= right.x && Math.abs(left.y - right.y) < 6);
    else assert.ok(left.y + left.height <= right.y);
    assert.equal(await weapon.locator('h2').first().evaluate(h => h.scrollWidth > h.clientWidth), false);

    // The skills are long and not what the page is for: one press away, at every width.
    await expect(weapon.getByText('Skills · Rank 1')).toBeHidden();
    await page.getByRole('button', { name: 'Show skills' }).click();
    await expect(weapon.getByText('Skills · Rank 1')).toBeVisible();
    await page.getByRole('button', { name: 'Hide skills' }).click();

    // A filter keeps the weapon in the address, across a reload too.
    const field = page.getByRole('searchbox'), all = await tiles.count();
    await field.fill('zzz');
    await expect(page).toHaveURL(/weapon=wpn_.*q=zzz/);
    await page.reload();
    await expect(weapon.locator('h2').first()).toContainText(name, { ignoreCase: true });
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await expect(tiles).toHaveCount(all);
    // One that fits nobody with the next weapon is dropped by the change below.
    await field.fill(await tiles.first().locator('.op-name').evaluate(el => el.firstChild.textContent));
    await expect(page).toHaveURL(/q=/);

    await page.getByRole('button', { name: /^Change weapon/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose a weapon' });
    await dialog.getByRole('button', { name: 'Handcannon' }).click();
    const other = dialog.getByRole('link').first(), picked = await other.locator('.op-name').innerText();
    await other.click();
    await expect(dialog).toHaveCount(0);
    await expect(weapon.locator('h2').first()).toContainText(picked, { ignoreCase: true });
    await expect(tiles.first()).toBeVisible();
    await expect(page).not.toHaveURL(/q=/);
    await tiles.first().click();
    await expect(page).toHaveURL(/\/operators\/[a-z]/);
    await page.locator('.back-btn').click();
    await expect(weapon.locator('h2').first()).toContainText(picked, { ignoreCase: true });
    // Back from here is the list as it was left, not each weapon tried.
    await page.locator('.back-btn').click();
    await expect(page).toHaveURL(/\/weapons\?(?=.*rarity=6)/);
  }
});

test('The weapon page without a weapon offers the picker, and keeps the keyboard on what was picked', async t => {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => page.close());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const path of ['/weapons/operators', '/weapons/operators?weapon=nope']) {
    await page.goto(path);
    await page.getByRole('button', { name: 'Choose a weapon' }).press('Enter');
    await page.getByRole('dialog').getByRole('link').first().press('Enter');
    await expect(page.getByRole('button', { name: /^Change weapon/ })).toBeFocused();
    await expect(page.locator('main .roster-card').first()).toBeVisible();
  }
  assert.deepEqual(errors, []);
});
