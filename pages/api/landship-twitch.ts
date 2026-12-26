import { devOnlyApi } from '@/lib/dev/devOnly';
import type { TwitchStream } from '@/lib/community/twitch';
import { TWITCH_CATEGORY, TWITCH_STREAM_LIMIT } from '@/lib/community/twitchConfig';
import twitch from './twitch-streams';

function stream(row: unknown): TwitchStream[] {
  if (!row || typeof row !== 'object') return [];
  const { userLogin, displayName, title, gameName, viewerCount, startedAt, thumbnailUrl } = row as Partial<TwitchStream>;
  if (
    gameName !== TWITCH_CATEGORY ||
    !userLogin ||
    !/^[\w]+$/.test(userLogin) ||
    typeof displayName !== 'string' ||
    typeof title !== 'string' ||
    typeof viewerCount !== 'number' ||
    typeof startedAt !== 'string' ||
    !Number.isFinite(Date.parse(startedAt)) ||
    typeof thumbnailUrl !== 'string' ||
    !thumbnailUrl.startsWith('https://static-cdn.jtvnw.net/')
  )
    return [];
  return [
    {
      userLogin,
      displayName,
      title,
      gameName,
      viewerCount,
      startedAt,
      thumbnailUrl,
      url: 'https://www.twitch.tv/' + userLogin,
    },
  ];
}

// This local demo can use the public, category-checked homepage feed when the
// developer has no Twitch app credentials. No request headers leave the server.
export default devOnlyApi(
  async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') return res.status(405).end();
    if (process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET) return twitch(req, res);
    try {
      const response = await fetch('https://www.arkpedia.net/api/twitch-streams', {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const data = await response.json();
        if (
          data.available === true &&
          Array.isArray(data.streams) &&
          typeof data.checkedAt === 'number' &&
          Math.abs(Date.now() - data.checkedAt) < 60000
        ) {
          const streams = data.streams.flatMap(stream).slice(0, TWITCH_STREAM_LIMIT);
          if (!data.streams.length || streams.length) return res.status(200).json({ available: true, streams });
        }
      }
    } catch {
      /* The laptop distinguishes an unsuccessful check from no live streams. */
    }
    return res.status(503).json({ available: false, streams: [] });
  },
  { passcode: 'writes' },
);
