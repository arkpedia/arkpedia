interface SelectorNames {
  name: string;
  pack?: string;
  sourceEvent?: string;
}

const japanese: ReadonlyMap<string, SelectorNames> = new Map([
  // Japanese client item_table: voucher_recruitR6_pick5301.
  ['Top Operator Transfer Permit - Starter', { name: '初心者★6招聘指名券' }],
  // Same operator pool in Global 4797 and https://www.arknights.jp/news/4805.
  ['Special Event Transfer Permit', { name: '特別★6招聘指名券', sourceEvent: 'テラの記憶' }],
  // https://www.arknights.jp/news/4806, matched by pool and pack contents.
  ['2026 Celebration Operator Permit', { name: '感謝祭記念★6招聘指名券', pack: '招聘指名パック' }],
  ['Top Operator Transfer Permit - Kernel', { name: '中堅★6招聘指名券', pack: '中堅招聘指名パック' }],
  ['Newcomer Special Headhunting Pack', { name: '初心者特別スカウトパック', pack: '初心者特別スカウトパック' }],
]);

const korean: ReadonlyMap<string, SelectorNames> = new Map([
  // Korean client item_table: voucher_recruitR6_pick5301 and voucher_recruitR6_pick7201.
  // activity_table.act3video links the same eight-operator event ticket to 테라 회고록.
  ['Top Operator Transfer Permit - Starter', { name: '고급 특별 채용 허가증·스타터' }],
  ['Special Event Transfer Permit', { name: '특별 이벤트 헤드헌팅 허가증', sourceEvent: '테라 회고록' }],
  // Korean client item_table: voucher_item_pick7301 and voucher_class_pick7301.
  // shop_client_table: GP_Once_431, GP_Once_432 and GP_NpOne_nc_7.
  ['2026 Celebration Operator Permit', { name: '고급 특별 채용 허가증', pack: '로도스 아일랜드 헤드헌팅 팩' }],
  ['Top Operator Transfer Permit - Kernel', { name: '커널 고급 특별 채용 허가증', pack: '로도스 아일랜드 커널 헤드헌팅 팩' }],
  ['Newcomer Special Headhunting Pack', { name: '스타터 특별 헤드헌팅 팩', pack: '스타터 특별 헤드헌팅 팩' }],
]);

/** Confirmed client equivalents for specific catalogue records. A CN-only ticket with a
 *  different pool keeps its source fallback even if its translated English label is similar. */
export const LOCALIZED_SELECTOR_NAMES: ReadonlyMap<string, ReadonlyMap<string, SelectorNames>> = new Map([
  ['ja', japanese],
  ['ko', korean],
]);
