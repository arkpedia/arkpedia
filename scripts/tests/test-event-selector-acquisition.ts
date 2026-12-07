import assert from 'node:assert/strict';
import { test } from 'node:test';
import eventRewardsData from '../../data/event-rewards.json';
import eventAnnouncementsData from '../../data/event-announcements.json';
import { eventExtras, tableRewardStores, type EventRewardsFile } from '../../lib/events/tableRewards';
import { announcedEventRewards, formatTicketPackName, resolveTicketAcquisitionFromProps, type TicketAcquisition } from '../../lib/events/ticketAcquisition';

const eventRewards = eventRewardsData as unknown as EventRewardsFile;
const announcementEvents = Object.keys((eventAnnouncementsData as { events: Record<string, unknown> }).events);

const EXPECTED_EVENT_TICKETS: Record<string, Record<string, { acquisition: TicketAcquisition; packName?: string }>> = {
  '[Celebration] 1st Anniversary Celebration': {
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Doctor’s Choice Package' },
  },
  '[Celebration] Absolved Will Be the Seekers': {
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  '[Celebration] Critical Phase Transition': {
    'Special Event Transfer Permit': { acquisition: 'free' },
    '2026 Celebration Operator Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
    'Top Operator Transfer Permit - Kernel': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack - Kernel' },
  },
  '[Celebration] Fan Appreciation Event': {
    'Fan Appreciation Operator Permit': { acquisition: 'paid', packName: 'Fan Appreciation Headhunting Pack' },
  },
  '[Intermezzo – Celebration] Lone Trail': {
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  '[Intermezzo – Celebration] Stultifera Navis': {
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  '[Intermezzo – Celebration] Under Tides': {
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  '[Side Story – Carnival] Ato': {
    'Top Operator Activity Transfer Permit': { acquisition: 'free' },
  },
  '[Side Story – Carnival] Till the Lands Become an Orange': {
    '高级干员活动调用凭证': { acquisition: 'free' },
  },
  '[Side Story – Celebration] I Portatori dei Velluti': {
    'Top Operator Transfer Permit - Kernel': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack - Kernel' },
    'Thank-You Celebration Operator Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  '[Side Story – Celebration] Retracing Our Steps': {
    'Thank-You Celebration Operator Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
    'Top Operator Transfer Permit - Kernel': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack - Kernel' },
  },
  "[Side Story – Celebration] The Masses' Travels": {
    'Top Operator Transfer Permit - Kernel': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack - Kernel' },
    'Top Operator Transfer Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  "[Side Story – Celebration] Vremya, v Put'!": {
    '感谢庆典干员凭证': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
    '中坚高级干员调用凭证': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack - Kernel' },
  },
  '[Side Story – Celebration] Zwillingstürme im Herbst': {
    'Thank-You Celebration Operator Permit': { acquisition: 'paid', packName: 'Rhodes Island Headhunting Pack' },
  },
  '[Side Story] Path of Life': {
    'Top Operator Transfer Permit - Starter': { acquisition: 'free' },
  },
};

test('every event selector ticket resolves to exact acquisition and packName at build time and runtime finalize', () => {
  const allEventNames = [...new Set([...Object.keys(eventRewards.events), ...announcementEvents])].sort();
  let eventCount = 0;
  let ticketCount = 0;
  let paidCount = 0;
  let freeCount = 0;

  for (const eventName of allEventNames) {
    const entry = eventRewards.events[eventName];
    const announced = announcedEventRewards(eventName, entry?.groups ?? []);
    const ticketEntries = Object.entries(announced.tickets);
    if (!ticketEntries.length) continue;

    eventCount++;
    const extras = eventExtras(announced.groups, () => null);
    const rewardStores = tableRewardStores(announced.groups, () => null);
    const expectedForEvent = EXPECTED_EVENT_TICKETS[eventName];
    assert.ok(expectedForEvent, `Unexpected event with selector tickets: ${eventName}`);
    assert.deepEqual(
      Object.keys(announced.tickets).sort(),
      Object.keys(expectedForEvent).sort(),
      `Ticket keys mismatch on ${eventName}`,
    );

    for (const [ticketName, detail] of ticketEntries) {
      ticketCount++;
      const expected = expectedForEvent[ticketName];
      // A paid ticket only has a resolvable packName when a packs group, news/notice CONTENTS line,
      // or announcement supplement provides its pack (e.g. Lone Trail news/344 may be truncated to a notice).
      const supplementGroups = (eventAnnouncementsData as { events: Record<string, { groups?: typeof announced.groups }> }).events[eventName]?.groups ?? [];
      const hasPackListing = [...announced.groups, ...supplementGroups].some((group) =>
        (group.kind === 'packs' && group.packs?.some((p) => p.contents.some((c) => c.name === ticketName) || p.name === ticketName))
        || ((group.kind === 'news' || group.kind === 'notice')
          && group.lines?.some((line) => /\b(?:contents|includes)\s*[:：]/i.test(line) && line.toLowerCase().includes(ticketName.toLowerCase()))),
      );
      const expectedPackName = expected.acquisition === 'paid' && !hasPackListing ? undefined : expected.packName;
      assert.equal(detail.acquisition, expected.acquisition, `build-time acquisition mismatch for ${eventName} :: ${ticketName}`);
      assert.equal(detail.packName, expectedPackName, `build-time packName mismatch for ${eventName} :: ${ticketName}`);

      // Simulate legacy compiled event page props where acquisition and packName were not yet written.
      const legacyDetail = {
        source: detail.source,
        description: detail.description,
        ...(detail.note ? { note: detail.note } : {}),
        operators: detail.operators,
      };
      const finalized = resolveTicketAcquisitionFromProps(ticketName, legacyDetail, extras, rewardStores);
      assert.ok(finalized, `finalize returned null for ${eventName} :: ${ticketName}`);
      assert.equal(finalized.acquisition, expected.acquisition, `finalize acquisition mismatch for ${eventName} :: ${ticketName}`);
      assert.equal(finalized.packName, expectedPackName, `finalize packName mismatch for ${eventName} :: ${ticketName}`);

      if (expected.acquisition === 'paid') paidCount++;
      else freeCount++;
    }
  }

  assert.equal(eventCount, 15);
  assert.equal(ticketCount, 22);
  assert.equal(paidCount, 18);
  assert.equal(freeCount, 4);
});

test('formatTicketPackName trims whitespace, translates CN pack names, and normalizes all-caps headers', () => {
  assert.equal(formatTicketPackName('调用凭证组合包'), 'Rhodes Island Headhunting Pack');
  assert.equal(formatTicketPackName('中坚调用凭证组合包'), 'Rhodes Island Headhunting Pack - Kernel');
  assert.equal(formatTicketPackName(' FAN APPRECIATION HEADHUNTING PACK'), 'Fan Appreciation Headhunting Pack');
  assert.equal(formatTicketPackName('RHODES ISLAND HEADHUNTING PACK'), 'Rhodes Island Headhunting Pack');
  assert.equal(formatTicketPackName('DOCTOR’S CHOICE PACKAGE'), 'Doctor’s Choice Package');
  assert.equal(formatTicketPackName('Rhodes Island Headhunting Pack - Kernel'), 'Rhodes Island Headhunting Pack - Kernel');
  assert.equal(formatTicketPackName(null), undefined);
});

test('notice-owned paid selector tickets resolve as paid rather than free', () => {
  const announced = announcedEventRewards('Synthetic Notice Event', [
    {
      kind: 'notice',
      title: 'EVENT NOTICE',
      source: 'https://www.arknights.global/news/344',
      items: [],
      lines: ['DETAILS: During the events, the following packs will be available from the Store for a limited time.'],
      tickets: {
        'Top Operator Transfer Permit': {
          source: 'https://www.arknights.global/news/344',
          description: 'Allows you to select a 6-star Operator from a past Headhunting Pool.',
          operators: ['Exusiai'],
        },
      },
    },
  ]);
  assert.equal(announced.tickets['Top Operator Transfer Permit']?.acquisition, 'paid');
});
