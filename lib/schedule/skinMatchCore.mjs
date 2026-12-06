import { isRerun } from '../events/eventName.mjs';

/** Region and format tags a name may carry without changing which event it is:
 *  [CN], (CN), (event), [Side Story], [Rerun] and so on. */
export function normalizeEventName(s) {
  const text = String(s ?? '');
  return (isRerun(text) ? `${text.replace(/\s+rerun\s*$/i, '')} rerun` : text)
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\((?:cn|global|tw|event|jp|kr)\)/g, '')
    .replace(/^(?:cn|global|tw)\s*:/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Whether `short` is a whole-word prefix of `long`. Word-wise, never by
 *  characters: "stronghold protocol" is a character-prefix of "stronghold
 *  protocol alliance" and they are different events. */
function isWordPrefix(short, long) {
  const a = short.split(' ');
  const b = long.split(' ');
  return a.length < b.length && b.slice(0, a.length).every((w, i) => w === a[i]);
}

/** What a skin's release text may add beyond an event's name while still meaning
 *  that event: a part or session marker and nothing else. */
const PART_MARKER = /^(?:part|pt|chapter|day|week|phase)?\s*\d*(?:st|nd|rd|th)?\s*(?:half|part|rerun|event|mission|special)?\s*$/;

/** Shop, store, or sanctuary venue names that describe where an outfit is redeemed
 *  rather than which event debuted it. Using one as `skin.release` breaks every
 *  event-to-outfit link (for example, Scene / Unseen Terrain scraped as
 *  `release: "Crystallization Sanctuary"` instead of its CCB event). */
const NON_EVENT_RELEASE = /^(?:(?:crystallization|secret)\s+sanctuary|(?:outfit|certificate|packs?|purchase\s+certificate|fashion\s+review)\s+store|fashion\s+review|record\s+restoration)\b/i;

/**
 * How well an event name and a skin's release text correspond. Lower is a better
 * match, and `null` is no match at all.
 */
export function matchRank(eventName, release) {
  if (eventName === release) return 0;
  // An original release cannot establish a rerun's inventory (or the reverse).
  if (/\brerun$/.test(eventName) !== /\brerun$/.test(release)) return null;
  // The skin names a part of the event: "Heart of Surging Flame Part 2" -> the event.
  if (isWordPrefix(eventName, release)
      && PART_MARKER.test(release.split(' ').slice(eventName.split(' ').length).join(' '))) {
    return 1;
  }
  // The event carries a longer title for the same thing: "Ideal City" -> "Ideal
  // City: Endless Carnival". Weakest, because it is the direction that used to
  // let a later, longer-named event swallow an earlier skin.
  if (isWordPrefix(release, eventName)) return 2;
  return null;
}

/** Whether a skin's `howToObtain` describes a non-shop event reward rather than an
 *  Outfit Store purchase (shared by eventSkins and the event page's Skins heading). */
export function isNonShopReward(skin) {
  return Boolean(skin?.howToObtain?.trim()) && !/Outfit Store/i.test(skin.howToObtain ?? '');
}

/** Whether `release` names a permanent shop or sanctuary instead of a debut event. */
export function isNonEventReleaseName(release) {
  const normalized = normalizeEventName(release);
  return Boolean(normalized) && NON_EVENT_RELEASE.test(normalized);
}

/** The events in `eventNames` that match `skin.release` at its best rank. */
function matchingEventsForSkin(skin, normalizedEvents) {
  if (!skin?.release) return [];
  const normRelease = normalizeEventName(skin.release);
  if (!normRelease) return [];
  let best = null;
  const ranked = [];
  for (const entry of normalizedEvents) {
    const rank = matchRank(entry.norm, normRelease);
    if (rank === null) continue;
    ranked.push({ name: entry.name, rank });
    if (best === null || rank < best) best = rank;
  }
  if (best === null) return [];
  return ranked.filter(entry => entry.rank === best).map(entry => entry.name);
}

/** The skins an event debuts (by `skin.release`), requiring `allEventNames` so a
 *  weaker prefix match never steals a skin that matches another event better. */
export function getSkinsForEvent(eventName, skins, allEventNames) {
  const normEvent = normalizeEventName(eventName);
  if (!normEvent) return [];
  const others = allEventNames.map(normalizeEventName).filter(Boolean);

  return skins.filter((skin) => {
    if (!skin?.release) return false;
    const normRelease = normalizeEventName(skin.release);
    if (!normRelease) return false;
    const rank = matchRank(normEvent, normRelease);
    if (rank === null) return false;
    if (rank === 0) return true;
    let best = null;
    for (const name of others) {
      const r = matchRank(name, normRelease);
      if (r !== null && (best === null || r < best)) best = r;
    }
    return rank === best;
  });
}

/** Releases that match more than one distinct event exactly (matchRank === 0). */
export function findSkinReleaseAmbiguities(eventNames, skins) {
  const names = eventNames.map(normalizeEventName).filter(Boolean);
  const ambiguous = [];
  for (const skin of skins) {
    if (!skin?.release) continue;
    const normRelease = normalizeEventName(skin.release);
    if (!normRelease) continue;
    const exact = names.filter((n) => matchRank(n, normRelease) === 0);
    /* Release identities include the rerun marker; two different runs cannot claim one debut. */
    const distinct = new Set(exact);
    if (distinct.size > 1) {
      ambiguous.push(`${skin.name}: release "${skin.release}" matches ${distinct.size} different events exactly (${[...distinct].join('; ')})`);
    }
  }
  return ambiguous;
}

/**
 * Source/release hygiene issues that silently detach outfits from their debut events:
 *  - `release` set to a shop or sanctuary venue name (e.g. "Crystallization Sanctuary",
 *    "Secret Sanctuary", "Outfit Store") instead of the event name;
 *  - a Crystallization Sanctuary reward outfit failing to match any Contingency Contract
 *    event (or a Secret Sanctuary outfit failing to match any scheduled event).
 */
export function findSkinReleaseHygieneIssues(eventNames, skins) {
  const normalizedEvents = eventNames
    .map(name => ({ name, norm: normalizeEventName(name) }))
    .filter(entry => Boolean(entry.norm));
  const issues = [];
  for (const skin of skins) {
    const label = skin?.model ? `${skin.model} / ${skin.name}` : String(skin?.name ?? '<unknown>');
    if (skin?.release && isNonEventReleaseName(skin.release)) {
      issues.push(`${label}: release "${skin.release}" names a store or sanctuary instead of the debut event`);
    }
    const how = String(skin?.howToObtain ?? '');
    if (/\bCrystallization\s+Sanctuary\b/i.test(how)) {
      const matched = matchingEventsForSkin(skin, normalizedEvents);
      if (!matched.some(name => /\bContingency\s+Contract\b/i.test(name))) {
        issues.push(`${label}: howToObtain references Crystallization Sanctuary (${JSON.stringify(how)}), but release ${JSON.stringify(skin?.release ?? null)} does not match any Contingency Contract event`);
      }
    } else if (/\bSecret\s+Sanctuary\b/i.test(how)) {
      const matched = matchingEventsForSkin(skin, normalizedEvents);
      if (matched.length === 0) {
        issues.push(`${label}: howToObtain references Secret Sanctuary (${JSON.stringify(how)}), but release ${JSON.stringify(skin?.release ?? null)} does not match any scheduled event`);
      }
    }
  }
  return issues;
}
