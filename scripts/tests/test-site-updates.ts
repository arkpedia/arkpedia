import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import SiteUpdateText from '../../components/site-updates/SiteUpdateText';
import { readAnnouncementTranslations } from '../../lib/site-updates/translationReader';
import { announcementDocument, announcementEdits, announcementLanguageQuery, announcementLines, translateAnnouncement } from '../../lib/site-updates/translations';
import { deleteDraft, listDrafts, parseUpdate, publishDraft, readDraft, readPublishedImage, readPublishedUpdates, saveDraft } from '../../lib/site-updates/store';

(globalThis as { React?: typeof React }).React = React;

const screenshot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yf2kAAAAASUVORK5CYII=';
const update = {
  title: 'New navigation',
  body: 'Find planners in Tools.',
  major: true,
  images: [
    { src: screenshot, alt: 'Desktop Tools menu', device: 'desktop' },
    { src: screenshot, alt: 'Mobile Tools menu', device: 'mobile' },
  ],
};

function testDatabase(sqlite: DatabaseSync): D1Database {
  return { prepare: (sql: string) => {
    const statement = sqlite.prepare(sql);
    return {
      all: async () => ({ results: statement.all() }),
      bind: (...args: (string | number)[]) => ({
        all: async () => ({ results: statement.all(...args) }),
        first: async (column?: string) => {
          const row = statement.get(...args);
          return (column ? row?.[column] : row) ?? null;
        },
      }),
    };
  } } as unknown as D1Database;
}

test('major updates remain private until an editor publishes the saved revision', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = testDatabase(sqlite);
  try {
    sqlite.exec(readFileSync('migrations/accounts/0033_site_updates.sql', 'utf8'));
    const [starter] = await listDrafts(db);
    assert.equal(starter.id, 'tools-and-guides');
    assert.equal(starter.publishedAt, null);
    assert.deepEqual(await readPublishedUpdates(db, true), []);

    const saved = await saveDraft(db, null, 0, parseUpdate(update), 'editor@example.com');
    assert.ok(saved);
    const { id } = saved;
    assert.equal(await readPublishedImage(db, id, 0), null);
    assert.deepEqual(await readPublishedUpdates(db, false), []);
    assert.ok(await saveDraft(db, id, 1, parseUpdate({ ...update, title: 'Reviewed navigation' }), 'editor@example.com'));
    assert.equal(await publishDraft(db, id, 1, 'editor@example.com'), null);
    assert.ok(await publishDraft(db, id, 2, 'editor@example.com'));
    assert.equal(await saveDraft(db, id, 3, parseUpdate(update), 'editor@example.com'), null);

    const [published] = await readPublishedUpdates(db, true);
    assert.equal(published.title, 'Reviewed navigation');
    assert.equal(published.images.length, 2);
    assert.equal(published.images[1].src, `/api/site-updates?id=${id}&image=1`);
    assert.equal((await readPublishedImage(db, id, 1))?.mime, 'image/png');
    assert.equal((await readDraft(db, id))?.images[1].src, screenshot);
    const minor = await saveDraft(db, null, 0, parseUpdate({ ...update, title: 'Routine update', major: false }), 'editor@example.com');
    assert.ok(minor);
    assert.ok(await publishDraft(db, minor.id, 1, 'editor@example.com'));
    assert.equal((await readPublishedUpdates(db, true))[0].id, id);
    assert.deepEqual(new Set((await readPublishedUpdates(db, false)).map(row => row.id)), new Set([id, minor.id]));
    assert.deepEqual((await listDrafts(db)).filter(row => row.publishedAt === null), [starter]);

    // Deleting a published update or wrong revision is rejected; deleting a matching draft succeeds.
    assert.equal(await deleteDraft(db, id, 3), null);
    const removable = await saveDraft(db, null, 0, parseUpdate({ ...update, title: 'Disposable draft', major: false }), 'editor@example.com');
    assert.ok(removable);
    assert.equal(await deleteDraft(db, removable.id, 99), null);
    assert.equal((await deleteDraft(db, removable.id, 1))?.id, removable.id);
    assert.equal(await readDraft(db, removable.id), null);
  } finally { sqlite.close(); }
});

test('update pictures require described, supported raster images', () => {
  assert.throws(() => parseUpdate({ ...update, images: [{ ...update.images[0], alt: '' }] }), /Describe/);
  assert.throws(() => parseUpdate({ ...update, images: [{ ...update.images[0], device: 'all', src: 'data:image/svg+xml;base64,AAAA' }] }), /Choose a PNG/);
  assert.throws(() => parseUpdate({ ...update, images: [{ ...update.images[0], device: 'ipad' }] }), /display option/);
});

test('SiteUpdateText renders bold, inline code, labeled links, bare URLs, and keeps unmatched markers or HTML safe', () => {
  const render = (text: string, newTab = false) => renderToStaticMarkup(createElement(SiteUpdateText, { text, newTab }));
  assert.equal(
    render('Use **Event Pages** with `#rewards` and [Wiki (EN)](https://example.com/wiki_(en)) or https://www.arkpedia.net/schedule.'),
    'Use <strong>Event Pages</strong> with <code>#rewards</code> and <a href="https://example.com/wiki_(en)">Wiki (EN)</a> or <a href="https://www.arkpedia.net/schedule">https://www.arkpedia.net/schedule</a>.',
  );
  assert.equal(
    render('**Bold with `code` and [link](https://www.arkpedia.net)**', true),
    '<strong>Bold with <code>code</code> and <a href="https://www.arkpedia.net" target="_blank" rel="noreferrer">link</a></strong>',
  );
  assert.equal(
    render('Unmatched **bold and `code and <script>alert(1)</script>'),
    'Unmatched **bold and `code and &lt;script&gt;alert(1)&lt;/script&gt;',
  );
  const whatsNewSample = '• **Interactive 3D Base Dormitory** — Click furniture or chibis, or toggle `Chibis` in [Events](https://www.arkpedia.net/schedule).';
  assert.equal(
    render(whatsNewSample),
    '• <strong>Interactive 3D Base Dormitory</strong> — Click furniture or chibis, or toggle <code>Chibis</code> in <a href="https://www.arkpedia.net/schedule">Events</a>.',
  );
});

