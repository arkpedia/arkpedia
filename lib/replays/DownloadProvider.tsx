import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { isResettingBrowserData } from '@/lib/account/resetData';
import type { ReplayImport } from './import';
import type { SyncProgress, ReplayIssue } from './queue';

type Phase = 'idle' | 'running' | 'pausing' | 'paused' | 'complete' | 'error';
interface State {
  info: ReplayImport['info'] | null;
  ready: boolean; phase: Phase; visible: boolean; cloud: boolean; selected: string;
  message: string; count: number; issues: ReplayIssue[]; progress: SyncProgress | null;
}
const INITIAL: State = {
  info: null, ready: false, phase: 'idle', visible: false, cloud: false, selected: '',
  message: '', count: 0, issues: [], progress: null,
};
const PAUSED = 'Paused. Completed auto-deploys are saved.';
const STORAGE_ERROR = 'This browser could not open auto-deploy storage.';
const ACCOUNT_CHANGED = 'Your Arkpedia account changed. Downloads paused.';
const SAVING_CHANGED = 'Account saving changed. Downloads paused.';

interface Downloads extends State {
  running: boolean; eligible: boolean; install: (value: ReplayImport | null) => void;
  setCloud: (value: boolean) => void; setSelected: (value: string) => void;
  run: (options?: { afterImport?: boolean }) => Promise<void>; pause: () => void; dismiss: () => void;
}
const Context = createContext<Downloads>({
  ...INITIAL, running: false, eligible: false, install: () => {}, setCloud: () => {},
  setSelected: () => {}, run: async () => {}, pause: () => {}, dismiss: () => {},
});
export const useReplayDownloads = () => useContext(Context);
export function ReplayDownloadProvider({ children }: { children: ReactNode }) {
  if (process.env.ARKPEDIA_CLOUD_ACCOUNTS !== '1') return <>{children}</>;
  return <EnabledDownloads>{children}</EnabledDownloads>;
}

function canSave({ status, remote }: ReturnType<typeof useCloudSync>) {
  return status === 'ready' && !!remote?.syncReviewed && remote.gameSync && !remote.paused;
}

