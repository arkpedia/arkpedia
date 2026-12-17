/**
 * Where the reader's tier list is kept: one localStorage key for each edition's maker, read and
 * written only here, so a later account upload has one source (CLAUDE.md, "Arkpedia accounts").
 *
 * Not yet in the backup or cloud-save lists (lib/account/backup.ts BACKUP_STORES): joining
 * them is a change to what the account uploads, to be made with the account work.
 */
import type { Edition } from '@/lib/edition/editions';
import { defaultKindsForGame, endfieldBoard, ENDFIELD_RARITIES } from './catalogue';
import { createLocalStore, seedFrom, type LocalStore } from './localStore';
import { defaultTierList, parseTierList, type TierListState } from './state';

export const TIER_LIST_KEY = 'arkpedia:tier-list:v1';
export const TIER_LIST_EVENT = 'arkpediaTierListChanged';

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
  endfield: createLocalStore(`${TIER_LIST_KEY}:endfield`, `${TIER_LIST_EVENT}:endfield`, parseTierList, newTierList('endfield'),
    seedFrom(TIER_LIST_KEY, parseTierList, list => endfieldBoard(list, list.rows.flatMap(row => row.items)))),
};
