import { readShippedTable } from '@/lib/content/shippedTable';
import type { FreeReward } from './freeRewards';
import type { FirstClear } from './pulls';

/** data/free-rewards.json: the paradox simulations' first clears and the free rewards catalogue. */
export interface FreeRewardCatalogue {
  paradox: FirstClear[];
  rewards: FreeReward[];
  beginnerRewards?: FreeReward[];
}

/**
 * The free rewards catalogue, for page builders and their finalize steps. SERVER ONLY.
 *
 * The Worker's build reads it from its static files (lib/content/shippedTable.ts): compiled in,
 * it was 0.79 MB of handler.mjs on 2026-12-15. Every other build imports it (Node ISR has neither
 * data/ nor the ASSETS binding). The constant is tested here, with the import in the other
 * branch, so webpack leaves the import out of the Worker's build.
 */
export async function readFreeRewardCatalogue(): Promise<FreeRewardCatalogue> {
  return process.env.ARKPEDIA_WORKER === '1'
    ? readShippedTable<FreeRewardCatalogue>('free-rewards.json')
    : (await import('@/data/free-rewards.json')).default as unknown as FreeRewardCatalogue;
}