/** One tab-memory continuation survives dialogs/routes. Never persist its capability. */
function EnabledDownloads({ children }: { children: ReactNode }) {
  const sync = useCloudSync(), latest = useRef(sync);
  latest.current = sync;
  const [state, setState] = useState<State>(INITIAL), current = useRef(state);
  const source = useRef<ReplayImport | null>(null), generation = useRef(0), mounted = useRef(true);
  const active = useRef<{ controller: AbortController; owner: string | null } | null>(null);
  const eligible = canSave(sync);
  const update = useCallback((patch: Partial<State>) => {
    current.current = { ...current.current, ...patch };
    if (mounted.current) setState(current.current);
  }, []);
  const recount = useCallback(async (imported: ReplayImport, version: number, finished = false) => {
    try {
      const count = await imported.count();
      if (generation.current === version) update({ count });
    } catch {
      if (generation.current === version) update({ message: STORAGE_ERROR, ...(finished && { phase: 'error' }) });
    }
  }, [update]);
  const retire = useCallback((message: string) => {
    generation.current++;
    source.current = null;
    active.current?.controller.abort(message);
    update({ ready: false, cloud: false, phase: active.current ? 'pausing' : 'paused', message });
  }, [update]);
  const install = useCallback((value: ReplayImport | null) => {
    active.current?.controller.abort('A new game import replaced this session.');
    const version = ++generation.current;
    source.current = value;
    // Importing preserves the reader's explicit saving choice.
    update({ ...INITIAL, cloud: current.current.cloud, info: value?.info ?? null, ready: !!value });
    if (value) void recount(value, version);
  }, [recount, update]);

  useEffect(() => {
    mounted.current = true;
    const stop = () => retire('Import your game account again to resume. Completed auto-deploys are saved.');
    const changed = (event: StorageEvent) => {
      if (event.key === 'arkpedia:replays-stop' || event.key === null) stop();
    };
    window.addEventListener('pagehide', stop);
    window.addEventListener('storage', changed);
    window.addEventListener('arkpedia:replays-stop', stop);
    window.addEventListener('arkpedia:reset-data', stop);
    return () => {
      mounted.current = false;
      source.current = null;
      active.current?.controller.abort();
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('storage', changed);
      window.removeEventListener('arkpedia:replays-stop', stop);
      window.removeEventListener('arkpedia:reset-data', stop);
    };
  }, [retire]);
  const previousOwner = useRef(sync.remote?.user.id ?? null);
  useEffect(() => {
    const owner = sync.remote?.user.id ?? null;
    if (previousOwner.current !== owner) {
      previousOwner.current = owner;
      if (source.current) retire('Your Arkpedia account changed. Import your game account again to resume.');
    }
    if (!eligible) {
      if (current.current.cloud) update({ cloud: false });
      if (active.current?.owner) {
        update({ phase: 'pausing' });
        active.current.controller.abort(SAVING_CHANGED);
      }
    }
  }, [eligible, sync.remote?.user.id, retire, update]);

  const run = useCallback(async (options?: { afterImport?: boolean }) => {
    // Manual downloads remain available locally without an Arkpedia account.
    const cloud = current.current.cloud && canSave(latest.current);
    if (options?.afterImport && !cloud) return;
    const imported = source.current;
    if (!imported || active.current || isResettingBrowserData()) return;
    const version = generation.current, selected = current.current.selected.trim();
    if (selected && !imported.hasStage(selected)) {
      update({ message: 'Choose a stage ID with a saved auto-deploy, for example main_00-01.' });
      return;
    }
    if (!navigator.locks) {
      update({ message: 'This browser cannot coordinate imports across tabs. Use a current browser to sync auto-deploys.' });
      return;
    }
    let retryAt: number;
    try { retryAt = Number(localStorage.getItem(imported.cooldownKey)) || 0; }
    catch { update({ message: 'This browser could not read the download cooldown.' }); return; }
    if (Date.now() < retryAt) {
      update({ message: `Please wait ${Math.ceil((retryAt - Date.now()) / 1000)} seconds before resuming.` });
      return;
    }
    const account = latest.current.remote?.user.id ?? null, owner = cloud ? account : null;
    const job = { controller: new AbortController(), owner };
    const { signal } = job.controller;
    active.current = job;
    update({ phase: 'running', visible: true, message: 'Preparing auto-deploys…', issues: [], progress: null });
    try {
      const result = await imported.run({
        signal, owner, forceStage: selected || undefined,
        waiting: position => {
          if (generation.current !== version) return;
          update({ message: position ? `Waiting for a shared download slot (${position} in queue)… You can keep browsing.`
            : 'Waiting for a shared download slot… You can keep browsing.' });
        },
        check: () => {
          if (generation.current !== version || isResettingBrowserData()) throw new DOMException('Paused', 'AbortError');
          if ((latest.current.remote?.user.id ?? null) !== account) throw new Error(ACCOUNT_CHANGED);
          if (owner && !canSave(latest.current)) throw new Error(SAVING_CHANGED);
        },
        progress: progress => {
          if (generation.current === version) update({ message: progress.message, issues: progress.skipped, progress });
        },
      });
      if (generation.current === version) update({ phase: result.remaining ? 'paused' : result.skipped.length ? 'error' : 'complete' });
    } catch (error) {
      if (generation.current !== version) return;
      if (imported.needsLogin(error)) { source.current = null; update({ ready: false }); }
      if (signal.aborted) {
        update({ phase: 'paused', message: typeof signal.reason === 'string' ? signal.reason : PAUSED });
      } else {
        update({ phase: 'error', message: error instanceof Error ? error.message : 'Auto-deploy sync stopped.' });
        try { localStorage.setItem(imported.cooldownKey, String(Date.now() + imported.retrySeconds(error) * 1000)); }
        catch { /* The reported failure still stops the queue. */ }
      }
    } finally {
      if (active.current === job) {
        active.current = null;
        if (current.current.phase === 'pausing') update({ phase: 'paused' });
      }
      if (generation.current === version) await recount(imported, version, true);
    }
  }, [recount, update]);
  return <Context.Provider value={{
    ...state, eligible, running: state.phase === 'running' || state.phase === 'pausing', install, run,
    pause: () => {
      if (!active.current) return;
      update({ phase: 'pausing' });
      active.current.controller.abort(PAUSED);
    },
    setCloud: value => { if (!active.current) update({ cloud: value && eligible }); },
    setSelected: value => { if (!active.current) update({ selected: value }); },
    dismiss: () => { if (!active.current) update({ visible: false }); },
  }}>{children}</Context.Provider>;
}
