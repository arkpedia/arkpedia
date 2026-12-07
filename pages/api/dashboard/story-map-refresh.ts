import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardRequest } from '@/lib/dashboard/access';
import { publicPageOrigin } from '@/lib/dashboard/pageMaintenance';
import {
  siteFacts, startStoryMapCompile, startStoryMapRefresh, storyMapGitHub, storyMapRefreshStatus, StoryMapRefreshError,
} from '@/lib/dashboard/storyMapRefreshServer';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

/* The Maintenance tab's story map refresh (components/dashboard/StoryMapRefresh.tsx). GET: where
   the latest refresh stands, from the import run through prepare-content.yml to /story serving
   the new release. POST {action: 'start'}: start arkpedia-data's import with only the story-map
   stage. POST {action: 'compile'}: start arkpedia/arkpedia's prepare-content.yml on main from
   imports. Without the GitHub token the tab shows the button as not set up and GitHub is never
   asked. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  const { env } = session;
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;
  const token = env.ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN;
  const github = token ? storyMapGitHub(token) : null;
  const site = siteFacts(publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL));
  try {
    if (req.method === 'GET') return res.json(await storyMapRefreshStatus(github, site));
    const action = req.body?.action;
    if (action !== 'start' && action !== 'compile') return res.status(400).json({ error: 'Unknown action.' });
    if (!github) return res.status(503).json({ error: 'The story map refresh is not set up on this site.' });
    if (action === 'compile') await startStoryMapCompile(github);
    else await startStoryMapRefresh(github);
    return res.status(202).json({ started: true });
  } catch (error) {
    if (error instanceof StoryMapRefreshError && error.status === 409) return res.status(409).json({ error: error.message });
    // 401/403/404 from GitHub: the token is missing a permission or the repository.
    if (error instanceof StoryMapRefreshError && [401, 403, 404].includes(error.status)) {
      const target = req.body?.action === 'compile'
        ? 'arkpedia/arkpedia\'s Actions (Read and write)'
        : 'arkpedia-data\'s Actions';
      return res.status(503).json({ error: `GitHub refused the story map refresh token. Check its access to ${target}.` });
    }
    return res.status(503).json({ error: 'GitHub could not be reached. Check again in a minute.' });
  }
}
