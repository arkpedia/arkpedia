import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextRouter } from 'next/router';
import { applyPendingWrites, createQueryWriter, createQueryWrites, hydratedValue, landedValue, leavesPage, pathOf } from '../../lib/hooks/useQueryState';

function queryRouter(pathname: string) {
  const changes: unknown[] = [];
  const replace: NextRouter['replace'] = async (href, as, options) => {
    assert.equal(as, undefined);
    assert.deepEqual(options, { shallow: true, scroll: false });
    assert.ok(typeof href === 'object');
    assert.equal(href.pathname, pathname);
    assert.equal(href.hash, undefined);
    changes.push(href.query);
    return false; // A superseded replace may resolve false despite the next route rendering.
  };
  const at = (query: Record<string, string>) => ({
    asPath: pathname + '?' + new URLSearchParams(query), pathname, query, replace,
  });
  return { at, changes };
}

test('without a live browser fragment a stale router address cannot restore a handover', () => {
  const writes = createQueryWrites();
  const { at, changes } = queryRouter('/music');
  const library = at({ view: 'library' });
  writes.submit({ ...library, asPath: library.asPath + '#music-handover=consumed' }, new Map([['q', 'song']]));
  assert.deepEqual(changes, [{ view: 'library', q: 'song' }]);
});

test('a link with a stale query keeps unacknowledged changes once, including a reset', () => {
  for (const [before, after] of [['', 'probe'], ['before', '']]) {
    const writes = createQueryWrites();
    const { at, changes } = queryRouter('/music');
    const library: Record<string, string> = { view: 'library' };
    if (before) library.q = before;
    writes.submit(at(library), new Map([['q', after]]));
    const queue = at({ ...library, panel: 'queue' });
    writes.settle(queue);
    writes.settle(queue);
    writes.settle(at(library));
    const expected: Record<string, string> = { view: 'library' };
    if (after) expected.q = after;
    assert.deepEqual(changes, [expected, { ...expected, panel: 'queue' }]);
  }
});

test('a committed query retires concurrent edits before a later same-page link', () => {
  const writes = createQueryWrites();
  const { at, changes } = queryRouter('/operators');
  const original = at({ rarity: '1', faction: 'Kjerag' });
  writes.submit(original, new Map([['class', 'Medic']]));
  writes.submit(original, new Map([['rarity', ''], ['faction', '']]));
  writes.settle(at({ class: 'Medic' }));
  writes.settle(at({ q: 'amiya' }));
  assert.deepEqual(changes, [{ rarity: '1', faction: 'Kjerag', class: 'Medic' }, { class: 'Medic' }]);
});

test('another edit due while a stale link is settling carries the still-unrendered keys', async () => {
  const writes = createQueryWrites();
  const { at, changes } = queryRouter('/operators');
  writes.submit(at({}), new Map([['rarity', '1']]));
  const panel = at({ musicQueue: '1' });
  writes.settle(panel);
  writes.submit(panel, new Map([['class', 'Medic']]));
  await Promise.resolve();
  writes.settle(at({ musicQueue: '1', rarity: '1' }));
  writes.settle(at({ musicQueue: '1', rarity: '1', class: 'Medic' }));
  assert.deepEqual(changes, [
    { rarity: '1' },
    { musicQueue: '1', rarity: '1' },
    { musicQueue: '1', rarity: '1', class: 'Medic' },
    { musicQueue: '1', rarity: '1', class: 'Medic' },
  ]);
});

test('edits discarded on navigation, error or unmount never reappear in a later query', () => {
  const writes = createQueryWrites();
  const { at, changes } = queryRouter('/operators');
  writes.submit(at({}), new Map([['q', 'before'], ['sort', 'level'], ['rarity', '3']]));
  writes.forget('/operators', 'q');
  writes.forget('/operators', { sort: '', rarity: '' });
  writes.settle(at({ view: 'other' }));
  writes.submit(at({}), new Map([['q', 'fresh']]));
  assert.deepEqual(changes, [{ q: 'before', sort: 'level', rarity: '3' }, { q: 'fresh' }]);
});

test('an immediate filter replaces pending typing and still respects navigation cancellation', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writer = createQueryWriter();
  const writes: string[] = [];
  writer.schedule(() => writes.push('stale search'));
  writer.schedule(() => writes.push('search and module'), 'immediate');
  assert.deepEqual(writes, ['search and module']);
  writer.start('/operators?musicQueue=1');
  writer.schedule(() => writes.push('cancelled filter'), 'immediate');
  writer.cancel();
  writer.complete('/operators?musicQueue=1');
  t.mock.timers.tick(250);
  assert.deepEqual(writes, ['search and module']);
});

test('a search due during a shallow transition merges into the committed query exactly once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writer = createQueryWriter();
  for (const path of ['/music', '/endfield/music']) {
    const library = path + '?view=library';
    const queue = library + '&panel=queue';
    for (const [from, to] of [[library, queue], [queue, library]]) {
      let query = new URLSearchParams(from.split('?')[1]);
      const writes: string[] = [];
      writer.schedule(() => {
        query.set('q', 'library-search');
        writes.push(query.toString());
      });
      writer.start(to);
      t.mock.timers.tick(250);
      writer.complete(from);
      writer.cancel(from);
      assert.deepEqual(writes, []);
      query = new URLSearchParams(to.split('?')[1]);
      writer.complete(to);
      writer.complete(to);
      assert.deepEqual(writes, [to.split('?')[1] + '&q=library-search']);
    }
  }
});

