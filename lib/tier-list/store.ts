import type { Edition } from '@/lib/edition/editions';
import { defaultKindsForGame, endfieldBoard, ENDFIELD_RARITIES } from './catalogue';
import { createLocalStore, seedFrom, type LocalStore } from './localStore';
import { defaultTierList, parseTierList, type TierListState } from './state';

import { TIER_LIST_KEY, TIER_LIST_EVENT, ENDFIELD_TIER_KEY, ENDFIELD_TIER_EVENT } from './boardKeys';

/** A new list in an edition's maker. */
export const newTierList = (edition: Edition): TierListState => edition === 'endfield'
  ? { ...defaultTierList(), kinds: defaultKindsForGame('endfield'), rarities: [...ENDFIELD_RARITIES] } : defaultTierList();

/**
 * Each edition's saved list. Arkpedia's maker ranks either game, as it did when it was the only
 * one, so a reader can already have an Endfield list there: the Endfield maker opens with that one
 * until it has its own, and never writes over it.
 */
export const tierListStores: Record<Edition, LocalStore<TierListState>> = {
  arknights: createLocalStore(TIER_LIST_KEY, TIER_LIST_EVENT, parseTierList, newTierList('arknights')),
  endfield: createLocalStore(ENDFIELD_TIER_KEY, ENDFIELD_TIER_EVENT, parseTierList, newTierList('endfield'),
    seedFrom(TIER_LIST_KEY, parseTierList, list => endfieldBoard(list, list.rows.flatMap(row => row.items)))),
};
