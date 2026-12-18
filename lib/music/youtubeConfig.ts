import type { Edition } from '@/lib/edition/editions';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { mergeYouTubeChannels, readerYouTubeChannelEdits } from '@/lib/dashboard/youtubeChannelsStore';

export interface YouTubeChannelConfig { id: string; label: string }

export interface YouTubeCreators { channels?: YouTubeChannelConfig[]; endfieldChannels?: YouTubeChannelConfig[] }

export function endfieldChannels(source: YouTubeCreators): YouTubeChannelConfig[] {
  return mergeYouTubeChannels([...(source.channels ?? []), ...(source.endfieldChannels ?? [])], [])
    .map(channel => ({ id: channel.channelId, label: channel.label }));
}

/** Curated creators, from the page's verified live release; local records during export/build. */
export async function youtubeChannels(published?: YouTubeCreators, edition: Edition = 'arknights'): Promise<YouTubeChannelConfig[]> {
  const source = Array.isArray(published?.channels) ? published
    : (await readPublishedContentPageProps<{ __contentTables?: { 'youtube-creators'?: YouTubeCreators } }>('/community'))
      ?.__contentTables?.['youtube-creators'];
  const registry = source?.channels ? source : (await import('@/data/youtube-creators.json')).default;
  return edition === 'endfield' ? endfieldChannels(registry) : registry.channels ?? [];
}

/**
 * Curated creators merged with active Admin D1 overrides (`enabled && !removed`).
 * Falls back cleanly to base `youtubeChannels()` when D1 is unavailable or during static build.
 */
export async function resolvedYouTubeChannels(published?: YouTubeCreators, edition: Edition = 'arknights'): Promise<YouTubeChannelConfig[]> {
  const base = await youtubeChannels(published, edition);
  const edits = await readerYouTubeChannelEdits().catch(() => []);
  if (!edits.length) return base;
  return mergeYouTubeChannels(base, edits)
    .filter(channel => channel.enabled && !channel.removed)
    .map(channel => ({ id: channel.channelId, label: channel.label }));
}

/** Recent uploads per channel, before merging and sorting by date. */
export const VIDEOS_PER_CHANNEL = 6;
