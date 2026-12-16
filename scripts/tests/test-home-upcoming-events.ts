import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getUpcomingEvents, type GameEvent } from '../../lib/home/frontPageContent';

const event = (name: string, start: string): GameEvent => ({
  name, poster: null, year: 2026, dateRange: '', start: new Date(start), end: new Date(Date.parse(start) + 14 * 86_400_000),
});
const names = (now: string, events: GameEvent[]) => getUpcomingEvents(new Date(now), events).map(({ name }) => name);

// The home page kept only the soonest event, so of two opening at the same minute the second
// never showed (Bolívar Diagnosed beside Magic and Friendship, 2026-12-17).
test('events opening together are all upcoming', () => {
  const events = [event('Crossover', '2026-12-17T15:00:00Z'), event('Story', '2026-12-17T15:00:00Z')];
  assert.deepEqual(names('2026-12-16T12:00:00Z', events), ['Crossover', 'Story']);
  assert.deepEqual(names('2026-11-01T12:00:00Z', events), ['Crossover', 'Story'], 'the next opening shows however far off it is');
  assert.deepEqual(names('2026-12-17T15:00:00Z', events), [], 'an open event is ongoing, not upcoming');
});

test('a later event joins once it opens within a week, soonest first', () => {
  const events = [event('Later', '2026-12-28T15:00:00Z'), event('In a week', '2026-12-23T12:00:00Z'), event('Next', '2026-12-17T15:00:00Z')];
  assert.deepEqual(names('2026-12-16T12:00:00Z', events), ['Next', 'In a week']);
  assert.deepEqual(names('2026-12-16T11:59:59Z', events), ['Next']);
  assert.deepEqual(names('2026-12-29T00:00:00Z', events), []);
});
