import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { adminFeed, adminSummary } from '../../lib/dashboard/summary';
import { guideRoster } from '../../lib/dashboard/operatorGuide';
import { byNewestRelease } from '../../lib/dashboard/operatorGuideOrder';
import { editedGuideCounts } from '../../lib/dashboard/operatorGuideStore';

// The real migrations, so a renamed column or a changed time format fails here.
const MIGRATIONS = ['0025_campaign_editor', '0026_operator_guides', '0027_sponsor_rotations', '0032_page_visibility', '0033_site_updates',
  '0034_release_queue', '0035_skin_shop_review', '0036_staged_app_releases', '0039_offline_events', '0041_video_placements'];
const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 7, 12);
const sha = (letter: string) => letter.repeat(40);

function database(skip: string[] = []) {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of MIGRATIONS) if (!skip.includes(name)) sqlite.exec(fs.readFileSync(`migrations/accounts/${name}.sql`, 'utf8'));
  // The seeded announcement is published by a later migration step in production; here it
  // would count as a draft, so the fixture starts from an empty table.
  if (!skip.includes('0033_site_updates')) sqlite.exec('DELETE FROM site_updates');
  const statement = (sql: string, values: unknown[] = []) => ({
    bind: (...bound: unknown[]) => statement(sql, bound),
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
  });
  return { sqlite, db: { prepare: (sql: string) => statement(sql) } as unknown as D1Database };
}

function fill(sqlite: InstanceType<typeof DatabaseSync>) {
  const release = sqlite.prepare(`INSERT INTO release_queue (source, base, fingerprint, pull_request, title, paths, state, updated_at, actor, version)
    VALUES (?, ?, 'f', ?, ?, '["/"]', ?, ?, 'first@example.org', ?)`);
  release.run(sha('a'), sha('0'), 1, 'An older build, published', 'published', NOW - 5 * HOUR, 'v1');
  release.run(sha('b'), sha('0'), 2, 'Queued before that publication', 'queued', NOW - 6 * HOUR, 'v2');
  release.run(sha('c'), sha('0'), 3, 'Queued without a staged version', 'queued', NOW - 2 * HOUR, null);
  release.run(sha('d'), sha('0'), 4, 'Queued and waiting', 'queued', NOW - HOUR, 'v4');
  release.run(sha('e'), sha('0'), 5, 'Stopped for review', 'needs_review', NOW - 3 * HOUR, 'v5');
  const update = sqlite.prepare('INSERT INTO site_updates (id, payload, major, revision, published_at, updated_at, actor) VALUES (?, ?, 0, 1, ?, ?, ?)');
  update.run('draft-one', JSON.stringify({ title: 'A draft announcement', body: 'x', major: false, images: [] }), null, NOW - 4 * HOUR, 'second@example.org');
  update.run('live-one', JSON.stringify({ title: 'A published announcement', body: 'x', major: false, images: [] }), NOW - 7 * HOUR, NOW - 7 * HOUR, 'second@example.org');
  const event = sqlite.prepare('INSERT INTO offline_events (id, event_key, payload, revision, published_at, updated_at, actor) VALUES (?, ?, ?, 1, ?, ?, ?)');
  event.run('e1', 'k1', JSON.stringify({ name: 'A convention draft' }), null, NOW - 8 * HOUR, 'first@example.org');
  event.run('e2', 'k2', JSON.stringify({ name: 'Another draft' }), null, NOW - 9 * HOUR, 'first@example.org');
  event.run('e3', 'k3', JSON.stringify({ name: 'A published convention' }), NOW - 10 * HOUR, NOW - 10 * HOUR, 'first@example.org');
  const iso = (hours: number) => new Date(NOW - hours * HOUR).toISOString();
  const campaign = sqlite.prepare('INSERT INTO campaign_editor_revisions VALUES (?, ?, ?, ?, 1, ?)');
  const art = { image: '/a.webp', width: 1800, height: 400, alt: 'Page', placements: ['header'], sponsor: 'Sample' };
  campaign.run('sample-draft', 1, 'first@example.org', iso(11), JSON.stringify({ ...art, id: 'sample-draft', status: 'draft' }));
  campaign.run('sample-live', 1, 'first@example.org', iso(13), JSON.stringify({ ...art, id: 'sample-live', status: 'active' }));
  campaign.run('sample-live', 2, 'second@example.org', iso(0.5), JSON.stringify({ ...art, id: 'sample-live', status: 'active', alt: 'New words' }));
  sqlite.prepare('INSERT INTO sponsor_rotations (placement, revision, turns, editor, updated_at) VALUES (?, 1, ?, ?, ?)')
    .run('header', '[]', 'first@example.org', iso(12));
  const guide = sqlite.prepare('INSERT INTO operator_guide_edits (operator_id, field, revision, value_json, editor, updated_at) VALUES (?, ?, 1, ?, ?, ?)');
  guide.run('char_350_surtr', 's3', JSON.stringify({ kind: 'mastery', entries: [] }), 'second@example.org', iso(1.5));
  guide.run('char_000_unknown', 's1', null, 'second@example.org', iso(14));
  const video = sqlite.prepare('INSERT INTO video_placement_edits (target, video_id, revision, removed, value_json, editor, updated_at) VALUES (?, ?, 1, ?, ?, ?, ?)');
  video.run('operator:char_350_surtr', 'vid1', 0, JSON.stringify({ videoId: 'vid1', title: 'A guide video' }), 'first@example.org', iso(2.5));
  video.run('event:Sample Event', 'vid2', 1, JSON.stringify({ videoId: 'vid2', title: 'A removed video' }), 'first@example.org', iso(15));
  sqlite.prepare("UPDATE skin_shop_review SET candidate_id = ?, live_id = ?, held = 1, publish_at = ? WHERE singleton = 1")
    .run('c'.repeat(64), 'b'.repeat(64), NOW + HOUR);
  const page = sqlite.prepare("INSERT OR REPLACE INTO page_visibility (id, mode, show_at, hide_at, revision, editor) VALUES (?, 'scheduled', ?, ?, 1, 'x')");
  page.run('ccb', NOW + HOUR, null);
  page.run('dps', NOW - 2 * HOUR, NOW - HOUR);
}

