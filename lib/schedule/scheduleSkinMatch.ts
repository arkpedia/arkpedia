import { Skin } from '../skins/skinTypes';
import {
  findSkinReleaseAmbiguities,
  findSkinReleaseHygieneIssues,
  getSkinsForEvent as getSkinsForEventCore,
} from './skinMatchCore.mjs';

/**
 * The skins an event debuts.
 *
 * `allEventNames` is every event name in the schedule, and it is required. A weaker
 * match is only accepted when no other event matches that release better, so a skin
 * that names its own event exactly is never also handed to an event that merely
 * starts with the same words. Judging an event alone cannot see that, and gets
 * Stronghold Protocol's skins onto Stronghold Protocol Alliance 2nd Half.
 *
 * It was optional at first and that was a mistake worth naming: it made the buggy
 * answer the default, so the callers that forgot it kept the bug while looking
 * correct at the call site. Five of seven forgot it.
 */
export function getSkinsForEvent(eventName: string, skins: Skin[], allEventNames: string[]): Skin[] {
  return getSkinsForEventCore(eventName, skins, allEventNames);
}

/**
 * Fails the build when the data drifts into a shape availability cannot answer.
 *
 * Two events matching one release exactly means two windows claim the same skin and
 * nothing here can tell them apart. A shop/sanctuary name in `release` (or a
 * Crystallization Sanctuary outfit that matches no Contingency Contract event)
 * silently drops the skin from its event page and schedule. The check is here rather
 * than only in a test because this data is hand-maintained and imported daily, and a
 * build that throws is the only kind of notice that cannot be missed.
 */
export function assertSkinMatching(
  eventNames: string[],
  skins: Skin[],
  options?: { checkReleaseHygiene?: boolean },
): void {
  const ambiguous = findSkinReleaseAmbiguities(eventNames, skins);
  if (ambiguous.length > 0) {
    throw new Error(
      'Skin release text matches more than one event exactly, so availability cannot be decided:\n  '
      + ambiguous.join('\n  '),
    );
  }
  if (options?.checkReleaseHygiene !== false) {
    const hygiene = findSkinReleaseHygieneIssues(eventNames, skins);
    if (hygiene.length > 0) {
      throw new Error(
        'Skin release metadata failed hygiene checks (fix data/skins.json in arkpedia-data):\n  '
        + hygiene.join('\n  '),
      );
    }
  }
}
