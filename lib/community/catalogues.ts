import { readShippedTable } from '@/lib/content/shippedTable';
import type { ServerId } from '@/lib/account-import/records';
import type { RosterMetadata } from '@/lib/operators/rosterSort';
import { mergeTierCatalogue, missingTierCatalogueKeys, type TierCatalogue } from '@/lib/tier-list/catalogue';

export type OwnershipSince = Record<ServerId, number> | null;
type Operators = (Omit<typeof import('@/data/community-operator-catalogue.json')[number], 'roster' | 'noPortrait' | 'branch' | 'ownershipSince'> & { ownershipSince?: OwnershipSince; roster?: RosterMetadata; noPortrait?: boolean; branch?: string })[];
type Stages = typeof import('@/data/community-stage-catalogue.json');
type Poll = typeof import('@/data/community-poll-catalogue.json');
type Account = typeof import('@/data/account-catalogue.json');

// Keep public catalogues in ASSETS, outside the code every cold isolate loads.
// The explicit build constant drops the ordinary JSON imports in Worker builds.
export const communityOperators = async ():Promise<Operators> => process.env.ARKPEDIA_WORKER === '1'
  ? readShippedTable<Operators>('community-operator-catalogue.json')
  : (await import('@/data/community-operator-catalogue.json')).default as Operators;
export const communityStages = async ():Promise<Stages> => process.env.ARKPEDIA_WORKER === '1'
  ? readShippedTable<Stages>('community-stage-catalogue.json')
  : (await import('@/data/community-stage-catalogue.json')).default;
export const communityPoll = async ():Promise<Poll> => process.env.ARKPEDIA_WORKER === '1'
  ? readShippedTable<Poll>('community-poll-catalogue.json')
  : (await import('@/data/community-poll-catalogue.json')).default;
export const accountCatalogue = async ():Promise<Account> => process.env.ARKPEDIA_WORKER === '1'
  ? readShippedTable<Account>('account-catalogue.json')
  : (await import('@/data/account-catalogue.json')).default;
export const tierListCatalogue = async ():Promise<TierCatalogue> => process.env.ARKPEDIA_WORKER === '1'
  ? readShippedTable<TierCatalogue>('tier-list-catalogue.json')
  : (await import('@/data/tier-list-catalogue.json')).default as unknown as TierCatalogue;

/** Server-side fallback for live content releases compiled before newer TierCatalogue categories
 *  existed or held only portraits. Keep each usable live category ahead of its bundled copy. */
export async function completeTierCatalogue(live: TierCatalogue): Promise<TierCatalogue> {
  if (live.operators?.length && !missingTierCatalogueKeys(live).length) return live;
  return mergeTierCatalogue(live, await tierListCatalogue());
}
