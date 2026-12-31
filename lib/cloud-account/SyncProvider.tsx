import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CloudDataError, collectCloudData, fingerprint, restoreCloudData, type CloudData, type CloudDataKind } from './data';
import { TERRA_BOOKMARKS_EVENT } from '@/lib/story/terraBookmarks';
import { migrateLegacyBookmarks } from '@/lib/story/readerBookmarks';
import { migrateLocalReplies } from '@/lib/story/storyReplies';
import { STORY_FAVORITES_EVENT } from '@/lib/story/storyFavorites';
import { BOARD_SAVE_EVENT } from '@/lib/tier-list/boardKeys';
import { isResettingBrowserData } from '@/lib/account/resetData';
import { syncDecision, type SyncMarker } from './sync-policy';
import type { AccountProfile } from './profile';
import { ArchiveError, archiveUploadChunks, type ArchiveKind, type PullArchive } from '@/lib/account/pullArchive';
import { archivesForOwner, claimArchives, collectPullArchives, restorePullArchives } from '@/lib/account/pullArchiveStore';
import { SaidError, type Said } from '@/lib/i18n/said';

interface Remote {
  user: { id: string; name: string }; profile: AccountProfile | null; linkedProviders: string[];
  linkedAccounts: { id: string; providerId: string }[];
  syncReviewed: boolean; revision: number; archiveRevision?: number; gameSync: boolean; personalSync?: boolean; historySync?: boolean; archives?: PullArchive[]; paused: boolean; data: CloudData; providers: string[]; updatedAt?: string;
}
const MARKER = 'arkpedia:cloud-sync-v1';
type Status = 'loading' | 'unavailable' | 'signed-out' | 'setup' | 'consent' | 'choice' | 'ready' | 'paused' | 'error';
/** What cloud saving has to say, by kind; the account page words each (components/account). A save
 *  or archive this browser holds can also stop a sync, saying why as its own kind. */
export type SyncKind = CloudDataKind | ArchiveKind | 'sync.retryWait' | 'sync.archiveIdentity' | 'sync.signInForPicture' | 'sync.upToDate' | 'sync.changed' | 'sync.wasPaused'
  | 'sync.accountChanged' | 'sync.archiveBusy' | 'sync.chooseUsername' | 'sync.chooseSync' | 'sync.otherHistory' | 'sync.paused' | 'sync.different' | 'sync.failed'
  | 'sync.changedAgain' | 'sync.pausedElsewhere' | 'sync.changedElsewhere' | 'sync.failedShort' | 'sync.busy' | 'sync.confirmed' | 'sync.erased' | 'sync.enabled'
  | 'sync.removed' | 'sync.updateFailed' | 'sync.finishSetup' | 'sync.pictureFailed' | 'sync.accountChangedSettings';
/** One of cloud saving's own messages; the English stays the Error's text for callers that print it. */
class SyncError extends SaidError<SyncKind> {}

const said = (kind: SyncKind): Said<SyncKind> => ({ kind });
/** What a caught error says: cloud saving's, a save's or an archive's own kind, an Error's text
 *  (a server's), or the fallback. An Error with no text says nothing, as its empty message did. */