test('announcement translations require current source fields and preserve English independently', () => {
  const record = { ...parseUpdate(update), id: 'navigation', publishedAt: 100 };
  const [title, body, image] = announcementLines(record, []);
  const localizedTitle = 'Sample localized title';
  const localizedAlt = 'Sample localized description';
  const edits = announcementEdits(record.id, record, [{ key: title.key, value: localizedTitle }, { key: image.key, value: localizedAlt }]);
  assert.ok(edits);
  assert.equal(edits[0].document, announcementDocument(record.id));
  assert.equal(edits[0].source, record.title);
  assert.equal(announcementEdits(record.id, record, [{ key: title.key, value: 'x'.repeat(title.maxLength + 1) }]), null);
  assert.equal(announcementEdits(record.id, record, [edits[0], edits[0]]), null);
  assert.equal(announcementEdits(record.id, record, [{ key: body.key, value: '   ' }])?.[0].value, null);
  const rows = [{ ...edits[0], value: localizedTitle }, { ...edits[1], value: localizedAlt }];
  const shown = translateAnnouncement(record, 'ja', rows);
  assert.equal(shown.title, localizedTitle);
  assert.equal(shown.titleLang, 'ja');
  assert.equal(shown.body, record.body);
  assert.equal(shown.bodyLang, 'en');
  assert.equal(shown.images[0].alt, localizedAlt);
  assert.equal(shown.images[0].altLang, 'ja');
  assert.equal(shown.images[0].src, record.images[0].src);
  assert.equal(shown.images[1].alt, record.images[1].alt);
  assert.equal(translateAnnouncement({ ...record, title: 'New source' }, 'ja', rows).title, 'New source');
  assert.equal(translateAnnouncement(record, 'ja', [{ ...rows[0], source: 'Old source forced under the current hash' }]).title, record.title);
  assert.equal(announcementLanguageQuery('en', true), '');
  assert.equal(announcementLanguageQuery('zh-CN', true), 'lang=zh-CN&preview=1');
});

test('announcement reader uses only public languages or opted-in preview and falls back when storage is absent', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = testDatabase(sqlite);
  const record = { ...parseUpdate(update), id: 'navigation', publishedAt: 100 };
  try {
    assert.deepEqual(await readAnnouncementTranslations(db, [record], 'ja', true), [record]);
    for (const migration of ['0043_site_languages.sql', '0044_content_translations.sql']) {
      sqlite.exec(readFileSync(`migrations/accounts/${migration}`, 'utf8'));
    }
    sqlite.exec("INSERT INTO site_languages (code, name, native_name, status, updated_at) VALUES ('ja', 'Japanese', 'Japanese', 'preview', 'now')");
    const [line] = announcementLines(record, []);
    sqlite.prepare("INSERT INTO content_translations (language, document, key, source, value, origin, updated_at) VALUES ('ja', ?, ?, ?, 'Sample localized title', 'manual', 'now')")
      .run(announcementDocument(record.id), line.key, line.source);
    assert.deepEqual(await readAnnouncementTranslations(db, [record], 'ja', false), [record]);
    assert.equal((await readAnnouncementTranslations(db, [record], 'ja', true))[0].title, 'Sample localized title');
    assert.equal((await readAnnouncementTranslations(db, [{ ...record, id: 'another-record' }], 'ja', true))[0].title, record.title);
    sqlite.exec("UPDATE site_languages SET status = 'live'");
    assert.equal((await readAnnouncementTranslations(db, [record], 'ja', false))[0].title, 'Sample localized title');
    sqlite.exec("UPDATE site_languages SET status = 'hidden'");
    assert.deepEqual(await readAnnouncementTranslations(db, [record], 'ja', true), [record]);
  } finally { sqlite.close(); }
});

test('public announcements select the edition before the latest major, including shared and legacy notes', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = testDatabase(sqlite);
  try {
    sqlite.exec(readFileSync('migrations/accounts/0033_site_updates.sql', 'utf8'));
    assert.throws(() => parseUpdate({ ...update, edition: 'unknown' }), /edition/);
    for (const [index, edition] of ['both', undefined, 'endfield'].entries()) {
      const content = parseUpdate({ ...update, edition, images: [] });
      const saved = await saveDraft(db, null, 0, content, 'editor@example.com');
      sqlite.prepare('UPDATE site_updates SET published_at = ? WHERE id = ?').run(index + 1, saved!.id);
    }
    assert.deepEqual((await readPublishedUpdates(db, false, 'arknights')).map(note => note.edition), [undefined, 'both']);
    assert.deepEqual((await readPublishedUpdates(db, false, 'endfield')).map(note => note.edition), ['endfield', 'both']);
    assert.deepEqual((await readPublishedUpdates(db, true, 'arknights')).map(note => note.edition), [undefined]);
    assert.deepEqual((await readPublishedUpdates(db, true, 'endfield')).map(note => note.edition), ['endfield']);
    assert.equal((await readPublishedUpdates(db, false)).length, 3);
  } finally { sqlite.close(); }
});
