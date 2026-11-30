import { dashboardEnv } from '@/lib/dashboard/access';
import type { CommunityEvent } from '@/lib/schedule/eventTypes';
import { mergeOfflineEvents } from './drafts';
import { readPublishedOfflineEvents } from './store';

export async function withPublishedOfflineEvents(catalogue: CommunityEvent[]) {
  const db = dashboardEnv().ARKPEDIA_ACCOUNTS_DB;
  if (!db) return catalogue;
  const published = await readPublishedOfflineEvents(db).catch(() => []);
  return mergeOfflineEvents(catalogue, published);
}
