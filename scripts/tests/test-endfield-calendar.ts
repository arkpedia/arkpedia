import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bannerFaces, countdown, currentVersion, dayLabel, duringVersion, endText, nextBanner, openBanners, readCalendar, serverDay, span, timeLabel, timeline, type Calendar, type Entry } from '../../endfield/lib/calendar';
import { cleanNews } from '../../endfield/lib/news';
import { readRecord } from '../../endfield/lib/files';
import { samePlacements } from '../../lib/sponsors/campaignSchedule';
import { checkSponsorCampaigns, sponsorCampaignsFor, type SponsorCampaign } from '../../lib/sponsors/campaigns';

const at = (iso: string) => Date.parse(iso);
// 12:00 server time is two instants, 13 hours apart.
const noon = (day: string) => ({ asia: `${day}T04:00:00Z`, americas: `${day}T17:00:00Z` });
const entry = (id: string, start: string, end: string | null, more: Partial<Entry> = {}): Entry => ({
  id, group: 'headhunting', kind: 'RE-Factor Headhunting', name: id, start: noon(start), end: end ? noon(end) : null, ...more,
});
const calendar: Calendar = { versions: [
  { version: '2.0', title: 'Two', start: '2030-02-10T04:00:00Z', end: '2030-03-24T22:00:00Z', endExpected: true, notice: '', cover: '', entries: [
    entry('rerun', '2030-02-12', '2030-02-20'),
    entry('new', '2030-02-12', '2030-03-01', { kind: 'Chartered Headhunting' }),
    entry('after', '2030-02-20', '2030-03-10'),
    entry('mode', '2030-02-15', null, { group: 'gameplay', permanent: true }),
  ] },
  { version: '1.0', title: 'One', start: '2030-01-01T04:00:00Z', end: '2030-02-09T22:00:00Z', notice: '', cover: '', entries: [
    entry('carried', '2030-01-20', '2030-02-14', { group: 'issue' }), entry('done', '2030-01-02', '2030-01-20'), entry('open', '2030-01-02', null, { group: 'gameplay' }),
  ] },
] };
const [two, one] = calendar.versions;

test('a banner opens and closes at each server\'s own moment, the new operator\'s first', () => {
  assert.deepEqual(openBanners(calendar, 'asia', at('2030-02-12T05:00:00Z')).map(e => e.id), ['new', 'rerun']);
  assert.deepEqual(openBanners(calendar, 'americas', at('2030-02-12T05:00:00Z')), []);
  // The closing instant is the next one's opening: never both, never neither.
  assert.deepEqual(openBanners(calendar, 'asia', at('2030-02-20T04:00:00Z')).map(e => e.id), ['new', 'after']);
  assert.deepEqual(openBanners(calendar, 'americas', at('2030-02-20T04:00:00Z')).map(e => e.id), ['new', 'rerun']);
  assert.equal(nextBanner(calendar, 'asia', at('2030-02-13T00:00:00Z'))?.id, 'after');
});

test('a banner shows three operators at most, those with their rate up first', () => {
  const people = (...names: string[]) => names.map(name => ({ name }));
  const shown = (operators?: string[], earlier?: string[]) => {
    const faces = bannerFaces(entry('x', '2030-02-12', null, { ...(operators && { operators: people(...operators) }), ...(earlier && { earlier: people(...earlier) }) }));
    return [faces.raised, faces.earlier].map(list => list.map(({ name }) => name).join());
  };
  assert.deepEqual(shown(['New'], ['Last', 'Before']), ['New', 'Last,Before']);
  assert.deepEqual(shown(['A', 'B'], ['Last', 'Before']), ['A,B', 'Last']);
  assert.deepEqual(shown(['A', 'B', 'C', 'D'], ['Last']), ['A,B,C', '']);
  assert.deepEqual(shown(), ['', '']);
});

