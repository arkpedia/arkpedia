import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import SiteUpdateText from '../../components/site-updates/SiteUpdateText';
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

test('major updates remain private until an editor publishes the saved revision', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = { prepare: (sql: string) => {
    const statement = sqlite.prepare(sql);
    return {
      all: async () => ({ results: statement.all() }),
      bind: (...args: (string | number)[]) => ({
        first: async (column?: string) => {
          const row = statement.get(...args);
          return (column ? row?.[column] : row) ?? null;
        },
      }),
    };
  } } as unknown as D1Database;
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
