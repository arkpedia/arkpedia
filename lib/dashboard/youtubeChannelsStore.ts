import type { D1Database } from '@cloudflare/workers-types';
import { dashboardDatabase, dashboardEnv } from './access';
import type { YouTubeChannelEdit } from './youtubeChannels';

export {
  isValidYouTubeChannelId,
  mergeYouTubeChannels,
  parseChannelInput,
  type ManagedYouTubeChannel,
  type ParsedChannelInput,
  type YouTubeChannelEdit,
} from './youtubeChannels';

function isMissingTable(error: unknown, table: string): boolean {
  const message = error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : String(error ?? '');
  return new RegExp(`no such table: (?:main\\.)?${table}\\b`, 'i').test(message);
}

interface EditRow {
  channel_id: string;
  label: string;
  enabled: number;
  removed: number;
  revision: number;
  editor: string;
  updated_at: string;
}

export async function listYouTubeChannelEdits(db: D1Database): Promise<YouTubeChannelEdit[]> {
  try {
    const { results } = await db
      .prepare('SELECT channel_id, label, enabled, removed, revision, editor, updated_at FROM youtube_channel_edits ORDER BY updated_at DESC, channel_id')
      .all<EditRow>();
    return results.map(row => ({
      channelId: row.channel_id,
      label: row.label,
      enabled: row.enabled === 1,
      removed: row.removed === 1,
      revision: row.revision,
      editor: row.editor,
      updatedAt: row.updated_at,
    }));
  } catch (error) {
    if (isMissingTable(error, 'youtube_channel_edits')) return [];
    throw error;
  }
}

export async function readerYouTubeChannelEdits(): Promise<YouTubeChannelEdit[]> {
  const db = dashboardDatabase(dashboardEnv());
  if (!db) return [];
  return listYouTubeChannelEdits(db);
}

export interface SaveYouTubeChannelInput {
  channelId: string;
  label: string;
  enabled: boolean;
  removed: boolean;
  expectedRevision: number;
}

export async function saveYouTubeChannelEdit(
  db: D1Database,
  input: SaveYouTubeChannelInput,
  actor: string,
): Promise<YouTubeChannelEdit | null> {
  const now = new Date().toISOString();
  const label = input.label.trim();
  const enabledInt = input.enabled ? 1 : 0;
  const removedInt = input.removed ? 1 : 0;

  const statement = input.expectedRevision === 0
    ? db
      .prepare('INSERT INTO youtube_channel_edits (channel_id, label, enabled, removed, revision, editor, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT DO NOTHING')
      .bind(input.channelId, label, enabledInt, removedInt, actor, now)
    : db
      .prepare('UPDATE youtube_channel_edits SET label = ?, enabled = ?, removed = ?, revision = revision + 1, editor = ?, updated_at = ? WHERE channel_id = ? AND revision = ?')
      .bind(label, enabledInt, removedInt, actor, now, input.channelId, input.expectedRevision);

  const result = await statement.run();
  if (result.meta.changes !== 1) return null;
  return {
    channelId: input.channelId,
    label,
    enabled: input.enabled,
    removed: input.removed,
    revision: input.expectedRevision + 1,
    editor: actor,
    updatedAt: now,
  };
}

export async function deleteYouTubeChannelEdit(
  db: D1Database,
  channelId: string,
  expectedRevision: number,
): Promise<boolean> {
  if (expectedRevision <= 0) return false;
  const result = await db
    .prepare('DELETE FROM youtube_channel_edits WHERE channel_id = ? AND revision = ?')
    .bind(channelId, expectedRevision)
    .run();
  return result.meta.changes === 1;
}