test('the summary counts what waits, and leaves out builds a later publication overtook', async () => {
  const { sqlite, db } = database();
  try {
    fill(sqlite);
    const staged = await adminSummary(db, { production: true, staged: true, now: NOW });
    // Of the three queued builds, one predates the latest publication and one has no staged version.
    assert.deepEqual(staged.releases, { queued: 1, publishing: 0, needsReview: 1 });
    assert.deepEqual(staged.announcements, { drafts: 1 });
    assert.deepEqual(staged.offlineEvents, { drafts: 2 });
    assert.deepEqual(staged.skinPlanner, { pending: true, held: true, publishAt: NOW + HOUR });
    assert.deepEqual(staged.campaigns, { drafts: 1 });
    // A schedule that has run out no longer waits.
    assert.deepEqual(staged.pages, { scheduled: 1 });
    assert.deepEqual(staged.unavailable, []);
    assert.equal(staged.checkedAt, NOW);
    assert.equal('feed' in staged, false);
    // Outside staged mode a build without a staged version still waits.
    assert.equal((await adminSummary(db, { production: true, staged: false, now: NOW })).releases?.queued, 2);

    // Releases and the skin review exist on production only: elsewhere they are named, not counted.
    const preview = await adminSummary(db, { production: false, staged: true, now: NOW });
    assert.equal(preview.releases, undefined);
    assert.equal(preview.skinPlanner, undefined);
    assert.deepEqual(preview.unavailable.sort(), ['releases', 'skinPlanner']);
    assert.deepEqual(preview.announcements, { drafts: 1 });
  } finally { sqlite.close(); }
});

test('a table that cannot be read is named and the other sections still answer', async () => {
  const { sqlite, db } = database(['0039_offline_events', '0041_video_placements']);
  try {
    const summary = await adminSummary(db, { production: true, staged: true, now: NOW });
    assert.deepEqual(summary.unavailable, ['offlineEvents']);
    assert.equal(summary.offlineEvents, undefined);
    assert.deepEqual(summary.announcements, { drafts: 0 });
    assert.deepEqual(summary.releases, { queued: 0, publishing: 0, needsReview: 0 });
    assert.deepEqual(summary.skinPlanner, { pending: false, held: false, publishAt: null });
    // The feed loses those tables' rows and keeps the rest.
    sqlite.prepare('INSERT INTO sponsor_rotations (placement, revision, turns, editor, updated_at) VALUES (?, 1, ?, ?, ?)')
      .run('mobile-menu', '[]', 'first@example.org', new Date(NOW).toISOString());
    assert.deepEqual((await adminFeed(db, new Map(), true)).map(row => [row.kind, row.subject]), [['rotation-saved', 'mobile-menu']]);
  } finally { sqlite.close(); }
});

