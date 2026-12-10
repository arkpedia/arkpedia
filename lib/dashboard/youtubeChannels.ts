export interface YouTubeChannelBase {
  id: string;
  label: string;
}

export interface YouTubeChannelEdit {
  channelId: string;
  label: string;
  enabled: boolean;
  removed: boolean;
  revision: number;
  editor: string;
  updatedAt: string;
}

export interface ManagedYouTubeChannel {
  channelId: string;
  label: string;
  source: 'imported' | 'admin';
  enabled: boolean;
  removed: boolean;
  customized: boolean;
  revision: number;
  editor: string | null;
  updatedAt: string | null;
  defaultLabel?: string;
}

export type ParsedChannelInput =
  | { kind: 'id'; channelId: string }
  | { kind: 'handle'; handle: string };

const CHANNEL_ID_RE = /^UC[\w-]{22}$/;
const HANDLE_RE = /^@[A-Za-z0-9._-]{3,30}$/;
const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com']);

export function isValidYouTubeChannelId(value: unknown): value is string {
  return typeof value === 'string' && CHANNEL_ID_RE.test(value);
}

/**
 * Parse user input into a canonical YouTube channel ID (`UC...`) or `@handle`.
 * Accepts bare `UC...` IDs, `@handle`, `youtube.com/channel/UC...`, and `youtube.com/@handle`.
 */
export function parseChannelInput(raw: string): ParsedChannelInput | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;

  if (CHANNEL_ID_RE.test(trimmed)) {
    return { kind: 'id', channelId: trimmed };
  }
  if (HANDLE_RE.test(trimmed)) {
    return { kind: 'handle', handle: trimmed };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate) && /^(?:www\.|m\.)?youtube\.com\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const url = new URL(candidate);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;
    if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;

    const channelMatch = /^\/channel\/(UC[\w-]{22})(?:\/|$)/.exec(url.pathname);
    if (channelMatch) {
      return { kind: 'id', channelId: channelMatch[1] };
    }

    const handleMatch = /^\/(@[A-Za-z0-9._-]{3,30})(?:\/|$)/.exec(url.pathname);
    if (handleMatch) {
      return { kind: 'handle', handle: handleMatch[1] };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Merge imported base YouTube channels with Admin D1 overrides.
 * Admin-added channels appear first, followed by imported channels in their original order.
 */
export function mergeYouTubeChannels(
  base: readonly YouTubeChannelBase[],
  edits: readonly YouTubeChannelEdit[],
): ManagedYouTubeChannel[] {
  const editById = new Map(edits.map(edit => [edit.channelId, edit]));
  const seen = new Set<string>();
  const imported: ManagedYouTubeChannel[] = [];

  for (const item of base) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const edit = editById.get(item.id);
    if (edit) {
      imported.push({
        channelId: item.id,
        label: edit.label,
        source: 'imported',
        enabled: edit.enabled,
        removed: edit.removed,
        customized: true,
        revision: edit.revision,
        editor: edit.editor,
        updatedAt: edit.updatedAt,
        defaultLabel: item.label,
      });
    } else {
      imported.push({
        channelId: item.id,
        label: item.label,
        source: 'imported',
        enabled: true,
        removed: false,
        customized: false,
        revision: 0,
        editor: null,
        updatedAt: null,
        defaultLabel: item.label,
      });
    }
  }

  const added: ManagedYouTubeChannel[] = edits
    .filter(edit => !seen.has(edit.channelId))
    .map(edit => ({
      channelId: edit.channelId,
      label: edit.label,
      source: 'admin' as const,
      enabled: edit.enabled,
      removed: edit.removed,
      customized: true,
      revision: edit.revision,
      editor: edit.editor,
      updatedAt: edit.updatedAt,
    }));

  return [...added, ...imported];
}
