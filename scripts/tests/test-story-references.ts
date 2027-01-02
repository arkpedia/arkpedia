import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { visibleEventVideos } from '../../components/events/EventVideos';
import { eventMedals } from '../../lib/events/eventMedalsServer';
import { isRerun } from '../../lib/events/eventName.mjs';
import { eventVideoSource } from '../../lib/events/eventVideoSource';
import { permanentEventListing } from '../../lib/events/modeDetails';
import { readEventLink } from '../../lib/events/rewardTabs';
import { getEventCalendar, PREDICTED_GAP_DAYS } from '../../lib/home/frontPageContent';
import { getCanonicalSchedule } from '../../lib/schedule/canonicalServer';
import { scheduleModeRelease } from '../../lib/schedule/modeReleases';
import { eventPanelHref, eventReferences } from '../../lib/story/relatedLinks';
import { chapterTerminal, loreVideos, relatedMenu, terraJourney } from '../../lib/story/relatedMenus';

const { entries }: { entries: { id: string }[] } = JSON.parse(readFileSync('data/story-reader-library.json', 'utf8'));

test('the calendar and real event section selectors resolve every advertised chapter destination', async () => {
  const events = new Set(getEventCalendar().map(event => event.name));
  // The event page also publishes permanent game modes outside the calendar.
  for (const entry of getCanonicalSchedule().events) {
    const listing = permanentEventListing(scheduleModeRelease(entry, PREDICTED_GAP_DAYS));
    if (listing) events.add(listing.name);
  }
  const pages = new Set();
  let pvs = 0, medals = 0;
  for (const { id } of entries) {
    const item = eventReferences(id);
    if (!item) continue;
    const { name } = item;
    assert(events.has(name) && !isRerun(name), name);
    assert(!pages.has(name), name);
    pages.add(name);
    const hasVideo = visibleEventVideos(await eventVideoSource(name)).some(video => video.kind !== 'music');
    assert.equal(item.pvs, hasVideo, id);
    assert.equal(item.medals, !!(await eventMedals(name))?.medals.length, id);
    const panels = (['pvs', 'medals'] as const).filter(panel => item[panel]);
    assert(panels.length);
    for (const panel of panels) {
      const url = new URL(eventPanelHref(name, panel), 'https://example.test');
      assert.equal(decodeURIComponent(url.pathname), '/events/' + name);
      assert.equal(readEventLink(url.hash, panels, [])?.section, panel);
      if (panel === 'pvs') pvs++;
      else medals++;
    }
  }
  assert(pvs >= 88 && medals >= 73);
  assert.equal(eventReferences('main_17')?.name, '[Celebration] Critical Phase Transition');
  assert.equal(eventReferences('act6d5')?.name, '[Celebration] Half Year Anniversary');
  assert.equal(eventReferences('act50side')?.name, '[Side Story – Crossover] Thunder in the Azure Dream');
  assert.equal(eventReferences('main_0'), undefined);
  assert.equal(eventReferences('__proto__'), undefined);
});

test('Timo has one chapter menu per observed group of videos and pictures, separate from episodes', () => {
  const menus = entries.flatMap(({ id }) => relatedMenu(id) ?? []);
  const totals = new Map<string, number[]>();
  for (const menu of menus) {
    const url = new URL(menu.href);
    assert.equal(url.origin, 'https://arknights.timo.beer');
    assert.equal(url.search, '');
    assert.equal(url.hash, menu.trailers ? '#stories' : '');
    const key = url.pathname.split('/')[1];
    const sum = totals.get(key) ?? [0, 0, 0, 0];
    totals.set(key, [sum[0] + 1, sum[1] + menu.first, sum[2] + menu.after, sum[3] + menu.galleries]);
  }
  assert.equal(new Set(menus.map(menu => menu.href)).size, 93);
  assert.deepEqual(totals.get('main'), [13, 44, 3, 5]);
  assert.deepEqual(totals.get('integrated-strategies'), [5, 8, 0, 3]);
  assert.deepEqual(totals.get('reclamation'), [2, 3, 0, 0]);
  assert.deepEqual(totals.get('side')?.map((n, i) => n + totals.get('vignettes')![i]), [73, 177, 5, 33]);
  assert.equal(relatedMenu('act21mini')?.href, 'https://arknights.timo.beer/vignettes/bolivar-diagnosed');
  assert.equal(relatedMenu('act29side')?.href, 'https://arknights.timo.beer/side/zwillingsturme-im-herbst');
  assert.equal(relatedMenu('act25side')?.galleries, 3);
  assert.equal(relatedMenu('rogue_4_month_team_1'), undefined);
  assert.equal(relatedMenu('limbus_pilgrimage'), undefined);
  assert.equal(relatedMenu('constructor'), undefined);
  assert.equal(chapterTerminal, 'https://arknights.timo.beer/main/chapter-17/terminal');
  assert.equal(loreVideos, 'https://arknights.timo.beer/lore-videos');
  assert.equal(terraJourney, 'https://arknights.timo.beer/side-content/terra-a-journey');
});
