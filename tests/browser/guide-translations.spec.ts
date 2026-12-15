import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import type { GuideDocument, GuideField, GuideRosterRow } from '../../lib/dashboard/operatorGuide';
import { guideTextKey, guideTranslationLines, type ContentTranslation, type GuideTranslationDocument } from '../../lib/i18n/guideText';
import { expectAdminView, openAdmin } from './admin-shell';

// Written guides in a site language. This copy of the site has no account database, so the
// preview link's language reads the AI drafts shipped with the app.
const drafts = JSON.parse(fs.readFileSync('lib/i18n/guide-drafts/ja.json', 'utf8')) as Record<string, Record<string, string>>;
const sources = JSON.parse(fs.readFileSync('lib/i18n/guide-drafts/sources.json', 'utf8')) as Record<string, Record<string, string>>;

test('the operator page shows a guide line in the language only beside the English it translates', async ({ page }) => {
  const [key, japanese] = Object.entries(drafts.char_003_kalts)[0];
  const english = sources.char_003_kalts[key];
  const line = page.locator('[class*="masteryGrid"] article p').filter({ hasText: japanese.slice(0, 20) });
  await page.goto("/operators/Kal'tsit?lang=ja");
  await expect(line).toHaveAttribute('lang', 'ja');
  // A translation filed under other English (the guide was edited since) is never shown for it.
  await page.route('**/api/guide-text*', route => route.fulfill({ json: { lines: { [guideTextKey(key.split(':')[0], `${english} Edited.`)]: japanese } } }));
  await page.goto("/operators/Kal'tsit?lang=ko");
  // The server's HTML is the English, so the checks below pass before the page has asked for
  // its lines. Wait for the answer: then they test the translation, and the Japanese page's own
  // request cannot land after the English reader's listener below starts.
  const answered = page.waitForResponse(response => response.url().includes('/api/guide-text?lang=ja'));
  await page.goto("/operators/Kal'tsit?lang=ja");
  await answered;
  await expect(page.locator('[class*="masteryGrid"] article p').filter({ hasText: english.slice(0, 30) })).not.toHaveAttribute('lang', /./);
  await expect(line).toHaveCount(0);
  // English readers ask for nothing.
  const asked: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/guide-text')) asked.push(request.url()); });
  await page.goto("/operators/Kal'tsit?lang=en");
  await expect(page.locator('[class*="masteryGrid"] article p').filter({ hasText: english.slice(0, 30) })).toBeVisible();
  expect(asked).toEqual([]);
});

const roster: GuideRosterRow[] = [{ name: 'Surtr', rarity: 6, class: 'Guard' }];
const field = (index: number, name: string, text: string): GuideField => ({
  key: `s${index}`, title: `Skill ${index} · ${name}`, icon: null,
  source: { kind: 'mastery', entries: [{ mastery: 'm3', priority: 'main', order: '1st', explanation: text }] },
  value: { kind: 'mastery', entries: [{ mastery: 'm3', priority: 'main', order: '1st', explanation: text }] },
  revision: 0, customized: false,
});
const surtr = (): GuideDocument => ({
  name: 'Surtr', operator: { rarity: 6, class: 'Guard', branch: 'Arts Fighter', faction: 'Rhodes Island' },
  fields: [field(1, 'Laevatain', 'Hits 2 targets.'), field(3, 'Twilight', 'The classic skill.')],
});

