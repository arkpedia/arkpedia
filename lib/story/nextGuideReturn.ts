import type { Guide } from './storyNext';
import { currentVisit } from './storyTrail';

// Only the originating Stories history entry can reopen a guide. Never
// write its skip list, choices or reading positions into the address.
let saved: { visit: object; guide: Guide; dense: boolean; visible: number; scroll: number } | undefined;

export function rememberNextGuide(guide: Guide) {
  const visit = currentVisit();
  if (!visit) return;
  saved = {
    visit, guide, dense: document.querySelector('.story-library')?.getAttribute('data-dense') === 'true',
    visible: document.querySelectorAll('#story-library-results .story-list-card').length, scroll: window.scrollY,
  };
}

export function returningGuide() {
  return saved && saved.visit === currentVisit() ? saved : undefined;
}

export function takeNextGuide() {
  const result = returningGuide();
  if (result) saved = undefined;
  return result;
}
