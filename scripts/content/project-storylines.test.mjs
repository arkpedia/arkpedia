import assert from 'node:assert/strict';
import test from 'node:test';
import { projectStorylines } from './project-storylines.mjs';

test('storylines retain source order, matching distinct stage owners instead of guessing rerun numbers', () => {
  const line = { id: 'ssLine_1', label: 'Line A', mainline: false, contentIds: ['act10sre', 'act4d0'] };
  const contents = { act10sre: { id: 'act10sre', kind: 'event', name: 'An Event - Retrospection' },
    act4d0: { id: 'act4d0', kind: 'event', name: 'An Introduction' } };
  const library = [{ id: 'act4d0', category: 'mini', title: 'An Introduction' },
    { id: 'act18d0', category: 'side', title: 'An Event' }];
  const index = [{ slug: 'a', contentId: 'act10sre' }, { slug: 'b', contentId: 'act10sre' }];
  const links = { act18d0: [['A-1', 'a']] };
  const resolve = (owners, rows = library, group = line) => projectStorylines([group], rows, contents, index, owners);
  assert.deepEqual(resolve(links), [{ id: 'ssLine_1', label: 'Line A', chapters: ['act18d0', 'act4d0'] }]);
  assert.deepEqual(resolve({}), []);
  assert.deepEqual(resolve({ ...links, act10side: [['A-2', 'b']] }), []);
  assert.deepEqual(resolve({ ...links, act10side: [['A-1', 'a']] }), []);
  assert.deepEqual(resolve(links, [{ ...library[0], title: 'Different' }, library[1]]), []);
  assert.deepEqual(resolve(links, library, { ...line, mainline: true }), []);
  assert.deepEqual(resolve(links, library, { ...line, contentIds: ['act4d0', 'act4d0'] }), []);
  assert.deepEqual(projectStorylines([], [], {}, [], {}), []);
});
