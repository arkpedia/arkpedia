import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { offlineFilename, offlineHtml, offlineTranscript, type OfflineLabels } from '../../lib/story/storyOffline';

const labels: OfflineLabels = {
  title: 'Sample chapter', section: 'Stage', scope: 'English', range: 'First part',
  choice: 'Your reply', unanswered: 'Unanswered', english: 'English fallback',
};
const lines = parseNativeStory([
  '[name="Guide"]We arrived.',
  '[Decision(options="East;West",values="1;2")]',
  '[Predicate(references="1")]',
  '[name="Guard"]Eastern gate.',
  '[Predicate(references="2")]',
  '[name="Guard"]Western gate.',
  '[Predicate]',
  'The far shore.',
].join('\n'));
const source = { getLines: () => lines, tag: 'en', answers: { 1: 1 }, position: 2, fallback: new Set<number>() };

test('offline text follows the selected reply, counts the visible path, and defaults to the current turn', () => {
  const data = offlineTranscript(source);
  assert.equal(data.through, 6);
  assert.equal(offlineFilename('main_0', 4, data), 'arkpedia-main_0-part-5-en-through-6.html');
  const partial = offlineHtml(data, labels);
  assert.match(partial, /<strong>Your reply<\/strong><p>West<\/p>/);
  assert.match(partial, /Western gate/);
  assert.doesNotMatch(partial, /East|far shore/);
  const whole = offlineHtml(data, labels, true);
  assert.match(whole, /far shore/);
  assert.doesNotMatch(whole, /East/);
  assert.equal(offlineFilename('main_0', 4, data, true), 'arkpedia-main_0-part-5-en.html');
});

test('unanswered branches label the missing reply and expose only common rows', () => {
  const data = offlineTranscript({ ...source, answers: {}, position: 1 });
  const file = offlineHtml(data, labels, true);
  assert.match(file, /Unanswered/);
  assert.match(file, /far shore/);
  assert.doesNotMatch(file, /East|West|gate/);
});

test('layout escapes all story and UI fields, omits non-text metadata, and marks fallback rows', () => {
  const attack = '</title><script>alert(1)</script><img src="x" onerror="alert(1)"> & \'';
  const copy = structuredClone(lines);
  copy[0].caption = copy[0].speaker = copy[0].text = attack;
  copy[0].frame = { bg: 'hidden-location' };
  copy[0].person = 'hidden-id';
  copy[1].decision![1].label = attack;
  const data = offlineTranscript({ ...source, getLines: () => copy, tag: 'zh-Hant', fallback: new Set([5]) });
  const file = offlineHtml(data, { ...labels, title: attack, section: attack, scope: attack, range: attack, choice: attack });
  assert.equal((file.match(/&lt;script&gt;/g) ?? []).length, 11);
  assert.match(file, /&quot;x&quot;.*&amp; &#39;/);
  assert.doesNotMatch(file, /<(?:script|img|a |base|link|iframe|object|form|svg|video|audio)\b|hidden-location|hidden-id/i);
  assert.match(file, /<html lang="zh-Hant">/);
  assert.match(file, /<li value="6" lang="en"><small>English fallback/);
  assert.match(file, /default-src 'none'/);
  assert.match(file, /referrer" content="no-referrer"/);
  assert.throws(() => offlineTranscript({ ...source, tag: attack }));
  assert.throws(() => offlineTranscript({ ...source, position: -1 }));
  assert.throws(() => offlineFilename('../invalid', 4, data));
});
