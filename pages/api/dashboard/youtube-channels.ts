import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { evictEdgePageCache, publicPageOrigin, revalidatePublicPath } from '@/lib/dashboard/pageMaintenance';
import {
  deleteYouTubeChannelEdit,
  isValidYouTubeChannelId,
  listYouTubeChannelEdits,
  mergeYouTubeChannels,
  parseChannelInput,
  saveYouTubeChannelEdit,
  type ManagedYouTubeChannel,
} from '@/lib/dashboard/youtubeChannelsStore';
import { parseChannelFeed } from '@/lib/music/youtube';
import { youtubeChannels } from '@/lib/music/youtubeConfig';
import { filterDiscoveryVideos } from '@/lib/music/youtubeDiscovery';

export const config = { api: { bodyParser: { sizeLimit: '16kb' } } };

const PUBLIC_FEED_ROUTES = ['/world', '/world/videos', '/world/youtube-live', '/'] as const;

export interface ChannelPreviewVideo {
  videoId: string;
  title: string;
  publishedAt: string;
  url: string;
  matchesArknights: boolean;
}

export interface ChannelPreviewResult {
  channelId: string;
  label: string;
  feedOk: boolean;
  totalVideos: number;
  arknightsCount: number;
  videos: ChannelPreviewVideo[];
}

function decodeHtmlText(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function resolveChannelMetadata(
  input: string,
  apiKey: string | undefined,
): Promise<{ channelId: string; label: string } | null> {
  const parsed = parseChannelInput(input);
  if (!parsed) return null;

  if (apiKey) {
    try {
      const param = parsed.kind === 'id'
        ? `id=${encodeURIComponent(parsed.channelId)}`
        : `forHandle=${encodeURIComponent(parsed.handle.slice(1))}`;
      const response = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet&${param}`, {
        headers: { 'X-Goog-Api-Key': apiKey },
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const data = await response.json() as { items?: Array<{ id?: string; snippet?: { title?: string } }> };
        const first = data.items?.[0];
        if (first?.id && isValidYouTubeChannelId(first.id)) {
          return { channelId: first.id, label: (first.snippet?.title ?? '').trim() || first.id };
        }
      }
    } catch {
      // Fall through to safe HTML metadata lookup.
    }
  }

  const pageUrl = parsed.kind === 'id'
    ? `https://www.youtube.com/channel/${parsed.channelId}`
    : `https://www.youtube.com/${parsed.handle}`;

  try {
    const response = await fetch(pageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ArkpediaBot/1.0)',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const html = await response.text();
      const canonicalId =
        /"externalId":"(UC[\w-]{22})"/.exec(html)?.[1]
        ?? /<meta[^>]+itemprop="identifier"[^>]+content="(UC[\w-]{22})"/.exec(html)?.[1]
        ?? /<link[^>]+rel="canonical"[^>]+href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(html)?.[1]
        ?? (parsed.kind === 'id' ? parsed.channelId : null);

      const ogTitle =
        /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/.exec(html)?.[1]
        ?? /<meta[^>]+content="([^"]+)"[^>]+property="og:title"/.exec(html)?.[1]
        ?? /<title>([^<]+)<\/title>/.exec(html)?.[1]?.replace(/\s*-\s*YouTube\s*$/i, '');

      if (canonicalId && isValidYouTubeChannelId(canonicalId)) {
        return {
          channelId: canonicalId,
          label: ogTitle ? decodeHtmlText(ogTitle) : (parsed.kind === 'handle' ? parsed.handle : canonicalId),
        };
      }
    }
  } catch {
    // Fall through if the channel page could not be read.
  }

  if (parsed.kind === 'id') {
    return { channelId: parsed.channelId, label: parsed.channelId };
  }
  return null;
}

async function previewChannelFeed(channelId: string, label: string): Promise<ChannelPreviewResult> {
  try {
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return { channelId, label, feedOk: false, totalVideos: 0, arknightsCount: 0, videos: [] };
    }
    const xml = await response.text();
    const authorMatch = /<author>\s*<name>([^<]+)<\/name>/.exec(xml)?.[1];
    const resolvedLabel = label === channelId && authorMatch ? decodeHtmlText(authorMatch) : label;
    const videos = parseChannelFeed(xml, resolvedLabel);
    const matched = filterDiscoveryVideos(videos);
    const matchedIds = new Set(matched.map(v => v.videoId));
    return {
      channelId,
      label: resolvedLabel,
      feedOk: true,
      totalVideos: videos.length,
      arknightsCount: matched.length,
      videos: videos.slice(0, 8).map(v => ({
        videoId: v.videoId,
        title: v.title,
        publishedAt: v.publishedAt,
        url: v.url,
        matchesArknights: matchedIds.has(v.videoId),
      })),
    };
  } catch {
    return { channelId, label, feedOk: false, totalVideos: 0, arknightsCount: 0, videos: [] };
  }
}

