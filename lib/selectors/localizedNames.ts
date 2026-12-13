import { GLOBAL_NOTICE, KERNEL_NAME, NEWCOMER, PREVIEW_NAME, STANDARD_NAME } from './confirmedOffers';

interface SelectorNames {
  name: string;
  pack?: string;
  sourceEvent?: string;
  starter?: string;
}

const japanese: ReadonlyMap<string, SelectorNames> = new Map([
  // Japanese client item_table: voucher_recruitR6_pick5301.
  ['Top Operator Transfer Permit - Starter', { name: '初心者★6招聘指名券' }],
  // Same operator pool in Global 4797 and https://www.arknights.jp/news/4805.
  ['Special Event Transfer Permit', { name: '特別★6招聘指名券', sourceEvent: 'テラの記憶' }],
  // https://www.arknights.jp/news/4806, matched by pool and pack contents.
  [PREVIEW_NAME, { name: '感謝祭記念★6招聘指名券', pack: '招聘指名パック' }],
  [KERNEL_NAME, { name: '中堅★6招聘指名券', pack: '中堅招聘指名パック' }],
  [NEWCOMER, { name: '特別スカウトパック', starter: '初心者特別スカウトパック' }],
]);

const korean: ReadonlyMap<string, SelectorNames> = new Map([
  // Korean client item_table: voucher_recruitR6_pick5301 and voucher_recruitR6_pick7201.
  // activity_table.act3video links the same eight-operator event ticket to 테라 회고록.
  ['Top Operator Transfer Permit - Starter', { name: '고급 특별 채용 허가증·스타터' }],
  ['Special Event Transfer Permit', { name: '특별 이벤트 헤드헌팅 허가증', sourceEvent: '테라 회고록' }],
  // Korean client item_table: voucher_item_pick7301 and voucher_class_pick7301.
  // shop_client_table: GP_Once_431, GP_Once_432, GP_NpOne_nc_0_7 and GP_NpOne_nc_7.
  [PREVIEW_NAME, { name: '고급 특별 채용 허가증', pack: '로도스 아일랜드 헤드헌팅 팩' }],
  [KERNEL_NAME, { name: '커널 고급 특별 채용 허가증', pack: '로도스 아일랜드 커널 헤드헌팅 팩' }],
  [NEWCOMER, { name: '웰컴 특별 헤드헌팅 팩', starter: '스타터 특별 헤드헌팅 팩' }],
]);

// Same client voucher IDs as the Korean records. News 3046 confirms both
// anniversary packs and the three α/β/γ pools. The three later CN tickets
// instead use their own names and events from news 8571 and 0787.
const chinese: ReadonlyMap<string, SelectorNames> = new Map([
  ['Top Operator Transfer Permit - Starter', { name: '高级干员调用凭证-新人' }],
  ['Special Event Transfer Permit', { name: '特殊活动调用凭证', sourceEvent: '回望泰拉' }],
  [PREVIEW_NAME, { name: '周年庆典干员凭证', pack: '调用凭证组合包' }],
  [KERNEL_NAME, { name: '中坚高级干员调用凭证', pack: '中坚调用凭证组合包' }],
  [NEWCOMER, { name: '迎新特别寻访组合包', starter: '新人特别寻访组合包' }],
  ['高级干员活动调用凭证', { name: '高级干员活动调用凭证', sourceEvent: '直到大地变成一颗酸橙' }],
  ['感谢庆典干员凭证', { name: '感谢庆典干员凭证', pack: '调用凭证组合包', sourceEvent: '时间啊，向前！' }],
  ['中坚高级干员调用凭证', { name: '中坚高级干员调用凭证', pack: '中坚调用凭证组合包', sourceEvent: '时间啊，向前！' }],
]);

// Authored Traditional Chinese equivalents, not a separate source of pools.
const traditional: ReadonlyMap<string, SelectorNames> = new Map([
  ['Top Operator Transfer Permit - Starter', { name: '高級幹員調用憑證－新人' }],
  ['Special Event Transfer Permit', { name: '特殊活動調用憑證', sourceEvent: '回望泰拉' }],
  [PREVIEW_NAME, { name: '週年慶典幹員憑證', pack: '調用憑證組合包' }],
  [KERNEL_NAME, { name: '中堅高級幹員調用憑證', pack: '中堅調用憑證組合包' }],
  [NEWCOMER, { name: '迎新特別尋訪組合包', starter: '新人特別尋訪組合包' }],
  ['高级干员活动调用凭证', { name: '高級幹員活動調用憑證', sourceEvent: '直到大地變成一顆酸橙' }],
  ['感谢庆典干员凭证', { name: '感謝慶典幹員憑證', pack: '調用憑證組合包', sourceEvent: '時間啊，向前！' }],
  ['中坚高级干员调用凭证', { name: '中堅高級幹員調用憑證', pack: '中堅調用憑證組合包', sourceEvent: '時間啊，向前！' }],
]);

/** Confirmed client equivalents for specific catalogue records. A CN-only ticket with a
 *  different pool keeps its source fallback even if its translated English label is similar. */
export const LOCALIZED_SELECTOR_NAMES: ReadonlyMap<string, ReadonlyMap<string, SelectorNames>> = new Map([
  ['ja', japanese],
  ['ko', korean],
  ['zh-CN', chinese],
  ['zh-TW', traditional],
]);

const cnSources = new Map([
  ['高级干员活动调用凭证', 'https://ak.hypergryph.com/news/8571'],
  ['感谢庆典干员凭证', 'https://ak.hypergryph.com/news/0787'],
  ['中坚高级干员调用凭证', 'https://ak.hypergryph.com/news/0787'],
]);

// A repeated voucher name is not evidence of the same event or pack.
export function selectorNames(lang: string, name: string, source: string) {
  if (cnSources.has(name) && cnSources.get(name) !== source) return undefined;
  const key = name === STANDARD_NAME && source === GLOBAL_NOTICE ? PREVIEW_NAME : name;
  return LOCALIZED_SELECTOR_NAMES.get(lang)?.get(key);
}
