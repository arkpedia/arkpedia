import assert from 'node:assert/strict';
import test from 'node:test';
import type { ModeDetails } from '../../lib/events/modeDetails';
import { guideThumbnail, modeGuideTopics } from '../../lib/events/modeGuideTopics';

const panels = ['A', 'B', 'C'].map(title => ({ title, image: title, description: title, width: 10, height: 10 }));
const mode: ModeDetails = {
  title: 'Mode', description: [], unlock: '', rewards: '', cnLaunch: '', source: 'announcement', panels,
  guides: [{ label: 'First', url: 'one', panelCount: 2 }, { label: 'Second', url: 'two', panelCount: 1 }],
};

test('guide topics preserve the reading order and pair each panel with the right source', () => {
  assert.deepEqual(modeGuideTopics(mode), [
    { label: 'First', url: 'one', panels: panels.slice(0, 2) },
    { label: 'Second', url: 'two', panels: panels.slice(2) },
  ]);
});

test('legacy links and inconsistent group sizes fall back to the full gallery', () => {
  assert.deepEqual(modeGuideTopics({ ...mode, guides: undefined }), []);
  assert.deepEqual(modeGuideTopics({ ...mode, panels: [] }), []);
  for (const panelCount of [undefined, 0, -1, 0.5, 1, 3]) {
    const guides = [{ label: 'First', url: 'one', panelCount }, { label: 'Second', url: 'two', panelCount: 1 }];
    assert.deepEqual(modeGuideTopics({ ...mode, guides }), []);
  }
});

test('reviewed mode panels have first-party previews without changing other artwork', () => {
  const base = '/content-art/mode-guides/example';
  assert.equal(guideThumbnail(base + '.jpg'), base + '-thumb.webp');
  assert.equal(guideThumbnail('/content-art/other.jpg'), '/content-art/other.jpg');
});

test('legacy X media originals use the small preview variant', () => {
  const image = 'https://pbs.twimg.com/media/example.jpg';
  assert.equal(guideThumbnail(image + '?name=orig'), image + '?name=small');
  assert.equal(guideThumbnail(image + '?format=jpg&name=orig'), image + '?format=jpg&name=small');
  assert.equal(guideThumbnail('/art.jpg?name=orig'), '/art.jpg?name=orig');
});