test('a version shows its own entries and what an earlier one still had dated into it', () => {
  assert.equal(currentVersion(calendar, at('2030-02-10T03:59:00Z')), one);
  assert.equal(currentVersion(calendar, at('2030-02-10T04:00:00Z')), two);
  assert.deepEqual(duringVersion(calendar, two, 'asia').map(e => e.id), ['carried', 'rerun', 'new', 'after', 'mode']);
  const { days, first, rows } = timeline(calendar, two, 'asia');
  assert.equal(first, serverDay(at(two.start), 'asia'));
  assert.equal(dayLabel(first, 'asia'), 'Feb 10');
  assert.equal(days, 44);
  const bars = rows.flatMap(row => row.bars);
  for (const bar of bars) assert.ok(bar.from >= 0 && bar.to <= days && bar.to > bar.from, bar.entry.id);
  const bar = (id: string) => bars.find(b => b.entry.id === id)!;
  assert.ok(bar('carried').cutStart && bar('mode').open && !bar('rerun').open);
  // Back to back shares a lane, at once does not.
  assert.equal(bar('rerun').lane, bar('after').lane);
  assert.notEqual(bar('rerun').lane, bar('new').lane);
});

test('an end is said as surely as the notes say it', () => {
  const now = at('2030-02-13T00:00:00Z');
  const [rerun] = two.entries;
  assert.equal(countdown(rerun, 'asia', now), 'Ends in 7 days');
  assert.equal(endText(rerun, 'americas'), 'Feb 20, 12:00 server time');
  assert.equal(timeLabel(at(rerun.end!.asia), 'asia'), 'Feb 20, 12:00');
  const expected = { ...rerun, endExpected: true };
  assert.equal(countdown(expected, 'asia', now), 'Ends in about 7 days');
  assert.equal(endText(expected, 'asia'), 'About Feb 20, when the version ends');
  assert.equal(endText({ ...rerun, end: null, bannersLeft: 1 }, 'asia'), 'After 1 more Chartered banner');
  assert.equal(endText({ ...rerun, end: null }, 'asia'), 'No end date given');
  assert.deepEqual([span(90_000), span(3_600_000), span(47 * 3_600_000), span(49 * 3_600_000)], ['2m', '1h 00m', '47h 00m', '2 days']);
});

test('a record from www is checked before it is drawn', () => {
  assert.equal(readCalendar(null), null);
  assert.equal(readCalendar({ versions: [] }), null);
  const bad = structuredClone(calendar) as unknown as { versions: { notice: string; cover: string; entries: unknown[] }[] };
  bad.versions[0].notice = 'javascript:alert(1)';
  bad.versions[0].cover = 'https://example.com/a.png';
  bad.versions[0].entries.push({ id: 'x', group: 'unknown', name: 'x', start: noon('2030-02-12'), end: null }, { id: 'y', group: 'event', name: 'y' }, null);
  const read = readCalendar(bad)!;
  assert.deepEqual([read.versions[0].notice, read.versions[0].cover, read.versions[0].entries.length], ['', '', 4]);
  const post = { id: '1', title: 'Post', category: 'news', date: '2030-01-01', cover: '', url: 'https://endfield.gryphline.com/en-us/news/1', sticky: false };
  assert.deepEqual(cleanNews([post, { ...post, id: '2', url: 'https://example.com/' }, { ...post, id: '3', category: 'x' }, null]).map(p => p.id), ['1']);
});

const published = readCalendar(readRecord('endfield-events.json'));
test('every published entry can be placed on its version\'s timeline', { skip: !published && 'Earlier content snapshot' }, () => {
  const ids = published!.versions.flatMap(version => version.entries.map(e => e.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const version of published!.versions) for (const server of ['asia', 'americas'] as const) {
    assert.ok(timeline(published!, version, server).rows.some(row => row.group === 'headhunting'), version.version);
  }
});

test('an ad is for one site, and Endfield\'s keeps to the places and dates that site has', () => {
  const ad: SponsorCampaign = { id: 'a', sponsor: 'S', status: 'active', url: 'https://example.com/', image: '/advertisements/sponsor/a.webp', width: 900, height: 200, alt: 'A', placements: ['header'], startAt: null, endAt: null };
  const endfield: SponsorCampaign = { ...ad, id: 'b', edition: 'endfield' };
  const table = checkSponsorCampaigns({ version: 1, campaigns: [ad, endfield] });
  assert.deepEqual(sponsorCampaignsFor(table, 'header', 0).map(c => c.id), ['a']);
  assert.deepEqual(sponsorCampaignsFor(table, 'header', 0, false, 'endfield').map(c => c.id), ['b']);
  assert.equal(samePlacements(ad, endfield), false);
  for (const wrong of [{ edition: 'arknights' }, { placements: ['support'] }, { eventActivityId: 'act1' }]) {
    assert.throws(() => checkSponsorCampaigns({ version: 1, campaigns: [{ ...endfield, ...wrong }] }));
  }
});
