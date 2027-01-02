import { expect, test, type Page } from '@playwright/test';
import { showFullScript } from './storyScriptFixture';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { STORY_TERMS_KEY } from '../../lib/story/storyTerms';
import { storyTimingFixture } from './storyTimingFixture';

const url = '/story/read?chapter=main_0&part=0#line-0';
const settings = (page:Page) => page.getByRole('dialog', { name:'Reading settings' });
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const term = (page:Page, id:string) => page.locator('[data-story-term="' + id + '"]');
const stored = (page:Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]').sort(), STORY_TERMS_KEY);

async function select(page:Page, option:string) {
  await button(page, 'Reading settings').click();
  await settings(page).getByRole('combobox', { name:'Key terms' }).click();
  await page.getByRole('option', { name:option, exact:true }).click();
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  await storyTimingFixture(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { configurable:true, value:undefined }));
  const rows = parseNativeStory([
    '[name="Guide"]Terra, <i>Terra</i>.',
    '[name="Guide"]Rhodes Island and Terra.',
    '[name="Guide"]Blacksteel.',
    '[Decision(options="Left;Right",values="1;2")]',
    '[Predicate(references="1")]',
    '[name="Guide"]Oripathy.',
    '[Predicate(references="2")]',
    '[name="Guide"]Catastrophe.',
    '[Predicate]',
    '[name="Guide"]Nothing more.',
  ].join('\n'));
  rows[2].textAt = 5;
  await page.route('**/story-reader/main_0/0.json', route => route.fulfill({
    json:rows, headers:{ 'Access-Control-Allow-Origin':'*' },
  }));
});

