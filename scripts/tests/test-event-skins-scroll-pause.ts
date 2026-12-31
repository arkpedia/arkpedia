import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_SECTIONS,
  isScrollInterruptionKey,
  isSectionAfterSkins,
  shouldPauseSkinsLoadOnScroll,
  type EventSectionKey,
} from '../../lib/events/eventSections';

test('sections after skins are exactly music, packs, news, and pvs', () => {
  const after = EVENT_SECTIONS.map((s) => s.key).filter((key) => isSectionAfterSkins(key));
  assert.deepEqual(after, ['music', 'packs', 'news', 'pvs']);

  const beforeOrAt: (EventSectionKey | null)[] = [null, 'overview', 'banner', 'furniture', 'rewards', 'skins'];
  for (const key of beforeOrAt) {
    assert.equal(isSectionAfterSkins(key), false, `${String(key)} should not be after skins`);
  }
});

test('skins LoadOnScroll pauses while jumping to or viewing sections after skins, and resumes in skins', () => {
  assert.equal(shouldPauseSkinsLoadOnScroll('banner', null), false);
  assert.equal(shouldPauseSkinsLoadOnScroll('rewards', null), false);
  assert.equal(shouldPauseSkinsLoadOnScroll('skins', null), false);

  // Clicking Music / Packs / News / PVs from above skins pauses immediately during the smooth scroll.
  assert.equal(shouldPauseSkinsLoadOnScroll('banner', 'music'), true);
  assert.equal(shouldPauseSkinsLoadOnScroll('banner', 'packs'), true);
  assert.equal(shouldPauseSkinsLoadOnScroll('skins', 'news'), true);
  assert.equal(shouldPauseSkinsLoadOnScroll('overview', 'pvs'), true);

  // Staying on Music / Packs / News / PVs after the jump finishes keeps skins paused so the top
  // rootMargin sentinel cannot append batches above Music and push it down.
  assert.equal(shouldPauseSkinsLoadOnScroll('music', null), true);
  assert.equal(shouldPauseSkinsLoadOnScroll('packs', null), true);
  assert.equal(shouldPauseSkinsLoadOnScroll('news', null), true);
  assert.equal(shouldPauseSkinsLoadOnScroll('pvs', null), true);

  // Scrolling back up into Skins resumes lazy loading naturally.
  assert.equal(shouldPauseSkinsLoadOnScroll('skins', null), false);
});

test('scroll interruption keys cancel programmatic section jumps without catching non-scroll keys', () => {
  for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']) {
    assert.equal(isScrollInterruptionKey(key), true, `${key} should interrupt jump`);
  }
  for (const key of ['Tab', 'Escape', 'Enter', 'Shift', 'a']) {
    assert.equal(isScrollInterruptionKey(key), false, `${key} should not interrupt jump`);
  }
});
