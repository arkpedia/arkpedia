import type { NextApiRequest, NextApiResponse } from 'next';
import { readLiveTwitchStreams, type TwitchStream } from '@/lib/community/twitch';
import { ENDFIELD_TWITCH_CATEGORY, TWITCH_CATEGORY, TWITCH_STREAM_LIMIT } from '@/lib/community/twitchConfig';
import type { Edition } from '@/lib/edition/editions';

// Share short-lived checks and concurrent requests within each edition. Never
// return an older LIVE result when the latest check failed.
type Snapshot = { streams: TwitchStream[] | null; checkedAt: number };
type Feed = { cached?: Snapshot; pending?: Promise<Snapshot> };
const feeds: Record<Edition, Feed> = { arknights: {}, endfield: {} };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const edition = req.query?.edition ?? 'arknights';
  if (edition !== 'arknights' && edition !== 'endfield') return res.status(400).json({ error: 'Invalid edition' });
  if (req.method === 'HEAD') return res.status(200).end();
  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) return res.status(200).json({ streams: [], available: false });
  const feed = feeds[edition];
  let snapshot = feed.cached;
  if (!snapshot || Date.now() - snapshot.checkedAt >= 15000) {
    const category = edition === 'endfield' ? ENDFIELD_TWITCH_CATEGORY : TWITCH_CATEGORY;
    feed.pending ??= readLiveTwitchStreams(category, TWITCH_STREAM_LIMIT, clientId, clientSecret)
      .then(streams => (feed.cached = { streams, checkedAt: Date.now() }))
      .finally(() => { feed.pending = undefined; });
    snapshot = await feed.pending;
  }
  if (!snapshot.streams) return res.status(503).json({ streams: [], available: false });
  return res.status(200).json({ ...snapshot, available: true });
}
