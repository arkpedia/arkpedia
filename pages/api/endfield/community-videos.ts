import type { NextApiRequest, NextApiResponse } from 'next';
import { findEndfieldRecord } from '@/lib/edition/endfieldRecords';
import { publicRead } from '@/lib/edition/liveApi';
import { resolvedYouTubeChannels } from '@/lib/music/youtubeConfig';
import { endfieldVideos, type EndfieldUpload } from '@/lib/music/endfieldVideos';

type Feed = Awaited<ReturnType<typeof endfieldVideos>>;
let cached: { feed: Feed; until: number } | undefined;
let pending: Promise<Feed> | undefined;

function archiveUploads(record: unknown): EndfieldUpload[] {
  const rows = (record as { endfieldVideos?: EndfieldUpload[] } | null)?.endfieldVideos;
  return Array.isArray(rows) ? rows : [];
}

async function refresh(): Promise<Feed> {
  const [channels, archive] = await Promise.all([
    resolvedYouTubeChannels(undefined, 'endfield'),
    process.env.ARKPEDIA_YOUTUBE_FEED_FIXTURE ? null
      : findEndfieldRecord('youtube-discovery.json', 4_000_000, archiveUploads).catch(() => null),
  ]);
  return endfieldVideos(channels, (archive as EndfieldUpload[] | null) ?? [], Date.now());
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  if (req.method === 'HEAD') return res.status(200).end();
  // Share one quota-bearing check across readers. Each channel also has its own R2
  // feed cache, shared with Arknights. Back off briefly even on a total outage.
  if (!cached || cached.until <= Date.now()) {
    pending ??= refresh()
      .catch(() => ({ videos: [], available: false }))
      .then(feed => {
        cached = { feed, until: Date.now() + (feed.available ? 900_000 : 60_000) };
        return feed;
      }).finally(() => { pending = undefined; });
    await pending;
  }
  const { feed } = cached!;
  res.setHeader('Cache-Control', feed.available ? 'public, max-age=60, s-maxage=300' : 'no-store');
  return res.status(feed.available ? 200 : 503).json(feed);
}
