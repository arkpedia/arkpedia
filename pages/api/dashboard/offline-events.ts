import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { publicPageOrigin, revalidatePublicPath } from '@/lib/dashboard/pageMaintenance';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { offlineEventKey, parseOfflineEvent, parseOfflineEventBatch } from '@/lib/offline-events/drafts';
import {
  decideOfflineEventDraft,
  importOfflineEventDrafts,
  listOfflineEventDrafts,
  readOfflineEventDraft,
  removePublishedOfflineEvent,
  saveOfflineEvent,
} from '@/lib/offline-events/store';
import type { CommunityEvent } from '@/lib/schedule/eventTypes';

export const config = { api: { bodyParser: { sizeLimit: '96kb' } } };

async function hasCatalogueCollision(event: CommunityEvent): Promise<boolean> {
  const page = await readPublishedContentPageProps<{ events: CommunityEvent[] }>('/community');
  const key = offlineEventKey(event);
  return Boolean(page?.events.some(entry => offlineEventKey(entry) === key));
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Offline event storage is unavailable.' });
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;

  try {
    if (req.method === 'GET') return res.json({ entries: await listOfflineEventDrafts(db) });
    const { action, id, revision, content } = req.body ?? {};
    if (action === 'import') {
      let events;
      try { events = parseOfflineEventBatch(content); }
      catch (error) { return res.status(400).json({ error: (error as Error).message }); }
      const page = await readPublishedContentPageProps<{ events: CommunityEvent[] }>('/community');
      const keys = new Set(page?.events.map(offlineEventKey));
      const added = await importOfflineEventDrafts(db, events.filter(event => !keys.has(offlineEventKey(event))), actor);
      return res.json({ entries: await listOfflineEventDrafts(db), added, skipped: events.length - added });
    }
    if ((action !== 'save' && action !== 'update' && action !== 'publish' && action !== 'discard' && action !== 'unpublish') ||
        typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
        !Number.isSafeInteger(revision) || revision < 1) {
      return res.status(400).json({ error: 'Choose a current event entry.' });
    }
    let result;
    if (action === 'save' || action === 'update') {
      let event;
      try { event = parseOfflineEvent(content); }
      catch (error) { return res.status(400).json({ error: (error as Error).message }); }
      if (await hasCatalogueCollision(event)) {
        return res.status(409).json({ error: 'The World catalogue already has an event with this name, country, and start date.' });
      }
      result = await saveOfflineEvent(db, id, revision, event, actor, action === 'update');
    } else if (action === 'unpublish') {
      result = await removePublishedOfflineEvent(db, id, revision);
    } else {
      if (action === 'publish') {
        const draft = await readOfflineEventDraft(db, id);
        if (draft && draft.publishedAt === null && draft.revision === revision && await hasCatalogueCollision(draft.event)) {
          return res.status(409).json({ error: 'The World catalogue already has an event with this name, country, and start date.' });
        }
      }
      result = await decideOfflineEventDraft(db, id, revision, action, actor);
    }
    if (!result) return res.status(409).json({ error: 'The event changed or matches another entry. Refresh and check it again.' });
    const origin = publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL);
    let refreshed = false;
    if ((action === 'publish' || action === 'update' || action === 'unpublish') && origin) {
      try {
        await revalidatePublicPath('/world', origin, req, res.revalidate);
        refreshed = true;
      } catch { /* ISR will refresh the page if immediate regeneration is unavailable. */ }
    }
    return res.json({ entries: await listOfflineEventDrafts(db), refreshed });
  } catch {
    return res.status(503).json({ error: 'Could not confirm the event update. Refresh to check the latest state.' });
  }
}
