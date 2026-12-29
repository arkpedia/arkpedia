import { pageSource } from '../content/page-source.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { snapshotRecords } from '../../endfield/lib/files';
import { versionSlugs } from '../../endfield/lib/pageData';
import { LATEST_CHANGE } from '../../lib/changelog/latest';
import { editionHref } from '../../lib/edition/routes';
import { CHANGELOG, type ChangelogEntry } from '../../lib/changelog/entries';
import { groupChangelogDays } from '../../lib/changelog/group';
import { CHANGELOG_KINDS, CHANGELOG_TEXT, editionChangelog, localizedChangelog } from '../../lib/changelog/strings';
import { textKey } from '../../lib/i18n/siteText';

// tsx compiles the components' JSX to React.createElement (tsconfig keeps JSX for Next).
(globalThis as { React?: typeof React }).React = React;

async function changelogPageSource(pathname: string) {
  const guide = pathname.match(/^\/endfield\/versions\/([^/]+)$/);
  if (!guide) return pageSource(pathname);
  // Only published guides have a page at the dynamic route.
  return (await versionSlugs(snapshotRecords)).includes(guide[1]) ? pageSource('/endfield/versions/[slug]') : null;
}

/* The What's new page (lib/changelog/entries.ts): newest first, each entry at a real UTC
   instant, and every item saying something, with any link pointing at a page the site has. */
test('the changelog is newest first, each entry at a real UTC instant, and every entry says something', async () => {
  assert.ok(CHANGELOG.length > 0);
  for (const [index, entry] of CHANGELOG.entries()) {
    // One instant for every reader, in UTC: the page shows it in each reader's own zone.
    assert.match(entry.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, `${entry.at}: a UTC instant, YYYY-MM-DDTHH:MM:SSZ`);
    assert.equal(new Date(entry.at).toISOString().replace('.000', ''), entry.at, `${entry.at}: a real moment`);
    if (index > 0) assert.ok(entry.at < CHANGELOG[index - 1].at, `${entry.at} comes after ${CHANGELOG[index - 1].at}: newest first`);
    const items = [...(entry.added ?? []), ...(entry.changed ?? []), ...(entry.fixed ?? [])];
    assert.ok(items.length > 0, `${entry.at}: something added, changed or fixed`);
    for (const item of items) {
      // Skimmable: a title that is the point in a few words, and at most one short sentence.
      assert.ok(item.title.trim().length >= 4 && item.title.length <= 48, `${entry.at}: "${item.title}": a title of 4 to 48 characters`);
      assert.ok(!/[.!]$/.test(item.title), `${entry.at}: "${item.title}": a title, not a sentence`);
      if (item.detail !== undefined) {
        assert.ok(item.detail.length <= 130, `${entry.at}: "${item.title}": its detail is ${item.detail.length} characters, past 130`);
        assert.ok((item.detail.match(/[.!?](\s|$)/g) ?? []).length <= 1, `${entry.at}: "${item.title}": one sentence of detail`);
      }
      if (item.href) {
        const pathname = new URL(item.href, 'https://arkpedia.net').pathname;
        // An old address still counts: it redirects to the page that took its place.
        assert.ok(await changelogPageSource(pathname), `${item.href}: a page the site has`);
      }
    }
  }
});

test('daily grouping combines every category, keeps the newest timestamp and leaves source entries intact', () => {
  const releases: ChangelogEntry[] = [
    { at: '2026-10-08T23:51:56Z', title: 'Campaigns', added: [{ title: 'Campaign art' }], changed: [{ title: 'Daily discovery' }] },
    { at: '2026-10-07T10:00:00Z', title: 'Older update', fixed: [{ title: 'Older fix' }] },
    { at: '2026-10-09T09:56:52Z', title: 'Chibis', added: [{ title: 'Chibi breaks' }], fixed: [{ title: 'Newer fix' }] },
    { at: '2026-10-08T22:50:18Z', title: 'Artwork', changed: [{ title: 'Smoother artwork' }] },
  ];
  const before = structuredClone(releases);
  const days = groupChangelogDays(releases, 'Asia/Seoul');
  assert.deepEqual(days.map(({ day }) => day), ['2026-10-09', '2026-10-07']);
  assert.equal(days[0].at, '2026-10-09T09:56:52Z');
  assert.equal(days[0].title, undefined);
  assert.deepEqual(days[0].added?.map(({ title }) => title), ['Chibi breaks', 'Campaign art']);
  assert.deepEqual(days[0].changed?.map(({ title }) => title), ['Daily discovery', 'Smoother artwork']);
  assert.deepEqual(days[0].fixed?.map(({ title }) => title), ['Newer fix']);
  assert.equal(days[1].title, 'Older update');
  assert.deepEqual(releases, before);
  assert.deepEqual(groupChangelogDays([], 'UTC'), []);
});

