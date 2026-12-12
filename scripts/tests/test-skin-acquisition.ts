import assert from 'node:assert/strict';
import test from 'node:test';
import locales from '../../lib/skins/acquisitionLocales.json';
import { acquisitionText } from '../../lib/skins/acquisitionText';
import { parsePrices } from '../../lib/skins/skinPrice';

const names = (lang: string) => ({ lang, item: () => null, event: () => null });
const certificate = 'Certificate Store ( 40 Distinction Certificate or 400 Universal Certificate )';
const store = 'Outfit Store ( 18 Originite Prime )';

test('localized acquisition text preserves prices and strips duplicate prices only in compact views', () => {
  const combined = 'Crystallization Sanctuary ( 980 Crystal Contract Bounty ) ' + certificate;
  for (const [lang, text] of Object.entries(locales)) {
    const reader = names(lang);
    assert.equal(acquisitionText(certificate, reader, true), text.cert);
    assert.equal(acquisitionText(store, reader, true), text.shop);
    assert.match(acquisitionText(store, reader), /18/);
    assert.match(acquisitionText(combined, reader), /980.*40.*400/);
    assert.equal(acquisitionText(combined, reader, true), text.crystal + ' (980 ' + text.bounty + ') · ' + text.cert);
    assert.equal(acquisitionText('Outfit Store (free, clear 0-11 )', reader, true), text.shop + ' · ' + text.free + ' · ' + text.clear.replace('{n}', '0-11'));
  }
  assert.deepEqual(parsePrices(combined).map(price => price.amount), [40, 400]);
  assert.equal(acquisitionText(certificate, names('en')), certificate);
  assert.equal(acquisitionText(certificate, names('en'), true), 'Certificate Store');
  assert.equal(acquisitionText(null, names('ja')), '');
  assert.equal(acquisitionText('New method', names('ja')), 'New method');
});

test('acquisition uses the reader’s regional names and keeps server qualifiers, quantities and dates', () => {
  const reader = { lang: 'ja', event: (name?: string | null) => name === 'Event' ? 'イベント' : null,
    item: (name?: string | null) => name === 'Medal' ? 'メダル' : null };
  assert.equal(acquisitionText('Event ( 350 Medal milestone)', reader), 'イベント · 累計報酬 (350 メダル)');
  assert.equal(acquisitionText('[CN] Event Sign-In Event (Day 7)', reader), '[CN] イベント · ログインイベント · 7日目');
  assert.equal(acquisitionText('Reach Level 95 in Event', reader), 'イベント · レベル95に到達');
  assert.equal(acquisitionText('Log in to the game from 2025/05/08 to 2025/06/06', reader), '2025/05/08～2025/06/06にログイン');
});