function channelCounts(channels: readonly ManagedYouTubeChannel[]) {
  let active = 0;
  let paused = 0;
  let removed = 0;
  for (const ch of channels) {
    if (ch.removed) removed += 1;
    else if (ch.enabled) active += 1;
    else paused += 1;
  }
  return { active, paused, removed, total: channels.length };
}

async function refreshPublicFeedRoutes(
  env: { ARKPEDIA_DEPLOYMENT_ROLE?: string; ARKPEDIA_AUTH_URL?: string },
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<string[]> {
  const origin = publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL);
  if (!origin) return [];
  const pending: string[] = [];
  await evictEdgePageCache('/api/search-feeds', origin);
  for (const route of PUBLIC_FEED_ROUTES) {
    try {
      await revalidatePublicPath(route, origin, req, res.revalidate);
      await evictEdgePageCache(route, origin);
    } catch {
      pending.push(route);
    }
  }
  return pending;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  const { env, actor } = session;
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Channel storage is unavailable.' });

  try {
    const [base, edits] = await Promise.all([youtubeChannels(), listYouTubeChannelEdits(db)]);
    const merged = mergeYouTubeChannels(base, edits);

    if (req.method === 'GET') {
      return res.json({ channels: merged, counts: channelCounts(merged) });
    }

    const body = req.body ?? {};
    const action = body.action;

    if (action === 'preview') {
      const input = typeof body.input === 'string' ? body.input.trim() : '';
      if (!parseChannelInput(input)) {
        return res.status(400).json({ error: 'Enter a valid YouTube channel URL, @handle, or UC… channel ID.' });
      }
      const meta = await resolveChannelMetadata(input, process.env.YOUTUBE_API_KEY);
      if (!meta) {
        return res.status(400).json({ error: 'Could not resolve that YouTube channel. Try pasting the UC… channel ID or channel URL.' });
      }
      const preview = await previewChannelFeed(meta.channelId, meta.label);
      return res.json({ preview });
    }

    const channelId = body.channelId;
    const revision = body.revision;
    if (!isValidYouTubeChannelId(channelId) || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
      return res.status(400).json({ error: 'Check the channel ID and revision.' });
    }

    const existing = merged.find(item => item.channelId === channelId);

    if (action === 'save') {
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      const enabled = typeof body.enabled === 'boolean' ? body.enabled : true;
      if (!label || label.length > 120) {
        return res.status(400).json({ error: 'Enter a channel label (up to 120 characters).' });
      }
      if ((existing?.revision ?? 0) !== revision) {
        return res.status(409).json({ error: 'Another editor changed this channel. Reload and try again.' });
      }
      const saved = await saveYouTubeChannelEdit(db, {
        channelId,
        label,
        enabled,
        removed: existing?.removed ?? false,
        expectedRevision: revision,
      }, actor);
      if (!saved) {
        return res.status(409).json({ error: 'Another editor changed this channel. Reload and try again.' });
      }
      const pending = await refreshPublicFeedRoutes(env, req, res);
      return res.json({ saved, pending });
    }

    if (action === 'remove' || action === 'restore') {
      if (!existing || existing.revision !== revision) {
        return res.status(409).json({ error: 'Another editor changed this channel. Reload and try again.' });
      }
      const removed = action === 'remove';
      const saved = await saveYouTubeChannelEdit(db, {
        channelId,
        label: existing.label,
        enabled: existing.enabled,
        removed,
        expectedRevision: revision,
      }, actor);
      if (!saved) {
        return res.status(409).json({ error: 'Another editor changed this channel. Reload and try again.' });
      }
      const pending = await refreshPublicFeedRoutes(env, req, res);
      return res.json({ saved, pending });
    }

    if (action === 'revert') {
      if (!existing || existing.source !== 'imported' || !existing.customized) {
        return res.status(400).json({ error: 'Only customized imported channels can be reverted to default.' });
      }
      if (existing.revision !== revision) {
        return res.status(409).json({ error: 'Another editor changed this channel. Reload and try again.' });
      }
      const deleted = await deleteYouTubeChannelEdit(db, channelId, revision);
      if (!deleted) {
        return res.status(409).json({ error: 'Another editor changed this channel. Reload and try again.' });
      }
      const pending = await refreshPublicFeedRoutes(env, req, res);
      return res.json({ reverted: true, pending });
    }

    return res.status(400).json({ error: 'Unsupported channel action.' });
  } catch {
    return res.status(503).json({ error: 'Channel storage or feed lookup is unavailable. Try again.' });
  }
}