test('daily groups follow the displayed timezone and calendar midnight, including daylight saving', () => {
  const releases = [
    { at: '2026-10-09T00:30:00Z', added: [{ title: 'After midnight' }] },
    { at: '2026-10-08T23:30:00Z', added: [{ title: 'Before midnight' }] },
  ];
  assert.equal(groupChangelogDays(releases, 'UTC').length, 2);
  assert.deepEqual(groupChangelogDays(releases, 'Asia/Seoul').map(({ day }) => day), ['2026-10-09']);
  assert.deepEqual(groupChangelogDays(releases, 'America/Los_Angeles').map(({ day }) => day), ['2026-10-08']);
  const fallBack = [
    { at: '2026-11-01T09:30:00Z', added: [{ title: 'After clock change' }] },
    { at: '2026-11-01T08:30:00Z', added: [{ title: 'Before clock change' }] },
  ];
  assert.equal(groupChangelogDays(fallBack, 'America/Los_Angeles').length, 1);
});

test('each displayed day is unique and later releases still update the unread timestamp', () => {
  for (const edition of ['arknights', 'endfield'] as const) for (const zone of ['UTC', 'Asia/Seoul', 'America/Los_Angeles']) {
    const entries = editionChangelog(edition);
    const days = groupChangelogDays(entries, zone);
    assert.equal(new Set(days.map(({ day }) => day)).size, days.length);
    assert.equal(days[0].at, LATEST_CHANGE[edition]);
    for (const kind of ['added', 'changed', 'fixed'] as const) {
      assert.equal(days.reduce((total, day) => total + (day[kind]?.length ?? 0), 0),
        entries.reduce((total, entry) => total + (entry[kind]?.length ?? 0), 0));
    }
  }
});

test('formatInstant writes an instant in the given zone and the site language\'s locale, to the day or the minute', async () => {
  const { formatInstant } = await import('../../components/ui/LocalTime');
  assert.equal(formatInstant('2026-10-05T08:26:00Z', 'minute', 'en-GB', 'UTC'), '5 Oct 2026, 08:26 UTC');
  assert.equal(formatInstant('', 'day', 'en-GB', 'UTC'), new Date('').toLocaleDateString('en-GB'));
  assert.equal(formatInstant('2026-09-30T23:30:00Z', 'minute', 'en-GB', 'UTC'), '30 Sept 2026, 23:30 UTC');
  // The zone's name is ICU's (CEST, GMT+8 ...), which differs between Node builds: the time is the point.
  assert.match(formatInstant('2026-10-05T08:26:00Z', 'minute', 'en-GB', 'Europe/Berlin'), /^5 Oct 2026, 10:26 \S+$/);
  assert.match(formatInstant('2026-10-05T08:26:00Z', 'minute', 'en-GB', 'Asia/Shanghai'), /^5 Oct 2026, 16:26 \S+$/);
  // Across midnight the reader's day is the one shown.
  assert.match(formatInstant('2026-10-05T23:30:00Z', 'minute', 'en-GB', 'Asia/Tokyo'), /^6 Oct 2026, 08:30 \S+$/);
  assert.match(formatInstant('2026-10-05T08:26:00Z', 'minute', 'en-GB', 'America/Los_Angeles'), /^5 Oct 2026, 01:26 \S+$/);
  // To the day, as What's new shows an entry: no time, and still the reader's day.
  assert.equal(formatInstant('2026-10-05T08:26:00Z', 'day', 'en-GB', 'UTC'), '5 Oct 2026');
  assert.equal(formatInstant('2026-10-05T23:30:00Z', 'day', 'en-GB', 'Asia/Tokyo'), '6 Oct 2026');
  assert.equal(formatInstant('2026-10-05T03:00:00Z', 'day', 'en-GB', 'America/Los_Angeles'), '4 Oct 2026');
  // The site language's locale words it: Japanese reads year, month, day.
  assert.equal(formatInstant('2026-10-05T08:26:00Z', 'day', 'ja', 'UTC'), '2026年10月5日');
});

