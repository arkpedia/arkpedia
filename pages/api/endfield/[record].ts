import type { NextApiRequest, NextApiResponse } from 'next';
import { readEndfieldRecord } from '@/lib/edition/endfieldRecords';
import { artAt, noticeArt } from '@/endfield/lib/noticeArt';
import { contentUrl } from '@/lib/content/urls';
import { loadRelease } from '@/lib/content/release';
import { publicRead } from '@/lib/edition/liveApi';

/**
 * Arkpedia Endfield's news and its banners and events, as the published data release has them.
 *
 * The Endfield site is a static export, so what it was built with stands until its next deploy.
 * Its pages draw that at once and then ask here (endfield/lib/live.ts), which is how a new post or
 * banner shows without a deploy. The importer writes both records (arkpedia-data,
 * docs/importer.md), within the hour of a new official post.
 */
const RECORDS: Record<string, { file: string; maxBytes: number }> = {
  news: { file: 'endfield-news.json', maxBytes: 2_000_000 },
  events: { file: 'endfield-events.json', maxBytes: 4_000_000 },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  const name = String(req.query.record);
  const record = Object.hasOwn(RECORDS, name) ? RECORDS[name] : undefined;
  if (!record) { res.setHeader('Cache-Control', 'no-store'); return void res.status(404).end(); }
  try {
    const [value, release] = await Promise.all([readEndfieldRecord(record.file, record.maxBytes), loadRelease()]);
    // Never mutate the release cache. A static client may have no copy of this
    // bulletin yet, and a tab on www may still be pinned to an earlier release.
    const json = JSON.stringify(value, (key, path) => key === 'coverPath' && noticeArt(path)
      ? contentUrl(artAt(path, name === 'news' ? 640 : 1600), release?.context) : path);
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(json);
  } catch (error) {
    console.warn('[endfield]', error instanceof Error ? error.message : error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).end();
  }
}