test('Admin translates a guide line by line beside its English, and refuses a dropped number', async ({ page }) => {
  const doc = surtr();
  let rows: ContentTranslation[] = [];
  const saves: unknown[] = [];
  const answer = (): GuideTranslationDocument => {
    const lines = guideTranslationLines(doc.fields, rows);
    return { available: true, language: 'ja', name: 'Surtr', id: 'char_350_surtr', lines, earlier: [], drafts: 0 };
  };
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/operator-guides*', route => route.fulfill({ json: new URL(route.request().url()).searchParams.get('view') === 'roster' ? roster : doc }));
  await page.route('**/api/dashboard/languages*', route => route.fulfill({ json: { available: true, messages: 0, inline: 0, areas: [], features: [], languages: [{ code: 'ja', name: 'Japanese', nativeName: '日本語', status: 'preview' }] } }));
  let overviews = 0;
  await page.route('**/api/dashboard/guide-text*', route => {
    if (route.request().method() === 'GET' && new URL(route.request().url()).searchParams.get('view') === 'overview') {
      overviews++;
      const lines = answer().lines;
      const translated = lines.filter(line => line.translation).length;
      const reviewed = lines.filter(line => line.translation?.reviewed).length;
      return route.fulfill({ json: { available: true, language: 'ja', operators: [{ name: 'Surtr', lines: lines.length, translated, ai: 0, reviewed }] } });
    }
    if (route.request().method() === 'GET') return route.fulfill({ json: answer() });
    const body = route.request().postDataJSON() as { edits: { key: string; value: string; reviewed: boolean }[] };
    saves.push(body);
    const lines = answer().lines;
    rows = body.edits.map(edit => ({ key: edit.key, source: lines.find(line => line.key === edit.key)!.english, value: edit.value, origin: 'manual', reviewed: edit.reviewed }));
    return route.fulfill({ json: { ...answer(), stored: rows.length } });
  });
  await openAdmin(page, '?tab=guides', '/polls');
  await expectAdminView(page, 'Operator guides');
  const view = page.getByRole('region', { name: 'Operator guides', exact: true });
  // The roster's answer replaces the search catalogue's faces: wait for it before picking.
  const faces = view.getByRole('list', { name: 'Operators' }).getByRole('button');
  await expect(faces).toHaveText(['Surtr']);
  // The language is chosen above the faces: its totals, and each guide's state on its face.
  await view.getByRole('combobox', { name: 'Guide language' }).click();
  await page.getByRole('option', { name: 'Japanese · translate' }).click();
  const totals = view.getByRole('status', { name: 'Japanese guides' });
  await expect(totals).toContainText('Japanese: 0 of 2 guide lines translated, in 1 guides. 0 AI drafts to review, 0 reviewed.');
  await expect(faces.first()).toHaveAccessibleDescription('0 of 2 lines translated, 0 AI drafts to review, 0 reviewed');
  await expect(view.getByRole('checkbox', { name: 'Guides to review (1)' })).toBeEnabled();
  await faces.first().click();
  const form = view.getByRole('form', { name: 'Translation · Japanese' });
  await expect(form.getByText('Hits 2 targets.')).toBeVisible();
  await expect(form.getByText('Not translated')).toHaveCount(2);
  const [first, second] = [form.getByRole('textbox').nth(0), form.getByRole('textbox').nth(1)];
  await first.fill('二体に当たる。');
  await expect(form.getByRole('alert')).toContainText('leaves out 2');
  await expect(form.getByRole('button', { name: 'Save translations' })).toBeDisabled();
  await first.fill('2体に当たる。');
  await second.fill('定番のスキル。');
  await form.getByRole('checkbox', { name: 'Reviewed' }).first().check();
  // The preview reads the lines as they stand, before saving.
  await expect(view.getByRole('complementary', { name: 'On the operator page' }).locator('p[lang="ja"]')).toHaveCount(2);
  await form.getByRole('button', { name: 'Save translations' }).click();
  await expect(form.getByText('Reviewed', { exact: true }).first()).toBeVisible();
  // The totals count again after a save.
  await expect(totals).toContainText('2 of 2 guide lines translated');
  await expect(faces.first()).toHaveAccessibleDescription('2 of 2 lines translated, 0 AI drafts to review, 1 reviewed');
  expect(overviews).toBeGreaterThan(1);
  expect(saves).toEqual([{ language: 'ja', action: 'save', operator: 'Surtr', edits: [
    { key: guideTextKey('s1', 'Hits 2 targets.'), value: '2体に当たる。', reviewed: true },
    { key: guideTextKey('s3', 'The classic skill.'), value: '定番のスキル。', reviewed: false },
  ] }]);
});