test('WebKit’s short September and time separator match the server in English UTC titles', async t => {
  const { formatInstant } = await import('../../components/ui/LocalTime');
  const webkit = '30 Sep 2026 at 23:30 UTC';
  t.mock.getter(Intl.DateTimeFormat.prototype, 'format', () => () => webkit);
  assert.equal(formatInstant('2026-09-30T23:30:00Z', 'minute', 'en-GB', 'UTC'), '30 Sept 2026, 23:30 UTC');
  assert.equal(formatInstant('2026-09-30T23:30:00Z', 'minute', 'en-US', 'UTC'), webkit);
});

test('LocalTime renders an entry\'s moment in UTC on the server, with the instant in dateTime and the UTC time as its title', async () => {
  // The browser's first render writes the same, so hydration has nothing to correct; the reader's
  // own zone replaces the text once mounted, which a static render never reaches.
  const { default: LocalTime } = await import('../../components/ui/LocalTime');
  assert.equal(renderToStaticMarkup(createElement(LocalTime, { iso: '2026-10-05T08:26:00Z', precision: 'minute' })),
    '<time dateTime="2026-10-05T08:26:00Z" title="5 Oct 2026, 08:26 UTC">5 Oct 2026, 08:26 UTC</time>');
  // To the day: the date alone, the full moment still in the tooltip.
  assert.equal(renderToStaticMarkup(createElement(LocalTime, { iso: '2026-10-05T08:26:00Z', precision: 'day' })),
    '<time dateTime="2026-10-05T08:26:00Z" title="5 Oct 2026, 08:26 UTC">5 Oct 2026</time>');
});

test('changelog copy is in the language catalogue and translates without changing links or order', () => {
  const items = CHANGELOG.flatMap(entry => CHANGELOG_KINDS.flatMap(kind => entry[kind] ?? []));
  const strings = new Set(Object.values(CHANGELOG_TEXT.messages));
  for (const item of items) {
    assert.ok(strings.has(item.title), item.title);
    if (item.detail) assert.ok(strings.has(item.detail), item.detail);
  }
  for (const entry of CHANGELOG) if (entry.title) assert.ok(strings.has(entry.title), entry.title);
  const entries = editionChangelog('arknights');
  const fixedEntry = entries.findIndex(entry => entry.fixed?.length);
  assert.ok(fixedEntry >= 0);
  const first = entries[fixedEntry].fixed![0];
  const title = Object.entries(CHANGELOG_TEXT.messages).find(([, source]) => source === first.title);
  assert.ok(title);
  const japanese = { [textKey(CHANGELOG_TEXT.feature, title[0])]: 'Sample localized title' };
  const shown = localizedChangelog('arknights', 'ja', japanese);
  assert.deepEqual(shown.map(entry => entry.at), entries.map(entry => entry.at));
  assert.deepEqual(shown[fixedEntry].fixed?.[0], { ...first, title: 'Sample localized title', titleLang: 'ja', detailLang: 'en' });
  assert.equal(localizedChangelog('arknights', 'ja', { [textKey(CHANGELOG_TEXT.feature, `${title[0]}.old`)]: 'Earlier text' })[fixedEntry].fixed?.[0].title, first.title);
  assert.deepEqual(localizedChangelog('arknights', 'en', japanese), entries);
});

test('mixed releases split by item, with a valid destination for every Endfield link', async () => {
  const items = (edition: 'arknights' | 'endfield') =>
    editionChangelog(edition).flatMap(entry => CHANGELOG_KINDS.flatMap(kind => entry[kind] ?? []));
  const arknights = items('arknights');
  const endfield = items('endfield');
  for (const item of endfield) {
    if (!item.href) continue;
    const href = editionHref('endfield', item.href);
    assert.match(href, /^\/endfield(?:\/|$)/);
    assert.ok(await changelogPageSource(href), href);
  }
  for (const item of CHANGELOG.flatMap(entry => CHANGELOG_KINDS.flatMap(kind => entry[kind] ?? []))) {
    assert.equal(arknights.includes(item), item.edition !== 'endfield');
    assert.equal(endfield.includes(item), item.edition === 'endfield' || item.edition === 'both');
    if (item.href?.startsWith('/endfield')) assert.equal(item.edition, 'endfield');
  }
});
