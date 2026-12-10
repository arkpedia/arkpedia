import { readPublishedContentPageProps } from '@/lib/content/release';
import { mergeYouTubeChannels, readerYouTubeChannelEdits } from '@/lib/dashboard/youtubeChannelsStore';

export interface YouTubeChannelConfig { id: string; label: string }

/** Curated creators, from the page's verified live release; local records during export/build. */
export async function youtubeChannels(published?: { channels?: YouTubeChannelConfig[] }): Promise<YouTubeChannelConfig[]> {
  if (Array.isArray(published?.channels)) return published.channels;
  const props = await readPublishedContentPageProps<{ __contentTables?: { 'youtube-creators'?: { channels: YouTubeChannelConfig[] } } }>('/community');
  return props?.__contentTables?.['youtube-creators']?.channels
    ?? (await import('@/data/youtube-creators.json')).default.channels;
}

/**
 * Curated creators merged with active Admin D1 overrides (`enabled && !removed`).
 * Falls back cleanly to base `youtubeChannels()` when D1 is unavailable or during static build.
 */
export async function resolvedYouTubeChannels(published?: { channels?: YouTubeChannelConfig[] }): Promise<YouTubeChannelConfig[]> {
  const base = await youtubeChannels(published);
  const edits = await readerYouTubeChannelEdits().catch(() => []);
  if (!edits.length) return base;
  return mergeYouTubeChannels(base, edits)
    .filter(channel => channel.enabled && !channel.removed)
    .map(channel => ({ id: channel.channelId, label: channel.label }));
}

/** Recent uploads per channel, before merging and sorting by date. */
export const VIDEOS_PER_CHANNEL = 6;
