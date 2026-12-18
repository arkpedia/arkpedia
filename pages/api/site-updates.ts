import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardEnv } from '@/lib/dashboard/access';
import { readPublishedImage, readPublishedUpdates, validUpdateId } from '@/lib/site-updates/store';
import { isAnnouncementLanguage } from '@/lib/site-updates/translations';
import { readAnnouncementTranslations } from '@/lib/site-updates/translationReader';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const db = dashboardEnv().ARKPEDIA_ACCOUNTS_DB;
  const { id, image, latest, lang, preview, edition = 'arknights' } = req.query;
  try {
    if (id !== undefined || image !== undefined) {
      if (!db || !validUpdateId(id) || (image !== '0' && image !== '1')) return res.status(404).end();
      const data = await readPublishedImage(db, id, Number(image));
      if (!data) return res.status(404).end();
      res.setHeader('Content-Type', data.mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      return res.send(data.bytes);
    }
    if (edition !== 'arknights' && edition !== 'endfield') return res.status(400).end();
    const localized = isAnnouncementLanguage(lang);
    res.setHeader('Cache-Control', localized ? 'private, no-store' : 'public, max-age=0, s-maxage=60');
    if (!db) return res.json([]);
    const updates = await readPublishedUpdates(db, latest === '1', edition);
    return res.json(localized ? await readAnnouncementTranslations(db, updates, lang, preview === '1') : updates);
  } catch {
    return res.status(503).end();
  }
}
