export type EventSectionKey = 'overview' | 'banner' | 'furniture' | 'stages' | 'rewards' | 'medals' | 'skins' | 'music' | 'packs' | 'news' | 'pvs';

// Events only expose sections with content. Furniture sits directly after Operators. Each is
// named in the reader's language by components/events/strings.ts `section.<key>`.
export const EVENT_SECTIONS: readonly { key: EventSectionKey }[] = [
  { key: 'overview' },
  { key: 'banner' },
  { key: 'furniture' },
  { key: 'stages' },
  { key: 'rewards' },
  { key: 'medals' },
  { key: 'skins' },
  { key: 'music' },
  { key: 'packs' },
  /* The rest of the event's official announcement: a Sanity limit raised, a recruitment pool, a
     store's redeemables, a Kernel Locating banner (build-event-rewards.mjs `news`). */
  { key: 'news' },
  /* The event's PVs and the official videos made for it, from official channels
     (YouTube for Global, Bilibili for CN-only events): a thumbnail each until the reader presses play. */
  { key: 'pvs' },
];

const SKINS_SECTION_INDEX = EVENT_SECTIONS.findIndex(({ key }) => key === 'skins');

/** True for sections rendered below `skins` (`music`, `packs`, `news`, `pvs`). */
export function isSectionAfterSkins(section: EventSectionKey | null): boolean {
  if (!section) return false;
  return EVENT_SECTIONS.findIndex(({ key }) => key === section) > SKINS_SECTION_INDEX;
}

/**
 * Pause the Skins section's `<LoadOnScroll>` whenever the reader is jumping to or viewing a
 * section below `skins` so its top `rootMargin` sentinel cannot keep appending skin batches
 * above Music/Packs/News/PVs and pushing them further down the page.
 */
export function shouldPauseSkinsLoadOnScroll(
  activeSection: EventSectionKey | null,
  jumpTarget: EventSectionKey | null,
): boolean {
  return isSectionAfterSkins(activeSection) || isSectionAfterSkins(jumpTarget);
}

const SCROLL_INTERRUPTION_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/** Keys that indicate the reader is manually scrolling and should cancel an in-flight jump lock. */
export function isScrollInterruptionKey(key: string): boolean {
  return SCROLL_INTERRUPTION_KEYS.has(key);
}
