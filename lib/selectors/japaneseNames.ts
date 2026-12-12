interface JapaneseSelectorNames {
  name: string;
  pack?: string;
  sourceEvent?: string;
}

/** Confirmed JP equivalents for these specific catalogue records. Do not infer an official name
 *  for a CN-only event from a similarly named ticket with a different operator pool. */
export const JAPANESE_SELECTOR_NAMES: ReadonlyMap<string, JapaneseSelectorNames> = new Map([
  // Japanese client item_table: voucher_recruitR6_pick5301.
  ['Top Operator Transfer Permit - Starter', { name: '初心者★6招聘指名券' }],
  // Same operator pool in Global 4797 and https://www.arknights.jp/news/4805.
  ['Special Event Transfer Permit', { name: '特別★6招聘指名券', sourceEvent: 'テラの記憶' }],
  // https://www.arknights.jp/news/4806, matched by pool and pack contents.
  ['2026 Celebration Operator Permit', { name: '感謝祭記念★6招聘指名券', pack: '招聘指名パック' }],
  ['Top Operator Transfer Permit - Kernel', { name: '中堅★6招聘指名券', pack: '中堅招聘指名パック' }],
  ['Newcomer Special Headhunting Pack', { name: '初心者特別スカウトパック', pack: '初心者特別スカウトパック' }],
]);