test('the feed merges text and millisecond timestamps into one order and names what it can', async () => {
  const { sqlite, db } = database();
  try {
    fill(sqlite);
    const names = new Map([['operator:char_350_surtr', 'Surtr'], ['event:Sample Event', 'Sample Event']]);
    const feed = await adminFeed(db, names, true);
    assert.deepEqual(feed.map(row => [row.kind, row.subject, Math.round((NOW - row.at) / HOUR * 10) / 10]), [
      ['campaign-saved', 'sample-live', 0.5],
      ['release-queued', 'Queued and waiting', 1],
      ['guide-edited', 'Surtr', 1.5],
      ['release-queued', 'Queued without a staged version', 2],
      ['video-saved', 'Surtr', 2.5],
      ['release-needs-review', 'Stopped for review', 3],
      ['announcement-draft', 'A draft announcement', 4],
      ['release-published', 'An older build, published', 5],
      // The feed is a record of what happened: this build was queued, whatever overtook it since.
      ['release-queued', 'Queued before that publication', 6],
      ['announcement-published', 'A published announcement', 7],
      ['event-draft', 'A convention draft', 8],
      ['event-draft', 'Another draft', 9],
      ['event-published', 'A published convention', 10],
      ['campaign-saved', 'sample-draft', 11],
      ['rotation-saved', 'header', 12],
      // An operator the catalogue does not name keeps its row and has no subject.
      ['guide-restored', '', 14],
      ['video-removed', 'Sample Event', 15],
    ]);
    const guide = feed.find(row => row.kind === 'guide-edited')!;
    assert.deepEqual([guide.operator, guide.detail, guide.actor], [true, 's3', 'second@example.org']);
    assert.equal(feed.find(row => row.kind === 'guide-restored')!.operator, undefined);
    assert.equal(feed.find(row => row.kind === 'video-removed')!.operator, undefined);
    assert.deepEqual([feed[0].campaign, feed[0].detail], ['sample-live', 'Page artwork']);
    assert.equal(feed.find(row => row.kind === 'release-published')!.detail, '#1');
    // Off production the release queue is not read.
    assert.equal((await adminFeed(db, names, false)).some(row => row.kind.startsWith('release-')), false);
  } finally { sqlite.close(); }
});

test('the guides picker marks an operator by the skills that carry an edit, and nothing else', async () => {
  const { sqlite, db } = database();
  try {
    const guide = sqlite.prepare('INSERT INTO operator_guide_edits (operator_id, field, revision, value_json, editor, updated_at) VALUES (?, ?, 1, ?, ?, ?)');
    const mastery = JSON.stringify({ kind: 'mastery', entries: [] });
    const at = new Date(NOW).toISOString();
    guide.run('char_350_surtr', 's2', mastery, 'first@example.org', at);
    guide.run('char_350_surtr', 's3', mastery, 'first@example.org', at);
    // A caption on a guide video is the Videos view's, and a restored skill has no value.
    guide.run('char_350_surtr', 'video:abc', JSON.stringify({ kind: 'video', label: 'x', creator: 'y' }), 'first@example.org', at);
    guide.run('char_002_amiya', 's1', null, 'first@example.org', at);
    guide.run('char_002_amiya', 'video:abc', JSON.stringify({ kind: 'video', label: 'x', creator: 'y' }), 'first@example.org', at);
    assert.deepEqual([...await editedGuideCounts(db)], [['char_350_surtr', 2]]);
    const operators = [{ name: 'Surtr', rarity: 6, class: 'Guard' }, { name: 'Amiya', rarity: 5, class: 'Caster' }];
    assert.deepEqual(guideRoster(operators, new Map([['Surtr', 2]])), [{ ...operators[0], edited: 2 }, operators[1]]);
    assert.deepEqual(guideRoster(operators), operators);
  } finally { sqlite.close(); }
});

test('the guides picker lists the newest release first, and an undated record last', () => {
  const roster = guideRoster([
    { name: 'Old six', rarity: 6, class: 'Guard', releaseAt: '2020-01-16T10:00:00-07:00' },
    { name: 'Undated six', rarity: 6, class: 'Guard' },
    { name: 'New four', rarity: 4, class: 'Medic', releaseAt: '2026-11-20T10:00:00-07:00' },
    { name: 'Dated by day', rarity: 5, class: 'Caster', characterInfo: { 'Release Date': '2024/05/01' } },
    { name: 'Undated five', rarity: 5, class: 'Caster' },
  ]);
  assert.equal(roster[0].released, Date.parse('2020-01-16T10:00:00-07:00'));
  assert.equal('released' in roster[1], false);
  // Rarity no longer leads: a new four-star is above an old six-star.
  assert.deepEqual(roster.slice().sort(byNewestRelease).map(row => row.name), ['New four', 'Dated by day', 'Old six', 'Undated six', 'Undated five']);
});
