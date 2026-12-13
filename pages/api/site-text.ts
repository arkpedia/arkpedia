import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardEnv } from '@/lib/dashboard/access';
import { changedRecords } from '@/lib/i18n/review/overrides';
import { effectiveMessages } from '@/lib/i18n/languageModel';
import { readSiteText } from '@/lib/i18n/shippedSiteText';
import { readLanguagePack } from '@/lib/i18n/languageStore';
import { LANGUAGE_CODE } from '@/lib/i18n/languages';
import { starterLanguagePack } from '@/lib/i18n/starterPacks';

/**
 * One language's site text for a reader's browser: `?lang=ja`. A live language answers anyone;
 * one in preview answers only with `preview=1`, which is what Admin's preview link carries.
 * Anything else is a 404, and the page stays English.
 *
 * Standalone copies without an account database can preview the shipped AI
 * text. Production and staging must verify eligibility against their binding.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const code = typeof req.query.lang === 'string' ? req.query.lang : '';
  if (!LANGUAGE_CODE.test(code)) return res.status(404).json({ error: 'No such language.' });
  const preview = req.query.preview === '1';
  const { ARKPEDIA_ACCOUNTS_DB: db, ARKPEDIA_DEPLOYMENT_ROLE: role } = dashboardEnv();
  const hosted = role === 'production' || role === 'staging' || /(^|\.)arkpedia\.net(:\d+)?$/i.test(req.headers.host ?? '');
  const unavailable = () => res.status(503).json({ error: 'Language unavailable. Try again later.' });
  if (!db && hosted) return unavailable();
  let pack;
  try {
    if (db) pack = await readLanguagePack(db, code, preview ? ['preview', 'live'] : ['live']);
    else if (preview) {
      pack = await starterLanguagePack(code, effectiveMessages((await readSiteText()).messages, null));
    }
  } catch {
    return unavailable();
  }
  if (pack && db) {
    const changed = await changedRecords(db, code);
    if (changed.length) pack.changedRecords = changed;
    pack.reporting = true;
  }
  return pack ? res.json(pack) : res.status(404).json({ error: 'No such language.' });
}