function heard(error: unknown, fallback: SyncKind): Said<SyncKind> | null {
  if (error instanceof SyncError || error instanceof CloudDataError || error instanceof ArchiveError) return { kind: error.kind };
  return error instanceof Error ? (error.message ? { text: error.message } : null) : { kind: fallback };
}
/** `message`: what cloud saving last said, or what the server said (as text); null for nothing. */
interface SyncState { status: Status; remote: Remote | null; providers: string[]; message: Said<SyncKind> | null }
interface SyncContext extends SyncState {
  saveAvatar: (avatarId: string | null) => Promise<void>;
  refresh: () => Promise<void>; choose: (source: 'browser' | 'cloud') => Promise<void>;
  reviewChoices: (choices: { personalSync: boolean; historySync: boolean; gameSync: boolean }) => Promise<boolean>;
  consent: (enabled: boolean, category?: 'gameSync' | 'historySync' | 'personalSync') => Promise<void>; erase: () => Promise<void>;
  pause: () => void; resume: () => Promise<void>;
}
const Context = createContext<SyncContext | null>(null);
function readMarker(): SyncMarker | null {
  try { return JSON.parse(localStorage.getItem(MARKER) ?? 'null'); } catch { return null; }
}
function mark(remote: Remote, data: CloudData) {
  localStorage.setItem(MARKER, JSON.stringify({ userId: remote.user.id, revision: remote.revision, fingerprint: fingerprint(data) }));
}
let retryAt = 0;
async function request(method = 'GET', body?: unknown, known?: Remote | null) {
  if (Date.now() < retryAt) throw new SyncError('sync.retryWait', 'Cloud saving is waiting before retrying. Your browser data is unchanged.');
  const archiveHeaders: Record<string, string> = known?.archiveRevision === undefined ? {} : { 'X-Arkpedia-Archive-Owner': known.user.id, 'X-Arkpedia-Archive-Revision': String(known.archiveRevision) };
  const response = await fetch('/api/cloud-account', { method, credentials: 'same-origin', cache: 'no-store',
    headers: { ...archiveHeaders, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (response.status === 429 || response.status >= 500) {
    const delay = Number(response.headers.get('retry-after') || 60);
    retryAt = Date.now() + Math.min(300, Math.max(1, Number.isFinite(delay) ? delay : 60)) * 1000;
  } else retryAt = 0;
  const data = await response.json();
  if (data.archivesUnchanged) {
    if (!known || data.user?.id !== known.user.id || data.archiveRevision !== known.archiveRevision) throw new SyncError('sync.archiveIdentity', 'Archive identity changed. Refresh your account.');
    data.archives = known.archives ?? [];
  }
  return { response, data };
}

const DISABLED: SyncContext = {
  status: 'unavailable', remote: null, providers: [], message: null,
  saveAvatar: async () => { throw new SyncError('sync.signInForPicture', 'Sign in to save a profile picture.'); },
  refresh: async () => {}, choose: async () => {}, reviewChoices: async () => true, consent: async () => {},
  erase: async () => {}, pause: () => {}, resume: async () => {},
};

export function CloudSyncProvider({ children, onRestore }: { children: ReactNode; onRestore: () => void }) {
  if (process.env.ARKPEDIA_CLOUD_ACCOUNTS !== '1') return <Context.Provider value={DISABLED}>{children}</Context.Provider>;
  return <EnabledCloudSyncProvider onRestore={onRestore}>{children}</EnabledCloudSyncProvider>;
}

function EnabledCloudSyncProvider({ children, onRestore }: { children: ReactNode; onRestore: () => void }) {
  const [state, setState] = useState<SyncState>({ status: 'loading', remote: null, providers: [], message: null });
  const busy = useRef(false), paused = useRef(false), stateRef = useRef(state);
  const checkedReader = useRef(false);
  stateRef.current = state;
  const show = useCallback((remote: Remote, status: Status, message: Said<SyncKind> | null) => {
    const next = { remote, status, providers: remote.providers, message };
    stateRef.current = next; setState(next);
  }, []);
  const restore = useCallback((remote: Remote) => {
    restorePullArchives(remote.historySync ? remote.archives ?? [] : []);
    restoreCloudData(remote.data, remote.gameSync, localStorage, remote.personalSync ?? true);
    mark(remote, collectCloudData(localStorage, remote.gameSync, remote.personalSync ?? true));
    show(remote, 'ready', said('sync.upToDate')); onRestore();
  }, [onRestore, show]);
  const upload = useCallback(async (remote: Remote, local: CloudData) => {
    const sent = await request('PUT', { owner: remote.user.id, revision: remote.revision, endfieldBoards: true, boardLibrary: true, endfieldLoadouts: true, endfieldMaterials: true, readerBookmarks: true, storyReader: true, data: local });
    if (isResettingBrowserData() || paused.current) return;
    if (sent.response.status === 409) { show(remote, 'choice', said('sync.changed')); return; }
    if (!sent.response.ok) throw new Error(sent.data.error);
    const saved = { ...remote, ...sent.data, updatedAt: new Date().toISOString() };
    mark(saved, local); show(saved, 'ready', said('sync.upToDate'));
  }, [show]);
  const syncArchives = useCallback(async (initial: Remote): Promise<Remote> => {
    if (!initial.syncReviewed || !initial.historySync || initial.paused || !initial.profile) return initial;
    const local = archivesForOwner(collectPullArchives(localStorage), initial.user.id);
    const chunks = archiveUploadChunks(local, initial.archives ?? []);
    let remote = initial;
    for (const archives of chunks) {
      let finished = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (paused.current || isResettingBrowserData()) throw new SyncError('sync.wasPaused', 'Cloud saving was paused.');
        if (!remote.historySync || remote.paused) return remote;
        const result = await request('POST', { owner: remote.user.id, revision: remote.revision, archives });
        if (result.response.status === 409) {
          const latest = await request('GET', undefined, remote);
          if (!latest.response.ok || latest.data.user.id !== initial.user.id) throw new SyncError('sync.accountChanged', 'Your signed-in account changed. Reopen your account.');
          remote = latest.data; continue;
        }
        if (!result.response.ok) throw new Error(result.data.error);
        remote = { ...remote, ...result.data }; finished = true; break;
      }
      if (!finished) throw new SyncError('sync.archiveBusy', 'Another device is updating your archive. Retry sync; existing pulls are safe.');
    }
    restorePullArchives(remote.archives ?? []);
    claimArchives([...local, ...remote.archives ?? []], initial.user.id);
    const marker = readMarker();
    // Archive-only writes do not create a conflict with this browser's personal edits.
    if (marker?.userId === initial.user.id && marker.revision === initial.revision && fingerprint(initial.data) === fingerprint(remote.data)) {
      localStorage.setItem(MARKER, JSON.stringify({ ...marker, revision: remote.revision }));
    }
    return remote;
  }, []);
  const refresh = useCallback(async () => {
    if (busy.current || paused.current || isResettingBrowserData()) return;
    busy.current = true;
    try {
      const { response, data } = await request('GET', undefined, stateRef.current.remote);
      if (paused.current || isResettingBrowserData()) return;
      if (response.status === 401) { setState({ status: 'signed-out', remote: null, providers: data.providers ?? [], message: null }); return; }
      if (response.status === 503) { setState(s => ({ ...s, status: s.remote ? 'error' : 'unavailable', message: data.error ? { text: data.error } : null })); return; }
      if (!response.ok) throw new Error(data.error);
      const received = data as Remote, previous = readMarker();
      if (!received.profile) { show(received, 'setup', said('sync.chooseUsername')); return; }
      if (!received.syncReviewed) { show(received, 'consent', said('sync.chooseSync')); return; }
      // A first sign-in can precede opening a chapter. Run the same
      // local migrations once, before comparing personal snapshots.
      if (!checkedReader.current && !received.paused && received.personalSync) {
        checkedReader.current = true;
        migrateLegacyBookmarks();
        migrateLocalReplies();
      }
      const browserArchives = collectPullArchives(localStorage);
      if (previous && previous.userId !== received.user.id && browserArchives.length && received.profile && !received.paused) {
        claimArchives(browserArchives, previous.userId);
        show(received, 'choice', said('sync.otherHistory')); return;
      }
      const remote = await syncArchives(received);
      if (!remote.profile) { show(remote, 'setup', said('sync.chooseUsername')); return; }
      const local = collectCloudData(localStorage, remote.gameSync, remote.personalSync ?? true);
      const decision = syncDecision(remote, local, readMarker());
      if (decision === 'paused') { show(remote, 'paused', said('sync.paused')); return; }
      if (decision === 'choice') { show(remote, 'choice', said('sync.different')); return; }
      if (decision === 'restore') { restore(remote); return; }
      if (decision === 'upload') { await upload(remote, local); return; }
      mark(remote, local); show(remote, 'ready', said('sync.upToDate'));
    } catch (error) { setState(s => ({ ...s, status: 'error', message: heard(error, 'sync.failed') })); }
    finally { busy.current = false; }
  }, [restore, show, upload, syncArchives]);

  useEffect(() => {
    void refresh();
    const tick = () => { if (document.visibilityState === 'visible' && ['ready', 'error', 'paused'].includes(stateRef.current.status)) void refresh(); };
    const timer = setInterval(tick, 15000);
    // A named save asks for one sync even when the reader closes the editor.
    // Normal edits continue to use the existing cadence. Never start another
    // sync while an earlier request is in progress or saving is disabled.
    let pending: number | undefined;
    const saveLibrary = () => {
      window.clearTimeout(pending);
      const { status, remote } = stateRef.current;
      if (status !== 'ready' || !remote?.personalSync || paused.current) return;
      if (busy.current) pending = window.setTimeout(saveLibrary, 500);
      else void refresh();
    };
    // Group quick additions and removals. Position changes from advancing
    // a line still use the ordinary timer, never a request per dialogue.
    const bookmark = () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(saveLibrary, 450);
    };
    window.addEventListener(STORY_FAVORITES_EVENT, bookmark);
    window.addEventListener(TERRA_BOOKMARKS_EVENT, bookmark);
    window.addEventListener(BOARD_SAVE_EVENT, saveLibrary);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.clearTimeout(pending);
      window.removeEventListener(STORY_FAVORITES_EVENT, bookmark);
      window.removeEventListener(TERRA_BOOKMARKS_EVENT, bookmark);
      window.removeEventListener(BOARD_SAVE_EVENT, saveLibrary);
      window.removeEventListener('focus', tick);
    };
  }, [refresh]);

  async function choose(source: 'browser' | 'cloud') {
    if (busy.current || paused.current) return;
    busy.current = true;
    try {
      const { response, data } = await request('GET', undefined, stateRef.current.remote);
      if (!response.ok) throw new Error(data.error);
      let remote = data as Remote;
      if (remote.user.id !== stateRef.current.remote?.user.id || remote.revision !== stateRef.current.remote?.revision) {
        show(remote, 'choice', said('sync.changedAgain')); return;
      }
      if (!remote.profile) { show(remote, 'setup', said('sync.chooseUsername')); return; }
      if (!remote.syncReviewed) { show(remote, 'consent', said('sync.chooseSync')); return; }
      const previous = readMarker();
      if (previous && previous.userId !== remote.user.id && source === 'browser') claimArchives(collectPullArchives(localStorage), remote.user.id, true);
      const chosen = remote;
      remote = await syncArchives(remote);
      if (remote.paused && !chosen.paused) { show(remote, 'paused', said('sync.pausedElsewhere')); return; }
      if (fingerprint(remote.data) !== fingerprint(chosen.data) || remote.personalSync !== chosen.personalSync || remote.gameSync !== chosen.gameSync || remote.historySync !== chosen.historySync) {
        show(remote, 'choice', said('sync.changedElsewhere')); return;
      }
      if (source === 'cloud') restore(remote);
      else await upload(remote, collectCloudData(localStorage, remote.gameSync, remote.personalSync ?? true));
    } catch (error) { setState(s => ({ ...s, status: 'error', message: heard(error, 'sync.failedShort') })); }
    finally { busy.current = false; }
  }

  async function reviewChoices(choices: { personalSync: boolean; historySync: boolean; gameSync: boolean }) {
    const remote = stateRef.current.remote;
    if (busy.current || !remote || paused.current) throw new SyncError('sync.busy', 'Sync is busy. Try again in a moment.');
    busy.current = true;
    try {
      const result = await request('PATCH', { owner: remote.user.id, revision: remote.revision, savingVersion: 2, syncReviewed: true, ...choices });
      if (!result.response.ok) {
        if (result.response.status === 409) { busy.current = false; await refresh(); }
        throw new Error(result.data.error);
      }
      const previous = readMarker();
      const saved = { ...remote, ...result.data };
      // Consent increments the revision without uploading data. A genuinely new
      // empty save can now receive this browser's selected data. Never bypass an
      // existing owner's conflict or claim that the local data is already saved.
      if (remote.revision === 0 && Object.keys(remote.data).length === 0 && (!previous || previous.userId === remote.user.id)) mark(saved, remote.data);
      show(saved, result.data.paused ? 'paused' : 'ready', said('sync.confirmed'));
    } finally { busy.current = false; }
    await refresh();
    return stateRef.current.status !== 'choice' && stateRef.current.status !== 'error';
  }

  async function mutate(method: 'PATCH' | 'DELETE', enabled?: boolean, category = 'gameSync') {
    const current = stateRef.current;
    if (busy.current || !current.remote || paused.current) throw new SyncError('sync.busy', 'Sync is busy. Try again in a moment.');
    busy.current = true;
    try {
      const result = await request(method, { owner: current.remote.user.id, revision: current.remote.revision, savingVersion: 2, ...(method === 'PATCH' ? { [category]: enabled } : {}) });
      if (!result.response.ok) throw new Error(result.data.error);
      const remote = { ...current.remote, ...result.data } as Remote;
      if (method === 'DELETE') show(remote, 'paused', said('sync.erased'));
      else { mark(remote, remote.data); show(remote, remote.paused ? 'paused' : 'ready', said(enabled ? 'sync.enabled' : 'sync.removed')); }
    } catch (error) { setState(s => ({ ...s, status: 'error', message: heard(error, 'sync.updateFailed') })); throw error; }
    finally { busy.current = false; }
    if (method === 'PATCH') await refresh();
  }
  async function saveAvatar(avatarId: string | null) {
    const owner = stateRef.current.remote?.user.id;
    if (!owner || !stateRef.current.remote?.profile) throw new SyncError('sync.finishSetup', 'Finish account setup before choosing a picture.');
    const response = await fetch('/api/account-profile', { method: 'PATCH', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner, avatarId }) });
    const result = await response.json();
    if (!response.ok) throw result.error != null ? new Error(result.error) : new SyncError('sync.pictureFailed', 'Your picture could not be saved. Try again.');
    const current = stateRef.current;
    if (current.remote?.user.id !== owner) throw new SyncError('sync.accountChangedSettings', 'Your signed-in account changed. Reopen account settings.');
    show({ ...current.remote, profile: result.profile }, current.status, current.message);
  }
  // Retain the previous owner so another account cannot silently inherit these saves.
  function pause() { paused.current = true; }
  async function resume() { paused.current = false; await refresh(); }
  return <Context.Provider value={{ ...state, saveAvatar, refresh, choose, reviewChoices, consent: (enabled, category) => mutate('PATCH', enabled, category), erase: () => mutate('DELETE'), pause, resume }}>{children}</Context.Provider>;
}

export function useCloudSync() {
  const context = useContext(Context);
  if (!context) throw new Error('Cloud sync provider is missing.');
  return context;
}
