import { useCallback, useEffect, useState, type FormEvent } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import ModalDialog from '@/components/ui/ModalDialog';
import SearchInput from '@/components/ui/SearchInput';
import type { ManagedYouTubeChannel } from '@/lib/dashboard/youtubeChannels';
import type { ChannelPreviewResult } from '@/pages/api/dashboard/youtube-channels';
import { ADMIN_ICON, EmptyState, Skeleton, StatusPill } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import styles from './YouTubeChannels.module.css';

const ENDPOINT = '/api/dashboard/youtube-channels';

interface ChannelsPayload {
  channels: ManagedYouTubeChannel[];
  counts: { active: number; paused: number; removed: number; total: number };
}

const searchable = (text: string, query: string) =>
  query.toLowerCase().trim().split(/\s+/).every(word => text.toLowerCase().includes(word));

export default function YouTubeChannels() {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const confirm = useConfirm();

  const [data, setData] = useState<ChannelsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);

  const [input, setInput] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<ChannelPreviewResult | null>(null);
  const [previewLabel, setPreviewLabel] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editing, setEditing] = useState<ManagedYouTubeChannel | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [rssModal, setRssModal] = useState<ChannelPreviewResult | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError('');
    try {
      const response = await request(ENDPOINT, { cache: 'no-store', signal });
      const body = await readDashboardJson<ChannelsPayload & { error?: string }>(response);
      if (!response.ok || !body || !Array.isArray(body.channels)) {
        throw new Error(dashboardErrorMessage(response, body, 'Could not load monitored YouTube channels.'));
      }
      if (!signal?.aborted) setData(body);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : 'Could not load monitored YouTube channels.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function resolveAndPreview(event: FormEvent) {
    event.preventDefault();
    if (!input.trim() || previewing) return;
    setPreviewing(true);
    setPreviewError('');
    setPreview(null);
    try {
      const response = await request(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', input: input.trim() }),
      });
      const body = await readDashboardJson<{ preview?: ChannelPreviewResult; error?: string }>(response);
      if (!response.ok || !body?.preview) {
        setPreviewError(dashboardErrorMessage(response, body, 'Could not resolve this YouTube channel.'));
        return;
      }
      setPreview(body.preview);
      setPreviewLabel(body.preview.label);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not resolve this YouTube channel.');
    } finally {
      setPreviewing(false);
    }
  }

  async function runAction(
    id: string,
    payload: Record<string, unknown>,
    successTitle: string,
    fallbackError: string,
  ): Promise<boolean> {
    setBusyId(id);
    setError('');
    try {
      const response = await request(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readDashboardJson<{ pending?: string[]; error?: string }>(response);
      if (!response.ok) {
        const msg = dashboardErrorMessage(response, body, fallbackError);
        setError(msg);
        notify({ tone: 'error', title: fallbackError, detail: msg });
        return false;
      }
      const pending = !!body?.pending?.length;
      notify({
        tone: pending ? 'info' : 'success',
        title: successTitle,
        detail: pending ? 'Public feeds will update on next refresh.' : undefined,
      });
      await load();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : fallbackError;
      setError(msg);
      notify({ tone: 'error', title: fallbackError, detail: msg });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function addPreviewedChannel() {
    if (!preview || !previewLabel.trim()) return;
    const existing = data?.channels.find(ch => ch.channelId === preview.channelId);
    const ok = await runAction(
      preview.channelId,
      {
        action: 'save',
        channelId: preview.channelId,
        label: previewLabel.trim(),
        enabled: true,
        revision: existing?.revision ?? 0,
      },
      existing ? `Updated ${previewLabel.trim()}` : `Added ${previewLabel.trim()}`,
      'Could not save channel',
    );
    if (ok) {
      setInput('');
      setPreview(null);
      setPreviewLabel('');
    }
  }

  async function testChannelRss(channel: ManagedYouTubeChannel) {
    setBusyId(`rss:${channel.channelId}`);
    setError('');
    try {
      const response = await request(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', input: channel.channelId }),
      });
      const body = await readDashboardJson<{ preview?: ChannelPreviewResult; error?: string }>(response);
      if (!response.ok || !body?.preview) {
        const msg = dashboardErrorMessage(response, body, 'Could not fetch RSS feed.');
        notify({ tone: 'error', title: `RSS check failed for ${channel.label}`, detail: msg });
        return;
      }
      setRssModal({ ...body.preview, label: channel.label });
    } catch (err) {
      notify({ tone: 'error', title: `RSS check failed for ${channel.label}`, detail: err instanceof Error ? err.message : undefined });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(channel: ManagedYouTubeChannel) {
    const agreed = await confirm({
      title: `Remove ${channel.label}?`,
      body: 'Its uploads will stop appearing on World, Community Videos, and search feeds until restored.',
      confirmLabel: 'Remove channel',
      tone: 'danger',
    });
    if (!agreed) return;
    await runAction(
      channel.channelId,
      { action: 'remove', channelId: channel.channelId, revision: channel.revision },
      `Removed ${channel.label}`,
      'Could not remove channel',
    );
  }

  async function handleRevert(channel: ManagedYouTubeChannel) {
    const agreed = await confirm({
      title: `Revert ${channel.label} to imported default?`,
      body: `This deletes the Admin override and restores "${channel.defaultLabel ?? channel.label}" as active.`,
      confirmLabel: 'Revert to default',
      tone: 'danger',
    });
    if (!agreed) return;
    await runAction(
      channel.channelId,
      { action: 'revert', channelId: channel.channelId, revision: channel.revision },
      `Reverted ${channel.defaultLabel ?? channel.label}`,
      'Could not revert channel',
    );
  }

  async function saveEditLabel(event: FormEvent) {
    event.preventDefault();
    if (!editing || !editLabel.trim()) return;
    const ok = await runAction(
      editing.channelId,
      {
        action: 'save',
        channelId: editing.channelId,
        label: editLabel.trim(),
        enabled: editing.enabled,
        revision: editing.revision,
      },
      `Renamed to ${editLabel.trim()}`,
      'Could not rename channel',
    );
    if (ok) setEditing(null);
  }

  const channels = data?.channels ?? [];
  const counts = data?.counts;
  const visible = channels.filter(ch =>
    (!ch.removed || showRemoved)
    && (!search.trim() || searchable(`${ch.label} ${ch.channelId} ${ch.defaultLabel ?? ''}`, search)),
  );
  const existingPreview = preview ? channels.find(ch => ch.channelId === preview.channelId) : undefined;

  return (
    <div className={styles.root}>
      <div className={`panel ${styles.card}`}>
        <div className={styles.head}>
          <div>
            <h3 className="section-title">Add monitored channel</h3>
            <p className="sub">Paste a YouTube channel URL, <code>@handle</code>, or <code>UC…</code> ID to resolve its feed and verify Arknights matches before adding.</p>
          </div>
        </div>
        <form className={styles.addForm} onSubmit={resolveAndPreview}>
          <input
            type="text"
            className={styles.addInput}
            placeholder="https://www.youtube.com/@KyoStinV or UC…"
            aria-label="YouTube channel URL, handle, or ID"
            value={input}
            disabled={previewing}
            onChange={e => setInput(e.target.value)}
          />
          <button type="submit" className="primary btn-sm" disabled={previewing || !input.trim()}>
            {previewing ? 'Resolving…' : 'Resolve & Preview RSS'}
          </button>
        </form>
        {previewError && <p role="alert" className="notice">{previewError}</p>}
        {preview && (
          <div className={styles.previewBox}>
            <div className={styles.previewHead}>
              <div className={styles.previewMeta}>
                <strong>{preview.label}</strong>
                <a className={styles.channelIdLink} href={`https://www.youtube.com/channel/${preview.channelId}`} target="_blank" rel="noopener noreferrer">
                  <code>{preview.channelId}</code> <ExternalLinkIcon />
                </a>
              </div>
              <div className={styles.badges}>
                <StatusPill tone={preview.feedOk ? 'live' : 'danger'}>{preview.feedOk ? 'RSS OK' : 'RSS unavailable'}</StatusPill>
                <StatusPill tone={preview.arknightsCount > 0 ? 'live' : 'waiting'}>
                  {preview.arknightsCount} / {preview.totalVideos} Arknights match
                </StatusPill>
                {existingPreview && <StatusPill tone="edited">Already in list</StatusPill>}
              </div>
            </div>
            <div className={styles.previewForm}>
              <label className={styles.labelField}>
                <span>Display label</span>
                <input
                  type="text"
                  maxLength={120}
                  value={previewLabel}
                  onChange={e => setPreviewLabel(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="primary btn-sm"
                disabled={busyId === preview.channelId || !previewLabel.trim()}
                onClick={() => void addPreviewedChannel()}
              >
                {busyId === preview.channelId ? 'Saving…' : existingPreview ? 'Update channel' : 'Add channel'}
              </button>
              <button type="button" className="ghost btn-sm" onClick={() => setPreview(null)}>Dismiss</button>
            </div>
            {preview.videos.length > 0 && (
              <ul className={styles.previewVideos}>
                {preview.videos.slice(0, 5).map(video => (
                  <li key={video.videoId} className={styles.previewVideo}>
                    <StatusPill tone={video.matchesArknights ? 'live' : 'muted'}>
                      {video.matchesArknights ? 'Arknights' : 'Filtered'}
                    </StatusPill>
                    <a href={video.url} target="_blank" rel="noopener noreferrer">
                      {video.title} <ExternalLinkIcon />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className={`panel ${styles.card}`}>
        <div className={styles.head}>
          <div>
            <h3 className="section-title">Monitored channels</h3>
            {counts && (
              <p className="sub">
                {counts.active} active · {counts.paused} paused{counts.removed ? ` · ${counts.removed} removed` : ''}
              </p>
            )}
          </div>
          <button type="button" className="ghost btn-sm" disabled={loading} onClick={() => { setLoading(true); void load(); }}>
            {ADMIN_ICON.refresh} Refresh
          </button>
        </div>

        <div className={styles.filters}>
          <SearchInput
            label="Filter channels"
            placeholder="Filter by channel name or UC… ID"
            value={search}
            onChange={setSearch}
          />
          {(counts?.removed ?? 0) > 0 && (
            <label className="check">
              <input type="checkbox" checked={showRemoved} onChange={e => setShowRemoved(e.target.checked)} />
              Show removed ({counts?.removed})
            </label>
          )}
        </div>

        {error && <p role="alert" className="notice">{error}</p>}

        {loading && !data ? (
          <div className={styles.rows}>{[0, 1, 2, 3].map(i => <Skeleton key={i} height={54} />)}</div>
        ) : visible.length === 0 ? (
          <EmptyState title={search ? 'No matching channels' : 'No monitored channels'}>
            {search ? 'Try a different channel name or ID.' : 'Add a YouTube channel above to monitor its uploads.'}
          </EmptyState>
        ) : (
          <ul className={styles.rows}>
            {visible.map(channel => {
              const rowBusy = busyId === channel.channelId || busyId === `rss:${channel.channelId}`;
              return (
                <li key={channel.channelId} className={styles.row} data-removed={channel.removed || undefined}>
                  <div className={styles.rowInfo}>
                    <div className={styles.rowTitle}>
                      <a href={`https://www.youtube.com/channel/${channel.channelId}`} target="_blank" rel="noopener noreferrer">
                        <strong>{channel.label}</strong> <ExternalLinkIcon />
                      </a>
                      <code className={styles.idCode}>{channel.channelId}</code>
                    </div>
                    <div className={styles.badges}>
                      {channel.removed ? (
                        <StatusPill tone="muted">Removed</StatusPill>
                      ) : channel.enabled ? (
                        <StatusPill tone="live">Active</StatusPill>
                      ) : (
                        <StatusPill tone="waiting">Paused</StatusPill>
                      )}
                      {channel.source === 'admin' ? (
                        <StatusPill tone="edited">Added in Admin</StatusPill>
                      ) : channel.customized ? (
                        <StatusPill tone="edited">Customized</StatusPill>
                      ) : null}
                    </div>
                  </div>
                  <div className={styles.rowActions}>
                    {!channel.removed && (
                      <>
                        <button
                          type="button"
                          className="ghost btn-sm"
                          disabled={rowBusy}
                          onClick={() => void runAction(
                            channel.channelId,
                            {
                              action: 'save',
                              channelId: channel.channelId,
                              label: channel.label,
                              enabled: !channel.enabled,
                              revision: channel.revision,
                            },
                            channel.enabled ? `Paused ${channel.label}` : `Resumed ${channel.label}`,
                            'Could not update channel status',
                          )}
                        >
                          {channel.enabled ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          className="ghost btn-sm"
                          disabled={rowBusy}
                          onClick={() => { setEditing(channel); setEditLabel(channel.label); }}
                        >
                          Edit label
                        </button>
                        <button
                          type="button"
                          className="ghost btn-sm"
                          disabled={rowBusy}
                          onClick={() => void testChannelRss(channel)}
                        >
                          {busyId === `rss:${channel.channelId}` ? 'Checking…' : 'Test RSS'}
                        </button>
                      </>
                    )}
                    {channel.removed ? (
                      <button
                        type="button"
                        className="ghost btn-sm"
                        disabled={rowBusy}
                        onClick={() => void runAction(
                          channel.channelId,
                          { action: 'restore', channelId: channel.channelId, revision: channel.revision },
                          `Restored ${channel.label}`,
                          'Could not restore channel',
                        )}
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ghost btn-sm"
                        disabled={rowBusy}
                        onClick={() => void handleRemove(channel)}
                      >
                        Remove
                      </button>
                    )}
                    {channel.source === 'imported' && channel.customized && (
                      <button
                        type="button"
                        className="ghost btn-sm"
                        disabled={rowBusy}
                        onClick={() => void handleRevert(channel)}
                      >
                        Revert to default
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {editing && (
        <ModalDialog ariaLabel={`Rename ${editing.label}`} className={styles.dialog} onClose={() => setEditing(null)}>
          <h3 className="section-title">Edit channel label</h3>
          <form className={styles.editForm} onSubmit={saveEditLabel}>
            <label className={styles.labelField}>
              <span>Display label</span>
              <input
                type="text"
                required
                maxLength={120}
                value={editLabel}
                onChange={e => setEditLabel(e.target.value)}
              />
            </label>
            {editing.defaultLabel && editing.defaultLabel !== editing.label && (
              <p className="hint">Imported default: {editing.defaultLabel}</p>
            )}
            <div className={styles.dialogActions}>
              <button type="submit" className="primary btn-sm" disabled={busyId === editing.channelId || !editLabel.trim()}>
                {busyId === editing.channelId ? 'Saving…' : 'Save label'}
              </button>
              <button type="button" className="ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        </ModalDialog>
      )}

      {rssModal && (
        <ModalDialog ariaLabel={`RSS feed for ${rssModal.label}`} className={styles.dialog} onClose={() => setRssModal(null)}>
          <div className={styles.head}>
            <div>
              <h3 className="section-title">{rssModal.label}</h3>
              <p className="sub">
                {rssModal.feedOk
                  ? `${rssModal.arknightsCount} of ${rssModal.totalVideos} recent uploads match the Arknights discovery filter.`
                  : 'Could not read this channel’s Atom RSS feed.'}
              </p>
            </div>
            <button type="button" className="ghost btn-sm" onClick={() => setRssModal(null)}>Close</button>
          </div>
          {rssModal.videos.length > 0 ? (
            <ul className={styles.previewVideos}>
              {rssModal.videos.map(video => (
                <li key={video.videoId} className={styles.previewVideo}>
                  <StatusPill tone={video.matchesArknights ? 'live' : 'muted'}>
                    {video.matchesArknights ? 'Arknights' : 'Filtered'}
                  </StatusPill>
                  <a href={video.url} target="_blank" rel="noopener noreferrer">
                    {video.title} <ExternalLinkIcon />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">No recent videos returned by the RSS feed.</p>
          )}
        </ModalDialog>
      )}
    </div>
  );
}
