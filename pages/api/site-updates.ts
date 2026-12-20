import { withApiMetrics } from '@/lib/server/apiMetrics';
import { cacheablePublicFeed } from '@/lib/edition/liveApi';
import { dashboardEnv } from '@/lib/dashboard/access';
import { readPublishedImage, readPublishedUpdates, validUpdateId } from '@/lib/site-updates/store';
import { isAnnouncementLanguage } from '@/lib/site-updates/translations';
import { readAnnouncementTranslations } from '@/lib/site-updates/translationReader';

export default withApiMetrics('site-updates', async (req, res, metric) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie, Authorization, CF-Access-JWT-Assertion');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const env = dashboardEnv(), db = env.ARKPEDIA_ACCOUNTS_DB;
  const reusable = cacheablePublicFeed(req, env.ARKPEDIA_DEPLOYMENT_ROLE) && req.query.lang === undefined;
  const { id, image, latest, lang, preview, edition = 'arknights' } = req.query;
  try {
    if (id !== undefined || image !== undefined) {
      if (!db || !validUpdateId(id) || (image !== '0' && image !== '1')) return res.status(404).end();
      metric.phase('d1.image');
      const data = await readPublishedImage(db, id, Number(image));
      if (!data) return res.status(404).end();
      res.setHeader('Content-Type', data.mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (reusable) res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      return res.send(data.bytes);
    }
    if (edition !== 'arknights' && edition !== 'endfield') return res.status(400).end();
    const localized = isAnnouncementLanguage(lang);
    if (!db) { metric.failed(undefined, 'app.configure'); return res.json([]); }
    metric.phase('d1.updates');
    const updates = await readPublishedUpdates(db, latest === '1', edition);
    if (localized) {
      metric.phase('d1.translations');
      return res.json(await readAnnouncementTranslations(db, updates, lang, preview === '1', metric));
    }
    // The edition and latest/full selector are part of the request URL. Only
    // a successful published feed can use the existing one-minute budget.
    if (reusable) res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    return res.json(updates);
  } catch (error) {
    metric.failed(error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).end();
  }
});
