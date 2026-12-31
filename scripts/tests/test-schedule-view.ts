import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import './css-modules';
import { renderOnHost } from './host-clock';
import ScheduleEventList from '@/components/schedule/ScheduleEventList';
import type { EventRow, EventRowView } from '@/lib/schedule/eventRows';
import { scheduleBarSources } from '@/lib/schedule/scheduleDates';
import { schedulePresentation } from '@/lib/schedule/schedulePresentation';
import type { ScheduleEvent } from '@/lib/schedule/scheduleTypes';
import { liveTileNamesAt, scheduleViewAt } from '@/lib/schedule/scheduleView';
import type { RegionalSchedule } from '@/lib/time/regional';

const start = Date.parse('2026-11-01T15:00:00Z');
const end = Date.parse('2026-11-15T11:00:00Z');
const hour = 3_600_000;
const iso = (time: number) => new Date(time).toISOString();
const blank = { dateRange: null, note: null };
const event: ScheduleEvent = {
  name: 'Test event', poster: '/event.webp', year: 2026, cn: blank, tw: blank,
  global: { ...blank, dateRange: '2026/11/01–2026/11/15', startAt: iso(start), endAt: iso(end), status: 'announced' },
};
const row: EventRow = {
  name: event.name, poster: event.poster, dateRange: event.global.dateRange!, isPredicted: false,
  start, end, pullBanner: { name: 'Test banner', end }, featuredOperators: [],
};
const regional = { startAt: iso(start - 8 * hour), endAt: iso(end - 8 * hour), status: 'announced', timingSource: 'fixture' };
const schedule: RegionalSchedule = {
  sources: {}, events: { [event.name]: { ...regional, localName: '告知' } },
  banners: { 'Test banner': { ...regional, endAt: iso(end - 10 * hour) } },
};
const source = { globalEvents: [event], calendarRows: [row], externalEvents: [] };
const jpAt = (now: number) => scheduleViewAt({ ...source, server: 'jp', schedule, now });
const official = { lang: 'ko', event: () => ({ name: '번역', art: '/translated.webp' }), banner: () => null };

test('a saved server can add a LIVE badge after first paint without changing tile geometry or link identity', () => {
  const requestNow = start - hour;
  const first = scheduleViewAt({ ...source, server: 'en', schedule: undefined, now: requestNow });
  const tiles = liveTileNamesAt(first.regionalRows, requestNow);
  assert.equal(first.upcoming[0].isOngoing, false);
  assert.equal(tiles.has(event.name), false);
  const local = jpAt(requestNow);
  assert.equal(local.upcoming[0].isOngoing, true);
  assert.equal(liveTileNamesAt(local.regionalRows, requestNow).has(event.name), true, 'a client navigation on JP starts with a tile');
  const list = createElement(ScheduleEventList, {
    upcoming: local.upcoming, past: local.past, liveTiles: tiles, showPast: false,
    presentation: schedulePresentation({ schedule, server: 'jp', globalSchedule: undefined, official, now: requestNow }),
    onPeriodChange() {}, onOpenBanner() {}, onSync() {},
  });
  const html = renderOnHost('UTC', requestNow, list);
  assert.equal(renderOnHost('America/Los_Angeles', end + hour, list), html);
  assert.match(html, /class="events-row"/);
  assert.match(html, /class="badge-live [^"]+">LIVE/);
  assert.match(html, /lang="ja">告知/);
  assert.match(html, /href="\/events\/Test%20event"/);
  assert.match(html, /href="\/pull-planner\?banner=Test\+banner"/);
});

test('a known Global event without an EN pool keeps the planner forecast deadline', () => {
  const close = end - 7 * 24 * hour;
  const calendarRows = [{ ...row, pullBanner: { name: 'Test banner', end: close } }];
  const at = (now: number) => scheduleViewAt({ ...source, calendarRows, server: 'en', schedule: undefined, now });
  assert.equal(at(close - 1).upcoming[0].pullBannerName, 'Test banner');
  assert.equal(at(close).upcoming[0].pullBannerName, null);
  assert.equal(at(close).upcoming[0].isOngoing, true);
});

test('an older EN client table cannot override an exported correction or a separate pool close', () => {
  const close = end - 7 * 24 * hour;
  const calendarRows = [{ ...row, pullBanner: { name: 'Test banner', end: close } }];
  const at = (now: number) => scheduleViewAt({ ...source, calendarRows, server: 'en', schedule, now });
  const upcoming = at(start - 1);
  assert.equal(upcoming.upcoming[0].isOngoing, false);
  assert.equal(upcoming.eventByName.get(event.name)?.global.startAt, iso(start));
  assert.equal(upcoming.eventByName.get(event.name)?.global.endAt, iso(end));
  assert.equal(at(close - 1).upcoming[0].pullBannerName, 'Test banner');
  assert.equal(at(close).upcoming[0].pullBannerName, null);
});

