import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import maintenance from './maintenance';
import { isLootBar, lootBarPool } from '@/lib/sponsors/lootBar';
import { samePlacements } from '@/lib/sponsors/campaignSchedule';
import { editorCatalog, expireReaderCampaigns, rotationCatalog } from '@/lib/dashboard/campaignCatalog';
import { campaignHistory, EditConflict, InvalidEdit, invalidateCampaignEdits, recentCampaignChanges, saveCampaign, saveRotation } from '@/lib/dashboard/campaignStore';

export const config = { api: { bodyParser: { sizeLimit: '3mb' } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'POST' && req.body?.action === 'refresh') return maintenance(req, res);
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  const db = dashboardDatabase(env);
  if (!db) return void res.status(503).json({ error: 'Campaign storage is unavailable.' });
  try {
    if (req.method === 'GET' && req.query.view === 'rotation') return void res.json(await rotationCatalog());
    if (req.method === 'GET' && req.query.view === 'recent') return void res.json(await recentCampaignChanges(db));
    if (req.method === 'GET' && req.query.history !== undefined) {
      const { history, before } = req.query;
      if (typeof history !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(history) ||
          (before !== undefined && (typeof before !== 'string' || !/^[1-9][0-9]*$/.test(before) || !Number.isSafeInteger(Number(before))))) {
        throw new InvalidEdit('Invalid campaign history request.');
      }
      return void res.json(await campaignHistory(db, history, before === undefined ? undefined : Number(before)));
    }
    if (req.method === 'POST') {
      if (!acceptDashboardWrite(env, req, res)) return;
      if (req.body?.action === 'rotation') {
        const saved = await saveRotation(db, actor, req.body.slot, req.body.revision, req.body.turns);
        invalidateCampaignEdits();
        expireReaderCampaigns();
        return void res.json(saved);
      }
      if (['lootbar-violet-orchid-main', 'lootbar-top-up'].includes(req.body?.id)) {
        throw new InvalidEdit('These banners now belong to Violet Orchid. Reload the campaign editor.');
      }
      const incoming = req.body?.campaign;
      if (req.body?.creating || incoming?.eventActivityId || (incoming && isLootBar(incoming))) {
        const { base, edits, events, banners } = await editorCatalog();
        const id = req.body.id;
        if (req.body.creating && (base.some(c => c.id === id) || edits.some(edit => edit.id === id))) {
          throw new InvalidEdit('This campaign ID is already in use. Choose a new ID.');
        }
        if (incoming && isLootBar(incoming)) {
          const prior = edits.find(e => e.id === id)?.campaign ?? base.find(c => c.id === id);
          if (!incoming.bannerPoolId || (!banners.some(b => b.id === incoming.bannerPoolId) && (!prior || lootBarPool(prior) !== incoming.bannerPoolId))) {
            throw new InvalidEdit('Choose a banner from the Global headhunting schedule.');
          }
        }
        if (incoming?.eventActivityId) {
          const prior = edits.find(e => e.id === id)?.campaign;
          if (!events.some(e => e.id === incoming.eventActivityId) && prior?.eventActivityId !== incoming.eventActivityId) {
            throw new InvalidEdit('Choose an event from the published Global schedule.');
          }
          if (incoming.replacesCampaignId) {
            const outgoing = edits.find(e => e.id === incoming.replacesCampaignId)?.campaign ?? base.find(c => c.id === incoming.replacesCampaignId);
            if (!outgoing || isLootBar(outgoing) || !Array.isArray(incoming.placements) || !samePlacements(outgoing, incoming)) {
              throw new InvalidEdit('Choose a campaign with the same placements to replace.');
            }
          }
        }
      }
      await saveCampaign(db, actor, req.body);
      invalidateCampaignEdits();
      expireReaderCampaigns();
    } else if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET, POST');
      return void res.status(405).end();
    }
    res.json(await editorCatalog());
  } catch (error) {
    if (error instanceof InvalidEdit) return void res.status(400).json({ error: error.message });
    if (error instanceof EditConflict) return void res.status(409).json({ error: req.body?.action === 'rotation' ? 'This rotation changed. Reload it before saving.' : 'Another editor saved this campaign. Reload before saving.' });
    res.status(503).json({ error: 'Campaign storage is unavailable. Reload to check the latest revision.' });
  }
}
