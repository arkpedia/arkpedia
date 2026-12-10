import { validVideoValue, type VideoDocument, type VideoValue } from './videoPlacements';
import type { PlacementWrite } from './videoPlacementStore';

export class VideoChangeError extends Error {
  constructor(readonly status: 400 | 409, message: string) { super(message); }
}

function clean({ videoId, title, creator, kind, startSeconds }: VideoValue): VideoValue {
  return { videoId, title: title.trim(), creator: creator.trim(), kind, startSeconds };
}

export function placementChanges(body: Record<string, unknown>, doc: VideoDocument, destination: VideoDocument): PlacementWrite[] {
  const { action, videoId, revision, value } = body;
  if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId) || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
      || !['add', 'save', 'move', 'remove'].includes(String(action))) throw new VideoChangeError(400, 'Check the video and action.');
  const row = doc.rows.find(row => row.videoId === videoId);
  if ((row?.revision ?? 0) !== revision || (action === 'add' ? !!row : !row)) {
    throw new VideoChangeError(409, 'This placement already exists or changed. Reload the videos to continue.');
  }
  const move = action === 'move';
  if (move === (destination.target.id === doc.target.id)) throw new VideoChangeError(400, 'Choose a different destination to reassign this video.');
  const remove = () => ({ target: doc.target.id, value: clean(row!), revision, removed: true });
  if (action === 'remove' || move) {
    if (row?.removed) throw new VideoChangeError(409, 'This placement was already removed.');
    if (action === 'remove') return [remove()];
  }
  if (!validVideoValue(value, destination.target.scope) || (action === 'add' && videoId !== value.videoId)) {
    throw new VideoChangeError(400, 'Check the video, title, type and start time.');
  }
  const replacement = move || videoId !== value.videoId;
  if (!replacement) return [{ target: doc.target.id, value: clean(value), revision, removed: false }];
  if (row?.removed) throw new VideoChangeError(400, 'Restore the original video before replacing or moving it.');
  const existing = destination.rows.find(row => row.videoId === value.videoId);
  if (existing && !existing.removed) throw new VideoChangeError(409, 'That video is already assigned to the selected destination.');
  return [remove(), { target: destination.target.id, value: clean(value), revision: existing?.revision ?? 0, removed: false }];
}

export function placementOrderChange(body: Record<string, unknown>, doc: VideoDocument): { videoIds: string[]; revision: number } {
  const { action, revision, videoIds } = body;
  if (action !== 'reorder' || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
    throw new VideoChangeError(400, 'Check the video order.');
  }
  const activeIds = doc.rows.filter(row => !row.removed).map(row => row.videoId);
  if (activeIds.length < 2) throw new VideoChangeError(400, 'Need at least two active videos to reorder.');
  if (revision !== (doc.orderRevision ?? 0)) {
    throw new VideoChangeError(409, 'Another editor reordered these videos. Reload to continue.');
  }
  if (!Array.isArray(videoIds) || videoIds.some(id => typeof id !== 'string' || !/^[\w-]{11}$/.test(id))) {
    throw new VideoChangeError(400, 'Check the video order.');
  }
  const unique = new Set(videoIds);
  if (unique.size !== videoIds.length) throw new VideoChangeError(400, 'Check the video order.');
  if (unique.size !== activeIds.length || activeIds.some(id => !unique.has(id))) {
    throw new VideoChangeError(409, 'The videos in this placement changed. Reload to continue.');
  }
  return { videoIds, revision };
}

export function placementResetOrderChange(body: Record<string, unknown>, doc: VideoDocument): { revision: number } {
  const { action, revision } = body;
  if (action !== 'reset-order' || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision <= 0) {
    throw new VideoChangeError(400, 'No custom video order to reset.');
  }
  if (revision !== (doc.orderRevision ?? 0)) {
    throw new VideoChangeError(409, 'Another editor changed the video order. Reload to continue.');
  }
  return { revision };
}

export function placementRevertChange(body: Record<string, unknown>, doc: VideoDocument): { videoId: string; revision: number } {
  const { action, videoId, revision } = body;
  if (action !== 'revert' || typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)
      || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision <= 0) {
    throw new VideoChangeError(400, 'Check the video to revert.');
  }
  const row = doc.rows.find(item => item.videoId === videoId);
  if (!row || !row.customized) {
    throw new VideoChangeError(409, 'This video has no Admin override to revert.');
  }
  if (row.imported === false) {
    throw new VideoChangeError(400, 'Only imported videos can be reverted to default. Remove this video instead.');
  }
  if (row.revision !== revision) {
    throw new VideoChangeError(409, 'Another editor changed this placement. Reload to continue.');
  }
  return { videoId, revision };
}