test('the local planner link expires before the event moves from Upcoming to Past at the regional close', () => {
  assert.equal(jpAt(start).eventByName.get(event.name)?.global.startAt, regional.startAt);
  assert.equal(jpAt(end - 10 * hour - 1).upcoming[0].pullBannerName, 'Test banner');
  assert.equal(jpAt(end - 10 * hour).upcoming[0].pullBannerName, null);
  const closed = jpAt(end - 8 * hour);
  assert.deepEqual(closed.upcoming, []);
  assert.deepEqual(closed.past.map(entry => entry.name), [event.name]);
  assert.deepEqual(closed.timelineRows.map(entry => entry.name), [event.name]);
  assert.equal(closed.eventByName.get(event.name)?.global.endAt, regional.endAt);
});

test('neither a live Global banner nor a CN forecast creates a KR calendar bar', () => {
  const banner = { ...event, name: 'Banner', bannerName: 'Banner' };
  const forecast: ScheduleEvent = {
    ...event, name: 'Forecast', bannerName: 'Forecast', cn: event.global,
    global: { ...event.global, status: undefined, releaseTiming: 'cn-estimate' },
  };
  const calendarRows = [banner, forecast].map(({ name, bannerName }) => ({ ...row, name, bannerName, isPredicted: name === forecast.name }));
  const at = (now: number) => scheduleViewAt({ globalEvents: [banner, forecast], calendarRows, externalEvents: [], schedule: undefined, server: 'kr', now });
  for (const now of [start - 1, start]) {
    const view = at(now);
    assert.deepEqual(view.upcoming, []);
    assert.deepEqual(view.events, []);
    assert.deepEqual(scheduleBarSources([], view.timelineRows, 'kr', now), []);
  }
  const withdrawn = scheduleViewAt({ globalEvents: [forecast], calendarRows: [calendarRows[1]], externalEvents: [], schedule: undefined, server: 'en', now: start });
  assert.equal(withdrawn.upcoming[0].dateRange, 'Global date unannounced');
  assert.equal(withdrawn.eventByName.get(forecast.name)?.global.dateRange, null, 'the drawer cannot restore an expired estimate');
  assert.equal(forecast.global.dateRange, row.dateRange, 'the original release remains intact');
});

test('legacy rows without instants, undated banners and calendar-only records retain their identities', () => {
  const legacy: EventRowView = {
    name: 'Legacy', dateRange: row.dateRange, poster: null, isOngoing: true,
    isPredicted: false, pullBannerName: null, featuredOperators: [],
  };
  const undated = { ...event, name: 'Undated', bannerName: 'Undated', global: blank };
  const future = {
    ...row, name: undated.name, bannerName: undated.name, dateRange: 'Global date unannounced',
    start: Number.MAX_SAFE_INTEGER, end: Number.MAX_SAFE_INTEGER,
  };
  const other = { ...event, name: 'External' };
  const view = scheduleViewAt({
    globalEvents: [event, undated], calendarRows: [legacy, future], externalEvents: [other],
    server: 'en', schedule: undefined, now: end,
  });
  assert.deepEqual(view.upcoming[0], legacy);
  assert.deepEqual(view.upcoming.map(entry => entry.name), ['Legacy', 'Undated']);
  assert.deepEqual(view.timelineRows.map(entry => entry.name), [event.name, 'Legacy', 'Undated']);
  assert.equal(view.eventByName.get(undated.name)?.global.startAt, undefined);
  assert.equal(view.eventByName.get(other.name), other);
});

test('the archive paginates confirmed rows while Upcoming and Past keep distinct empty states', () => {
  const globalEvents = Array.from({ length: 25 }, (_, index) => ({ ...event, name: `Archive ${String(index).padStart(2, '0')}` }));
  const { past } = scheduleViewAt({ globalEvents, calendarRows: [], externalEvents: [], schedule: undefined, server: 'en', now: end });
  const render = (showPast: boolean, history: typeof past) => renderOnHost('UTC', end, createElement(ScheduleEventList, {
    upcoming: [], past: history, liveTiles: new Set([past[0].name]), showPast,
    presentation: schedulePresentation({ schedule: undefined, server: 'en', globalSchedule: undefined, official, now: end }),
    onPeriodChange() {}, onOpenBanner() {}, onSync() {},
  }));
  const archive = render(true, past);
  assert.match(archive, /25 events · newest first/);
  assert.equal(archive.match(/<time /g)?.length, 24);
  assert.match(archive, /class="load-on-scroll"/);
  assert.doesNotMatch(archive, /is-live|badge-live|pull-planner|Archive%2024/);
  assert.match(render(false, past), /No ongoing or upcoming events/);
  assert.match(render(true, []), /No past events with confirmed dates/);
});
