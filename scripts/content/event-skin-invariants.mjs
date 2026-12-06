import {
  findSkinReleaseAmbiguities,
  findSkinReleaseHygieneIssues,
  getSkinsForEvent,
  isNonEventReleaseName,
  isNonShopReward,
} from '../../lib/schedule/skinMatchCore.mjs';

const skinKey = skin => `${skin.model} / ${skin.name}`;
const eventIdentity = name => String(name ?? '').replace(/\[[^\]]*\]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const rewardAliasKey = value => String(value ?? '').normalize('NFKC').replace(/[\s/–\-"'“”]+/g, '').toLowerCase();
const list = value => (Array.isArray(value) ? value : []);

/**
 * Resolve a reward store or event-rewards outfit entry back to its `data/skins.json`
 * record by `skinId`, `"Operator / Outfit"`, or plain outfit name.
 */
function buildSkinResolver(skins) {
  const byId = new Map();
  const byAlias = new Map();
  for (const skin of skins) {
    if (skin?.skinId) byId.set(skin.skinId, skin);
    const aliases = [skin?.name, skin?.model && skin?.name ? `${skin.model} / ${skin.name}` : null].filter(Boolean);
    for (const alias of aliases) {
      const key = rewardAliasKey(alias);
      if (key && !byAlias.has(key)) byAlias.set(key, skin);
    }
  }
  return item => {
    if (!item || typeof item !== 'object') return null;
    if (item.id && byId.has(item.id)) return byId.get(item.id);
    const key = rewardAliasKey(item.name);
    return key ? (byAlias.get(key) ?? null) : null;
  };
}

/**
 * Release-time invariants connecting `source/data/skins.json`, event reward stores,
 * compiled `/schedule` (`linkedSkinNames`), and compiled `/events/<slug>` (`skins`):
 *
 *  - Invariant A (Source / release hygiene): no ambiguous exact-match releases, no
 *    shop/sanctuary names in `skin.release` (e.g. "Crystallization Sanctuary",
 *    "Secret Sanctuary", "Outfit Store"), and every Crystallization Sanctuary skin
 *    matches a Contingency Contract event (Secret Sanctuary matches a scheduled event).
 *  - Invariant B (Event reward store ↔ compiled event/schedule parity): every debut
 *    skin reward in an event's reward stores or event-rewards groups appears in both
 *    `/schedule` `linkedSkinNames` and the compiled `/events/<slug>` `skins` (unless
 *    explicitly governed by a `kind: 'reward', inventoryComplete: true` confirmation).
 *    Returning older skins sold in later event stores are left alone.
 *  - Invariant C (Non-shop debut preservation & page/schedule parity): every non-shop
 *    debut skin matched by `getSkinsForEvent` is preserved in both `/schedule`
 *    `linkedSkinNames` and `/events/<slug>` `skins` (unless governed by an exhaustive
 *    reward confirmation), and `/schedule` and `/events/<slug>` agree on skin names.
 */
export function findEventSkinReleaseIssues({
  skins,
  events,
  eventStores = null,
  eventRewards = null,
  confirmedWindows = null,
  scheduleEvents = [],
  eventPages = new Map(),
}) {
  const allEventNames = events.map(event => event.name);
  const issues = [
    ...findSkinReleaseAmbiguities(allEventNames, skins),
    ...findSkinReleaseHygieneIssues(allEventNames, skins),
  ];

  const resolveRewardSkin = buildSkinResolver(skins);
  const completeRewardEvents = new Set(
    list(confirmedWindows?.entries)
      .filter(entry => entry?.inventoryComplete === true && entry?.kind === 'reward')
      .map(entry => eventIdentity(entry.event)),
  );
  const scheduleByName = new Map(
    list(scheduleEvents).map(event => [event.name, new Set(list(event.linkedSkinNames))]),
  );
  const ccEventNames = allEventNames.filter(name => /\bContingency\s+Contract\b/i.test(name));
  const matchesAnyCcEvent = skin => ccEventNames.some(name => getSkinsForEvent(name, [skin], allEventNames).length > 0);

  for (const event of events) {
    const hasCompleteReward = completeRewardEvents.has(eventIdentity(event.name));
    const schedNames = scheduleByName.get(event.name) ?? null;
    const page = eventPages.get(event.name) ?? null;
    const pageSkinKeys = page ? new Set(list(page.skins).map(skinKey)) : null;
    const pageSkinNames = page ? new Set(list(page.skins).map(skin => skin.name)) : null;
    const pageLabel = page?.path ?? `events/${event.name}.json`;

    const debuts = getSkinsForEvent(event.name, skins, allEventNames);
    const debutKeys = new Set(debuts.map(skinKey));

    // Invariant C.1: Non-shop debut preservation across schedule and event page.
    if (!hasCompleteReward) {
      for (const skin of debuts) {
        if (!isNonShopReward(skin)) continue;
        const key = skinKey(skin);
        if (schedNames && !schedNames.has(skin.name)) {
          issues.push(`[${event.name}] non-shop debut skin ${key} is missing from /schedule linkedSkinNames`);
        }
        if (pageSkinKeys && !pageSkinKeys.has(key)) {
          issues.push(`[${event.name}] non-shop debut skin ${key} is missing from compiled event page ${pageLabel}`);
        }
      }
    }

    // Invariant B: Debut skin rewards in event stores / table rewards appear in both
    // /schedule linkedSkinNames and compiled /events/<slug> skins.
    if (!hasCompleteReward) {
      const wikiStores = list(eventStores?.events?.[event.name]?.stores);
      const storeBlocks = wikiStores.length ? wikiStores : [event.rewards ?? []].flat().filter(Boolean);
      const tableGroups = list(eventRewards?.events?.[event.name]?.groups);
      const rewardEntries = [
        ...storeBlocks.flatMap(store => list(store?.items)
          .filter(item => item?.type === 'skin')
          .map(item => ({ source: store?.name || 'reward store', isStore: true, item }))),
        ...tableGroups.flatMap(group => list(group?.items)
          .filter(item => item?.kind === 'outfit')
          .map(item => ({ source: group?.title || group?.kind || 'event rewards', isStore: false, item }))),
      ];
      const checkedRewards = new Set();
      for (const entry of rewardEntries) {
        const skin = resolveRewardSkin(entry.item);
        if (!skin) continue;
        const key = skinKey(skin);
        if (checkedRewards.has(key)) continue;

        const isDebutForEvent = debutKeys.has(key);
        const isUnmatchedCcSanctuaryStoreReward = entry.isStore
          && /\bContingency\s+Contract\b/i.test(event.name)
          && /\bCrystallization\s+Sanctuary\b/i.test(skin.howToObtain ?? '')
          && !matchesAnyCcEvent(skin);
        const isBadReleaseStoreReward = entry.isStore && isNonEventReleaseName(skin.release);
        if (!isDebutForEvent && !isUnmatchedCcSanctuaryStoreReward && !isBadReleaseStoreReward) continue;

        checkedRewards.add(key);
        if (schedNames && !schedNames.has(skin.name)) {
          issues.push(`[${event.name}] debut reward skin ${key} (in "${entry.source}") is missing from /schedule linkedSkinNames`);
        }
        if (pageSkinKeys && !pageSkinKeys.has(key)) {
          issues.push(`[${event.name}] debut reward skin ${key} (in "${entry.source}") is missing from compiled event page ${pageLabel}`);
        }
      }
    }

    // Invariant C.2: Compiled /schedule linkedSkinNames and /events/<slug> skins stay in parity.
    if (schedNames && pageSkinNames) {
      const onlyInPage = [...pageSkinNames].filter(name => !schedNames.has(name));
      const onlyInSched = [...schedNames].filter(name => !pageSkinNames.has(name));
      if (onlyInPage.length || onlyInSched.length) {
        issues.push(
          `[${event.name}] /schedule linkedSkinNames and ${pageLabel} skins diverge`
          + ` (only in event page: [${onlyInPage.join(', ')}]; only in schedule: [${onlyInSched.join(', ')}])`,
        );
      }
    }
  }

  return issues;
}

export function assertEventSkinReleaseInvariants(input) {
  const issues = findEventSkinReleaseIssues(input);
  if (issues.length > 0) {
    throw new Error(`Event/skin release invariant check failed (${issues.length} issue${issues.length === 1 ? '' : 's'}):\n  ${issues.join('\n  ')}`);
  }
}