test('definitions open on hover, tap or keyboard without advancing, stealing arrows or changing text', async ({ page, isMobile }) => {
  await page.goto(url);
  const first = term(page, 'terra');
  const tip = page.getByRole('tooltip');
  await expect(first).toHaveCount(1);
  await expect(page.locator('[data-line="0"]')).toHaveText('Terra, Terra.');
  if (isMobile) await first.tap();
  else await first.hover();
  await expect(tip).toBeInViewport();
  await expect(tip).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(tip).toContainText('The world where the story takes place.');
  await expect(page).toHaveURL(/#line-0$/);
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await first.focus();
  await first.press('Space');
  await expect(tip).toBeVisible();
  await expect(page).toHaveURL(/#line-0$/);
  await page.keyboard.press('ArrowRight');
  await expect(term(page, 'rhodes')).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect(tip).toHaveCount(0);
  await select(page, 'Every mention');
  await expect(first).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(first).toHaveCount(2);
  await expect.poll(() => stored(page)).toEqual(['rhodes','terra']);
  await select(page, 'Only new terms');
  await page.reload();
  await expect(page.locator('[data-line="0"]')).toBeVisible();
  await expect(first).toHaveCount(0);
  await select(page, 'Off');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="1"]')).toBeVisible();
  await expect(page.locator('[data-story-term]')).toHaveCount(0);
});

test('the term index ignores skips, unrevealed text, log matches, Script previews and the unchosen branch', async ({ page }) => {
  await page.goto(url);
  await expect(term(page, 'terra')).toBeVisible();
  await button(page, 'Dialogue log').click();
  await page.getByRole('searchbox').fill('Blacksteel');
  await expect(page.getByRole('dialog').locator('ol')).toContainText('Blacksteel');
  await page.getByRole('searchbox').press('Escape');
  await page.keyboard.press('Escape');
  await button(page, 'Script').click();
  await showFullScript(page);
  await expect(page.locator('[data-reader-transcript]')).toContainText('Blacksteel');
  await expect(term(page, 'terra').first()).toBeVisible();
  expect(await stored(page)).toEqual(['terra']);
  await button(page, 'Scene').click();
  await page.keyboard.press('ArrowRight');
  await expect(term(page, 'rhodes')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-reader-dialogue]')).toHaveCSS('animation-delay', '5s');
  await expect(term(page, 'blacksteel')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await page.locator('[data-answer="1"]').click();
  await expect(term(page, 'catastrophe')).toBeVisible();
  await button(page, 'Reading settings').click();
  const dialog = settings(page);
  await dialog.getByText('Terms encountered', { exact:true }).click();
  const index = dialog.locator('details ul');
  await expect(index.locator('li')).toHaveCount(3);
  await expect(index).not.toContainText('Blacksteel');
  await expect(index.locator('b')).toHaveText(['Catastrophe','Rhodes Island','Terra']);
  expect(await stored(page)).toEqual(['catastrophe','rhodes','terra']);
});

test('new place and club definitions never add names from inside a definition', async ({ page }) => {
  await page.route('**/story-reader/main_0/0.json', route => route.fulfill({
    json:[{ kind:'narration', text:'Bolívar. Pinus Sylvestris Knightclub. A siesta.' }],
    headers:{ 'Access-Control-Allow-Origin':'*' },
  }));
  await page.goto(url);
  await expect(term(page, 'pinus-sylvestris')).toHaveText('Pinus Sylvestris Knightclub');
  await term(page, 'bolivar').click();
  await expect(page.getByRole('tooltip')).toContainText('Dossoles');
  await page.keyboard.press('Escape');
  await button(page, 'Reading settings').click();
  await settings(page).getByText('Terms encountered', { exact:true }).click();
  await expect(settings(page).locator('details ul b')).toHaveText(['Bolívar', 'Pinus Sylvestris']);
  expect(await stored(page)).toEqual(['bolivar','pinus-sylvestris']);
});

test('the term filter recognizes encountered names in all five languages without revealing unseen definitions', async ({ page }) => {
  const ids = ['aegir','arts-unit','dublinn','glasgow','higashi','lmd','notarial-hall','sankta','terra','yumen'];
  await page.addInitScript(({ key, ids }) => localStorage.setItem(key, JSON.stringify(ids)), { key:STORY_TERMS_KEY, ids });
  await page.setViewportSize({ width:320, height:568 });
  await page.goto(url);
  await expect(term(page, 'terra')).toBeVisible();
  await button(page, 'Reading settings').click();
  const dialog = settings(page);
  await dialog.getByText('Terms encountered', { exact:true }).press('Enter');
  const filter = dialog.getByRole('searchbox', { name:'Filter encountered terms' });
  const names = dialog.locator('details ul b');
  await expect(names).toHaveCount(ids.length);
  for (const [query, name] of [['aegir','Ægir'], ['アーツユニット','Arts Unit'], ['더블린','Dublinn'],
    ['龙门币','LMD'], ['玉門','Yumen']]) {
    await filter.fill(query);
    await expect(names).toHaveText([name]);
    await expect(filter).toBeInViewport();
  }
  await filter.fill('Sarkaz');
  await expect(names).toHaveCount(0);
  await expect(dialog.getByText('No matching terms.')).toBeVisible();
  await filter.press('Escape');
  await expect(filter).toHaveValue('');
  await expect(filter).toBeFocused();
  await expect(names).toHaveCount(ids.length);
  await filter.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#line-0$/);
  expect(await stored(page)).toEqual(ids);
});

test('terms below the visible paragraph wait for a scroll and Off stops new entries', async ({ page }) => {
  await page.setViewportSize({ width:320, height:568 });
  const rows = parseNativeStory([
    '[name="Guide"]Terra. ' + 'Another sentence. '.repeat(100) + 'Oripathy.',
    '[name="Guide"]Lungmen.',
    '[name="Guide"]The end.',
  ].join('\n'));
  await page.route('**/story-reader/main_0/0.json', route => route.fulfill({
    json:rows, headers:{ 'Access-Control-Allow-Origin':'*' },
  }));
  await page.goto(url);
  await expect(term(page, 'terra')).toBeVisible();
  await expect.poll(() => stored(page)).toEqual(['terra']);
  await page.locator('[data-reader-dialogue]').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(term(page, 'oripathy')).toBeInViewport();
  await expect.poll(() => stored(page)).toEqual(['oripathy','terra']);
  await select(page, 'Off');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="1"]')).toHaveText('Lungmen.');
  await page.reload();
  await expect(page.locator('[data-line="1"]')).toHaveText('Lungmen.');
  await button(page, 'Reading settings').click();
  await expect(settings(page).getByRole('combobox', { name:'Key terms' })).toHaveText('Off');
  expect(await stored(page)).toEqual(['oripathy','terra']);
});