test('new input supersedes a deferred edit and a matching route error drops it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writer = createQueryWriter();
  const writes: string[] = [];
  const edit = (value: string) => writer.schedule(() => { writes.push(value); });
  const target = '/operators?musicQueue=1';
  edit('old');
  writer.start(target);
  t.mock.timers.tick(250);
  edit('new');
  writer.complete(target);
  assert.deepEqual(writes, []);
  t.mock.timers.tick(250);
  assert.deepEqual(writes, ['new']);

  writer.start(target);
  edit('cancelled');
  t.mock.timers.tick(250);
  writer.cancel(target);
  writer.complete(target);
  edit('fresh');
  t.mock.timers.tick(250);
  assert.deepEqual(writes, ['new', 'fresh']);
});

test('only the latest shallow destination releases a write, even if the previous route fails late', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writer = createQueryWriter();
  const writes: string[] = [];
  const opened = '/music?view=library&panel=queue';
  const closed = '/music?view=library';
  writer.schedule(() => { writes.push('search'); });
  writer.start(opened);
  t.mock.timers.tick(250);
  writer.start(closed);
  writer.cancel(opened);
  writer.complete(opened);
  assert.deepEqual(writes, []);
  writer.complete(closed);
  assert.deepEqual(writes, ['search']);
});

test('unmount or a different page clears both the debounce and edits already waiting for navigation', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const elapsed of [0, 250]) {
    const writer = createQueryWriter();
    const target = '/music/discover?panel=queue';
    writer.start(target);
    writer.schedule(() => assert.fail('previous page wrote to the new address'));
    t.mock.timers.tick(elapsed);
    writer.cancel();
    writer.complete(target);
    t.mock.timers.tick(250);
  }
});

test('page changes are distinct from query and hash changes', () => {
  // Discover's search, then the nav's Library link: the write must not send the reader back.
  assert.equal(leavesPage('/music/discover?q=a', '/music?view=library'), true);
  assert.equal(leavesPage('/operators?q=amiy', '/operators/Amiya'), true);
  // Another key's shallow write, or a link to the same page with another query, keeps it.
  assert.equal(leavesPage('/music/discover?q=a', '/music/discover?q=a&facet=artist%3AX'), false);
  assert.equal(leavesPage('/story?chapter=main_0', '/story?chapter=main_1'), false);
  assert.equal(leavesPage('/operators', '/operators#top'), false);
  assert.equal(pathOf('/music?view=player#x'), '/music');
  assert.equal(pathOf('?q=1'), '/');
});

test('each URL write carries the keys other hooks on the page still asked for', () => {
  // 1★ then Medic in the roster's Filters sheet: the class write fired before the router's
  // query showed the rarity one, and put the address back to no rarity.
  const pending = new Map([['rarity', '1'], ['class', 'Medic']]);
  assert.deepEqual(applyPendingWrites({ q: 'a' }, pending), { q: 'a', rarity: '1', class: 'Medic' });
  assert.deepEqual([...pending.keys()], ['rarity', 'class']);
  // Once the router shows a write, it is no longer carried; a removal is shown by absence.
  pending.set('faction', '');
  assert.deepEqual(applyPendingWrites({ rarity: '1', faction: 'Kjerag' }, pending), { rarity: '1', class: 'Medic' });
  assert.deepEqual([...pending.keys()], ['class', 'faction']);
  assert.deepEqual(applyPendingWrites({ rarity: '1', class: 'Medic' }, pending), { rarity: '1', class: 'Medic' });
  assert.equal(pending.size, 0);
});

test('a full navigation to the same page sets the key from its address; a shallow write or another page does not', () => {
  // The site search's "Endfield music" row, opened on Discover: the page keeps its state, and
  // read once at hydration, its search stayed what it was under the new address.
  assert.equal(landedValue('/music/discover', '/music/discover?q=endfield', false, 'q', ''), 'endfield');
  // A key the address lacks is its default: the link means "no search".
  assert.equal(landedValue('/music/discover', '/music/discover?facet=album%3A4527', false, 'q', ''), '');
  assert.equal(landedValue('/music/discover', '/music/discover?facet=album%3A4527', false, 'facet', ''), 'album:4527');
  // Each hook's own write is shallow: never read back (it would undo what was typed since).
  assert.equal(landedValue('/music/discover', '/music/discover?q=endf', true, 'q', ''), null);
  // Another page: this one is leaving.
  assert.equal(landedValue('/music/discover', '/music?view=library', false, 'q', ''), null);
});

test('once the router is ready, the address fills a field the reader has not typed in, and never one they have', () => {
  assert.equal(hydratedValue('amiya', false), 'amiya');
  // Typed before the router was ready (a slow load after a reload): the typing stays.
  assert.equal(hydratedValue('Yanking(Instrumental)', true), null);
  assert.equal(hydratedValue('', false), null);
  assert.equal(hydratedValue(undefined, false), null);
  assert.equal(hydratedValue(['a', 'b'], false), null);
});
