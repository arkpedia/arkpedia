import { enrichWithLiveStatus, type YouTubeVideo } from './youtube';
import type { YouTubeChannelConfig } from './youtubeConfig';
import { channelUploads } from './youtubeFeedsServer';

// Separate from Arknights discovery, which excludes Endfield by design. A channel's
// standard description and links often mention every game that creator covers.
const ENDFIELD = /\b(?:arknights)?endfield\b|エンドフィールド|엔드필드|[终終]末地/i;
// A generic “| Arknights & Endfield” sign-off also appears on Arknights-only streams.
const MIXED_SIGNOFF = /[|｜]\s*arknights\s*(?:&|and|\+|\/)\s*endfield\b.*$/i;
const LIMIT = 48; // At most one videos.list request, even after merging the archive.
export type EndfieldUpload = Pick<YouTubeVideo, 'videoId' | 'title' | 'publishedAt'> & { channelId: string };

// Give each of the last four slots a different creator when possible. The window
// follows the newest remaining upload so old clips never leapfrog a week of new ones.
function varied<T extends { publishedAt: string }>(items: T[], creator: (item: T) => string): T[] {
  const remaining = [...items].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const output: T[] = [];
  while (remaining.length && output.length < LIMIT) {
    const recent = output.slice(-3).reverse().map(creator);
    const cutoff = Date.parse(remaining[0].publishedAt) - 7 * 86_400_000;
    let pick = 0, best = -1;
    for (const [i, item] of remaining.entries()) {
      if (Date.parse(item.publishedAt) < cutoff) break;
      const last = recent.indexOf(creator(item));
      if (last === -1) { pick = i; break; }
      if (last > best) { pick = i; best = last; }
    }
    output.push(...remaining.splice(pick, 1));
  }
  return output;
}

/** Used by the daily archive refresh and on the server. Keep IDs rather than channel
 * names so renames work and disabling a creator also removes their archived videos. */
export async function endfieldUploads(channels: YouTubeChannelConfig[], archive: EndfieldUpload[], now: number) {
  const feeds = await channelUploads(channels, 15);
  const active = new Set(channels.map(channel => channel.id));
  const byId = new Map(archive.filter(row => row && active.has(row.channelId)).map(row => [row.videoId, row]));
  for (const [index, videos] of feeds.entries()) {
    for (const { videoId, title, publishedAt } of videos) {
      byId.set(videoId, { videoId, title, publishedAt, channelId: channels[index].id });
    }
  }
  const matches = [...byId.values()].filter(row => typeof row.videoId === 'string' && /^[\w-]{11}$/.test(row.videoId)
    && typeof row.title === 'string' && ENDFIELD.test(row.title.normalize('NFKC').replace(MIXED_SIGNOFF, ''))
    && typeof row.publishedAt === 'string' && Date.parse(row.publishedAt) <= now);
  const uploads = varied(matches, row => row.channelId);
  return { uploads, available: !channels.length || feeds.some(feed => feed.length) || uploads.length > 0 };
}

export async function endfieldVideos(channels: YouTubeChannelConfig[], archive: EndfieldUpload[], now: number) {
  const { uploads, available } = await endfieldUploads(channels, archive, now);
  const labels = new Map(channels.map(c => [c.id, c.label]));
  const rows: YouTubeVideo[] = uploads.map(({ videoId, title, publishedAt, channelId }) => ({
    videoId, title, publishedAt, channelLabel: labels.get(channelId)!,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    isLivestream: false, liveStatus: 'none',
  }));
  const checked = await enrichWithLiveStatus(rows, process.env.YOUTUBE_API_KEY, AbortSignal.timeout(4000));
  const videos = checked.filter(v => !v.isLivestream && v.liveStatus === 'none');
  return { videos: varied(videos, video => video.channelLabel), available };
}
