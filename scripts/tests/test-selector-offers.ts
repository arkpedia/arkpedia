import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { EventRewardsFile } from '../../lib/events/tableRewards';
import { recordEditorialMessage } from '../../lib/i18n/recordEditorialText';
import { currentRecordText } from '../../lib/i18n/shippedSiteText';
import { buildSelectorCatalogue } from '../../lib/selectors/catalogue';
import { GLOBAL_NOTICE, GLOBAL_OFFER, hasPreviewOffers, KERNEL_NAME, NEWCOMER, PREVIEW_NAME, refreshPreviewOffers, STANDARD_NAME, STARTER } from '../../lib/selectors/confirmedOffers';
import { EXTRA_SELECTOR_COPY, PREVIOUS_POOL_NOTE } from '../../lib/selectors/editorial';
import { selectorNames } from '../../lib/selectors/localizedNames';

const catalogue = buildSelectorCatalogue();
const preview = {
  [PREVIEW_NAME]: '6901', [KERNEL_NAME]: '6955', [NEWCOMER]: '6819',
};

test('the two paid permits and the two ten-pull offers use the published Global pools and sale times', () => {
  const file: EventRewardsFile = JSON.parse(readFileSync('data/event-rewards.json', 'utf8'));
  const offer = file.events['[Celebration] Critical Phase Transition'].groups.find(g => g.kind === 'packs' && g.source === GLOBAL_NOTICE)!;
  const pack = (name: string) => offer.packs!.find(p => p.name === name)!;
  const utc = (text: string, exclusive = false) => new Date(Date.parse(text.replace(' ', 'T') + ':00-07:00') + (exclusive ? 60_000 : 0)).toISOString();
  for (const [key, item] of [[PREVIEW_NAME, STANDARD_NAME], [KERNEL_NAME, KERNEL_NAME]]) {
    const ticket = catalogue.tickets[key];
    assert.equal(ticket.source, GLOBAL_NOTICE);
    assert.equal(ticket.note, offer.tickets![item].note);
    assert.match(ticket.note!, /December 14, 2026, 03:59 \(UTC-7\)/);
    assert.deepEqual(ticket.operators.map(op => op.name), offer.tickets![item].operators);
    const sale = pack(ticket.packName!);
    assert.equal(sale.start, utc(GLOBAL_OFFER.start));
    assert.equal(sale.end, utc(GLOBAL_OFFER.saleEnd, true));
    assert.ok(sale.contents.some(row => row.name === item));
  }
  assert.equal(catalogue.cards.find(c => c.name === PREVIEW_NAME)?.displayName, STANDARD_NAME);
  assert.match(catalogue.tickets[PREVIEW_NAME].description, /The Silent Wavelengths/);
  assert.equal(catalogue.tickets[NEWCOMER].source, GLOBAL_NOTICE);
  assert.equal(pack(NEWCOMER).end, utc(GLOBAL_OFFER.newcomerEnd, true));
  for (const name of [NEWCOMER, STARTER]) {
    assert.equal(pack(name).limit, 2);
    for (const pool of catalogue.tickets[NEWCOMER].pools!) {
      assert.ok(pack(name).notes!.includes(`Type-${pool.name} Headhunting Permit (★6 Operators: ${pool.operators.map(op => op.name).join(', ')})`));
    }
  }
  assert.match(catalogue.tickets['Special Event Transfer Permit'].source, /news\/4797$/);
  assert.match(catalogue.tickets[STANDARD_NAME].source, /news\/415$/);
});

test('only matching previews update, preserving the active operator links and each subpool', () => {
  const old = structuredClone(catalogue);
  for (const [key, stamp] of Object.entries(preview)) {
    old.tickets[key].source = 'https://www.youtube.com/watch?v=htcg3Sr_z0s&t=' + stamp;
    old.tickets[key].note = 'Earlier preview';
    old.tickets[key].operators.reverse();
  }
  assert.ok(hasPreviewOffers(old));
  const updated = refreshPreviewOffers(old, catalogue);
  assert.equal(hasPreviewOffers(updated), false);
  for (const key of Object.keys(preview)) {
    assert.equal(updated.tickets[key].note, catalogue.tickets[key].note);
    assert.equal(updated.tickets[key].operators, old.tickets[key].operators);
  }
  assert.equal(updated.tickets[STANDARD_NAME], old.tickets[STANDARD_NAME]);
  assert.equal(updated.tickets['感谢庆典干员凭证'], old.tickets['感谢庆典干员凭证']);
  old.tickets[PREVIEW_NAME].source = 'https://example.org/another-notice';
  old.tickets[KERNEL_NAME].operators.pop();
  const pools = old.tickets[NEWCOMER].pools!;
  [pools[0].operators, pools[1].operators] = [pools[1].operators, pools[0].operators];
  assert.deepEqual(refreshPreviewOffers(old, catalogue), old);
});

test('different pools with a shared English label do not inherit one another’s names', () => {
  const cn = 'https://ak.hypergryph.com/news/0787';
  assert.equal(selectorNames('ja', STANDARD_NAME, GLOBAL_NOTICE)?.name, '感謝祭記念★6招聘指名券');
  assert.equal(selectorNames('ja', STANDARD_NAME, 'https://www.arknights.global/news/415'), undefined);
  assert.equal(selectorNames('ko', NEWCOMER, GLOBAL_NOTICE)?.starter, '스타터 특별 헤드헌팅 팩');
  for (const lang of ['ja', 'ko']) assert.equal(selectorNames(lang, '中坚高级干员调用凭证', cn), undefined);
  assert.equal(selectorNames('zh-CN', '感谢庆典干员凭证', cn)?.sourceEvent, '时间啊，向前！');
  assert.equal(selectorNames('zh-TW', '中坚高级干员调用凭证', cn)?.pack, '中堅調用憑證組合包');
  assert.equal(selectorNames('zh-CN', '感谢庆典干员凭证', 'https://ak.hypergryph.com/news/8571'), undefined);
});

test('prepared editorial text updates the old pool note exactly once and keeps other revisions', () => {
  const [was] = recordEditorialMessage('record-selectors', NEWCOMER, 'note', PREVIOUS_POOL_NOTE);
  const [now] = recordEditorialMessage('record-selectors', NEWCOMER, 'note', EXTRA_SELECTOR_COPY[NEWCOMER].note);
  assert.deepEqual(currentRecordText([was]), [now]);
  assert.deepEqual(currentRecordText([now, was]), [now]);
  const changed = { ...was, hash: 'other' };
  assert.deepEqual(currentRecordText([changed]), [changed]);
});
