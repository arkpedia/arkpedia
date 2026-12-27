import { expect, test } from '@playwright/test';
import { ENDFIELD_POLL, endfieldCards } from '../../lib/polls/endfield';
import { defaultPollSettings, publicPoll, type PollSettings } from '../../lib/polls/settings';

test.beforeEach(async ({ page }) => {
  await page.route('**/endfield/polls/thumb/**', route => route.fulfill({
    contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="384" height="163"><path fill="red" d="M0 0h384v163H0z"/></svg>',
  }));
});

for (const theme of ['dark','light']) test(`unhide Endfield and submit artwork picks (${theme})`, async ({page}) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  const settings = defaultPollSettings();
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia.pull-poll.v1', '{"sentinel":{}}');
    localStorage.setItem('arkpedia.pull-poll.sync.v1', '1');
  });
  const url = '/polls/endfield-pull-or-skip';
  const ballot = {owner:null, revision:0, choices:{}};
  let reads = 0;
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({json:{pageProps:{catalog:null},__N_SSP:true}}));
  await page.route('**/api/dashboard/polls', route => {
    if (route.request().method() === 'GET') return route.fulfill({json:settings});
    const edit = route.request().postDataJSON() as PollSettings;
    expect(edit.id).toBe(ENDFIELD_POLL);
    Object.assign(settings.find(s => s.id === edit.id)!, edit, {revision:edit.revision + 1});
    return route.fulfill({json:settings.find(s => s.id === edit.id)});
  });
  await page.route('**/api/polls/settings', route => route.fulfill({json:Object.fromEntries(
    settings.filter(s => s.visible).map(s => [s.id, publicPoll(s, Date.now())])
  )}));
  await page.route('**/api/cloud-account/polls/endfield-pull-or-skip*', route => {
    reads++;
    if (route.request().url().includes('view=results')) return route.fulfill({json:{
      ballots:1, banners:[{id:endfieldCards[0].id,answers:1,pull:1,maybe:0,skip:0}], operators:[]
    }});
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON().choices).toEqual({[endfieldCards[0].id]:{$banner:1}});
      Object.assign(ballot, {choices:route.request().postDataJSON().choices,revision:1});
    }
    return route.fulfill({json:ballot});
  });
  await page.goto(url);
  await expect(page.getByText('This poll is unavailable.')).toBeVisible();
  expect(reads).toBe(0);
  await page.evaluate(() => (window as unknown as {next:{router:{push:(path:string)=>Promise<void>}}}).next.router.push('/dashboard/campaigns?tab=polls'));
  await page.getByRole('form',{name:'Pull or Skip – Endfield 1.7 & 2.0 Livestream'}).getByRole('button',{name:'Unhide poll'}).click();
  await expect(page.getByText('Poll is public.')).toBeVisible();
  await page.goto('/polls');
  const arknights = page.getByRole('region',{name:'Pull or Skip',exact:true});
  const endfield = page.getByRole('region',{name:'Pull or Skip – Endfield 1.7 & 2.0 Livestream'});
  await expect(endfield.getByRole('heading')).toBeVisible();
  const accent = (el:Element) => getComputedStyle(el).getPropertyValue('--teal-fill').trim().toLowerCase();
  expect(await endfield.evaluate(accent)).toBe('#ffeb23');
  expect(await arknights.evaluate(accent)).not.toBe('#ffeb23');
  const a = (await arknights.boundingBox())!, b = (await endfield.boundingBox())!;
  if (page.viewportSize()!.width >= 960) {
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(b.x).toBeGreaterThan(a.x + a.width);
  } else {
    expect(b.y).toBeGreaterThan(a.y + a.height);
    expect(Math.abs(a.x - b.x)).toBeLessThan(2);
  }
  await endfield.getByRole('link',{name:'Make your picks'}).click();
  await expect(page.getByRole('heading',{level:1})).toHaveText('Pull or Skip – Endfield 1.7 & 2.0 Livestream');
  await expect(page.locator('main img[src*="Oroberyl.png"]')).toHaveCount(1);
  await expect(page.locator('main img[src*="Chartered_HH_Permit.png"]')).toHaveCount(10);
  const cards = page.getByRole('main').getByRole('article');
  await expect(cards).toHaveCount(9);
  await expect(cards.locator('a img')).toHaveCount(9);
  await expect(cards.getByRole('heading')).toHaveCount(0);
  await expect(cards.locator('.poll-portrait')).toHaveCount(0);
  await expect(page.getByText('Lineup still classified')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Import plan'})).toHaveCount(0);
  await expect(cards.first().getByRole('img')).toHaveAttribute('src', /^https:\/\/assets\.arkpedia\.net\/.+\/endfield\/polls\/thumb\/HXpPPBObIAAPMeX\.webp$/);
  await expect(cards.first().getByRole('link')).toHaveAttribute('href', /^https:\/\/assets\.arkpedia\.net\/.+\/endfield\/polls\/HXpPPBObIAAPMeX\.jpg$/);
  const pull = cards.first().getByRole('button',{name:'Pull',exact:true});
  await pull.focus();
  await pull.press('Enter');
  await expect(pull).toHaveAttribute('aria-pressed','true');
  await expect(cards.first().locator('.poll-stamp')).toBeVisible();
  await expect(cards.first().getByRole('button')).toHaveCount(3);
  await page.getByRole('button',{name:'Send it'}).click();
  await page.getByRole('button',{name:'Submit anonymously'}).click();
  await page.getByRole('dialog',{name:'Successfully submitted'}).getByRole('button',{name:'Done'}).click();
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.pull-poll.v1'))).toBe('{"sentinel":{}}');
  await page.reload();
  await expect(pull).toHaveAttribute('aria-pressed','true');
  await page.getByRole('tab',{name:'Results'}).click();
  await expect(page.getByText(/1 player has shared/)).toBeVisible();
  await expect(cards.getByRole('heading')).toHaveCount(0);
  await page.getByRole('button',{name:'Detailed',exact:true}).click();
  await expect(cards.getByRole('heading')).toHaveCount(0);
  await expect(cards.first()).toContainText('100%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('Endfield results appear only once voting closes', async ({page}) => {
  const start = Date.UTC(2026, 10, 24, 12);
  const closesAt = start + 60_000;
  let now = start;
  const settings = {...defaultPollSettings().find(poll=>poll.id===ENDFIELD_POLL)!, visible:true, results:'closed' as const, closesAt};
  await page.addInitScript(savedAt => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt })), start);
  await page.clock.install({time:new Date(start)});
  await page.route('**/api/polls/settings', route=>route.fulfill({json:{[ENDFIELD_POLL]:publicPoll(settings,now)}}));
  let resultsReads = 0;
  let writes = 0;
  await page.route('**/api/cloud-account/polls/endfield-pull-or-skip*', route=>{
    if (route.request().method() === 'PUT') { writes++; return route.fulfill({status:403,json:{error:'Voting has closed.'}}); }
    if (route.request().url().includes('view=results')) {
      resultsReads++;
      return route.fulfill({json:{ballots:0,banners:[],operators:[]}});
    }
    return route.fulfill({json:{owner:null,revision:0,choices:{}}});
  });
  await page.goto('/polls');
  await expect(page.locator('time')).toHaveAttribute('datetime',new Date(closesAt).toISOString());
  await expect(page.getByText(/Results will appear after voting closes/)).toBeVisible();
  await expect(page.getByRole('link',{name:'Make your picks'})).toBeVisible();
  await expect(page.getByRole('link',{name:/results/i})).toHaveCount(0);
  await page.goto('/polls/endfield-pull-or-skip?view=results');
  await expect(page.getByRole('button',{name:'Pull',exact:true}).first()).toBeVisible();
  await expect(page.getByRole('tab',{name:'Results'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Export results'})).toHaveCount(0);
  expect(resultsReads).toBe(0);
  now = closesAt;
  await page.clock.fastForward(60_000);
  await expect(page.getByText('Voting is closed.')).toBeVisible();
  await expect(page.getByRole('tab',{name:'Results'})).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('tab',{name:'Your picks'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Send it'})).toHaveCount(0);
  await expect(page.getByText(/0 players have shared/)).toBeVisible();
  await expect(page.getByText('No votes were recorded.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Export results'})).toBeDisabled();
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(0);
  await page.getByRole('tab',{name:'Your picks'}).click();
  await expect(page.getByText('Voting is closed.')).toBeVisible();
  const pull = page.getByRole('main').getByRole('article').first().getByRole('button',{name:'Pull',exact:true});
  await pull.click();
  await expect(pull).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Send it',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Save as image',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'My pull plan',exact:true});
  await expect(dialog.getByRole('button',{name:'Download PNG',exact:true})).toBeEnabled({timeout:20000});
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  expect(writes).toBe(0);
  await page.goto('/polls');
  await expect(page.getByRole('heading',{name:'Recent results',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'View results'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Your picks'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Make your picks'})).toHaveCount(0);
  now += 7*24*60*60*1000;
  await page.clock.fastForward(30_000);
  const archive = page.getByRole('region',{name:'Previous results'});
  await expect(archive.getByRole('link',{name:'View results'})).toBeVisible();
  await archive.getByRole('link',{name:'Your picks'}).click();
  await expect(page).toHaveURL(/\/polls\/endfield-pull-or-skip\?view=vote/);
  await expect(page.getByText('Voting is closed.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Send it',exact:true})).toBeDisabled();
  await expect(pull).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

for (const theme of ['dark','light']) test(`closed Endfield poll with hidden results still allows local picks and image export (${theme})`, async ({page}) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  const closesAt = Date.now() - 60_000;
  const settings = {...defaultPollSettings().find(poll=>poll.id===ENDFIELD_POLL)!, visible:true, results:'hidden' as const, closesAt};
  let writes = 0;
  await page.route('**/api/polls/settings', route=>route.fulfill({json:{[ENDFIELD_POLL]:publicPoll(settings, Date.now())}}));
  await page.route('**/api/cloud-account/polls/endfield-pull-or-skip*', route=>{
    if (route.request().method() === 'PUT') { writes++; return route.fulfill({status:403,json:{error:'Voting has closed.'}}); }
    return route.fulfill({json:{owner:null,revision:0,choices:{}}});
  });
  await page.goto('/polls');
  const card = page.getByRole('region',{name:'Pull or Skip – Endfield 1.7 & 2.0 Livestream'});
  await expect(card.getByText('Results hidden')).toBeVisible();
  await card.getByRole('link',{name:'Your picks',exact:true}).click();
  await expect(page.getByText('Voting is closed. Results are hidden.')).toBeVisible();
  await expect(page.getByRole('tab',{name:'Results'})).toHaveCount(0);
  const firstPull = page.getByRole('main').getByRole('article').first().getByRole('button',{name:'Pull',exact:true});
  await firstPull.click();
  await expect(firstPull).toHaveAttribute('aria-pressed','true');
  const send = page.getByRole('button',{name:'Send it',exact:true});
  await expect(send).toBeVisible();
  await expect(send).toBeDisabled();
  await page.getByRole('button',{name:'Save as image',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'My pull plan',exact:true});
  await expect(dialog.getByRole('button',{name:'Download PNG',exact:true})).toBeEnabled({timeout:20000});
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  expect(writes).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

for (const theme of ['dark', 'light']) test(`archived Endfield results rank artwork by pull share and export the breakdown (${theme})`, async ({ page }) => {
  const policy = { open: false, featured: false, results: true, resultsAfterClose: false, closesAt: 1797058800000 };
  const [first, second, third, fourth] = endfieldCards;
  const banners = [
    { id: first.id, answers: 37, pull: 12, maybe: 16, skip: 9 },
    { id: second.id, answers: 100, pull: 32, maybe: 34, skip: 34 },
    { id: third.id, answers: 20, pull: 18, maybe: 0, skip: 2 },
    { id: fourth.id, answers: 30, pull: 27, maybe: 3, skip: 0 },
  ];
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  await page.route('**/api/polls/settings', route => route.fulfill({ json: { [ENDFIELD_POLL]: policy } }));
  await page.route('**/api/cloud-account/polls/endfield-pull-or-skip*', route => route.fulfill({
    json: route.request().url().includes('view=results') ? { ballots: 100, banners, operators: [] }
      : { owner: null, revision: 1, choices: { [first.id]: { $banner: -1 } } },
  }));
  await page.goto('/polls');
  const archive = page.getByRole('region', { name: 'Previous results' });
  await expect(archive.getByText('Highest pull rates')).toBeVisible();
  await expect(archive.locator('figcaption')).toHaveText(['#1 90%', '#1 90%', '#3 32.4%']);
  await expect(archive.locator('img').first()).toHaveAttribute('alt', third.description);
  await archive.getByRole('link', { name: 'View results' }).press('Enter');
  const cards = page.getByRole('tabpanel').getByRole('article');
  await expect(cards).toHaveCount(9);
  await expect(cards.nth(0).locator('img')).toHaveAttribute('alt', third.description);
  await expect(cards.nth(1).locator('img')).toHaveAttribute('alt', fourth.description);
  await expect(cards.nth(2)).toContainText('37 answers');
  await expect(cards.nth(2)).toContainText('You: maybe');
  await expect(cards.nth(2).locator('dt')).toHaveText(['Pull', 'Maybe', 'Skip']);
  await expect(cards.nth(2).locator('dd')).toHaveText(['32.4%', '43.2%', '24.3%']);
  await expect(cards.nth(3)).toContainText('#4');
  await expect(cards.nth(4)).toContainText('No answers');
  await expect(cards.nth(4)).not.toContainText('%');
  const detailed = page.getByRole('button', { name: 'Detailed', exact: true });
  await detailed.press('Enter');
  await expect(detailed).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.nth(2).locator('dd span')).toHaveText(['12', '16', '9']);
  await page.getByRole('button', { name: 'Export results' }).click();
  const preview = page.getByRole('dialog', { name: 'Community poll results' });
  await expect(preview.getByRole('button', { name: 'Download PNG' })).toBeEnabled();
  await expect(preview.getByRole('img')).toHaveAccessibleDescription(/#1 by pull rate, 20 answers, Pull 90%.*#3 by pull rate, 37 answers, Pull 32.4%/);
  await expect(preview.getByText('Include off-banner limited operators')).toHaveCount(0);
  await preview.getByRole('button', { name: 'Single illustration' }).click();
  await expect(preview.locator('canvas')).toHaveAttribute('width', '1080');
  await preview.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.getByRole('tabpanel').getByRole('link', { name: 'Community polls' }).click();
  await expect(archive.getByText('Highest pull rates')).toBeVisible();
});

test('recent Endfield results recover from an unavailable aggregate without inventing leaders', async ({ page }) => {
  const policy = { open: false, featured: true, results: true, resultsAfterClose: false, closesAt: 1797058800000 };
  await page.route('**/api/polls/settings', route => route.fulfill({ json: { [ENDFIELD_POLL]: policy } }));
  let available = false;
  await page.route('**/api/cloud-account/polls/endfield-pull-or-skip*', route => {
    if (!route.request().url().includes('view=results')) return route.fulfill({ json: { owner: null, revision: 0, choices: {} } });
    if (!available) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: { ballots: 2, banners: [{ id: endfieldCards[3].id, answers: 2, pull: 1, maybe: 0, skip: 1 }], operators: [] } });
  });
  await page.goto('/polls');
  const recent = page.getByRole('region', { name: /Pull or Skip – Endfield/ });
  await expect(recent.getByText('Could not load results.')).toBeVisible();
  await expect(recent.locator('figure')).toHaveCount(0);
  await recent.getByRole('link', { name: 'View results' }).click();
  const retry = page.getByRole('button', { name: 'Retry results' });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  available = true;
  await retry.click();
  await expect(page.getByRole('article').first().locator('dd')).toHaveText(['50%', '0%', '50%']);
  await expect(page.locator('.poll-stamp')).toHaveCount(0);
  await page.goBack();
  await expect(recent.locator('figcaption')).toHaveText(['#1 50%']);
  await expect(recent.locator('img')).toHaveAttribute('alt', endfieldCards[3].description);
});
