import { expect, test } from '@playwright/test';

/*
 * A client's record text keeps the keywords the game links in it (arkpedia-data's
 * official-record-text stage writes where each link is). The operator page explains each one
 * in the reader's language, with the client's own words, and the tip says its language.
 * The record-text file comes from a stub, so the test checks the page and not tonight's import.
 */
const TEXT = 'テスト：侵蝕損傷を与え、敵をスタンさせる';
const file = {
  version: 1, lang: 'ja', id: 'char_003_kalts',
  skills: [0, 1, 2].map(() => ({ levels: Array.from({ length: 10 }, () => TEXT) })),
  links: Object.fromEntries([0, 1, 2].flatMap(skill => Array.from({ length: 10 }, (_, level) => [`skills/${skill}/levels/${level}`, '4:4:ba.dt.erosion 14:3:ba.stun']))),
  terms: {
    'ba.dt.erosion': { name: '侵蝕損傷', description: '防御力-100', enemies: '5000の元素ダメージ' },
    'ba.stun': { name: 'スタン', description: '移動、ブロック、攻撃およびスキル発動不可' },
  },
};

test('a Japanese skill explains the terms the game links, in Japanese', async ({ page }) => {
  await page.route('**/record-text/ja/char_003_kalts.json*', route => route.fulfill({ json: file }));
  await page.goto("/operators/Kal'tsit?lang=ja");
  const text = page.locator('p[lang="ja"]').filter({ hasText: 'テスト：' }).first();
  await expect(text).toHaveText(TEXT);
  const corrosion = text.getByRole('button', { name: '侵蝕損傷' });
  await corrosion.hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveAttribute('lang', 'ja');
  await expect(tip).toContainText('侵蝕損傷');
  // A term with two sides is worded as the English keywords are, in the reader's language.
  await expect(tip).toContainText('敵に対して：5000の元素ダメージ');
  await expect(tip).toContainText('味方に対して：防御力-100');
  await text.getByRole('button', { name: 'スタン' }).hover();
  // The first tip closes a moment after the pointer leaves it.
  await expect(page.getByRole('tooltip', { name: /^スタン/ })).toContainText('移動、ブロック、攻撃およびスキル発動不可');
  await expect(page.getByRole('tooltip')).toHaveCount(1);
});
