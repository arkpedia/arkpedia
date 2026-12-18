import { dashboardEnv } from '@/lib/dashboard/access';
import { readPageVisibility } from './store';
import { pageIsListed, type PageVisibilitySetting } from './settings';

type Planner = 'is' | 'endfield-operator-build';
type Access = 'public' | 'review' | 'closed';

// A listing is also a server-side gate for the two new planners. Check before
// building props so neither HTML nor Next data requests can expose a hidden tool.
export async function plannerAccess(id: Planner, env = dashboardEnv()): Promise<Access> {
  if (env.ARKPEDIA_DEPLOYMENT_ROLE === 'staging' && env.ARKPEDIA_APP_REVIEW_KEY) return 'review';
  if (!env.ARKPEDIA_DEPLOYMENT_ROLE && process.env.ARKPEDIA_WORKER !== '1' &&
      (process.env.NODE_ENV === 'development' || process.env.ARKPEDIA_PLANNER_REVIEW === '1')) return 'review';
  if (!env.ARKPEDIA_ACCOUNTS_DB) return 'closed';
  const settings = await readPageVisibility(env.ARKPEDIA_ACCOUNTS_DB).catch((): PageVisibilitySetting[] => []);
  return settings.some(row => row.id === id && pageIsListed(row, Date.now())) ? 'public' : 'closed';
}
