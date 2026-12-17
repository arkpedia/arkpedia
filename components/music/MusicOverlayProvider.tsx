import dynamic from 'next/dynamic';
import { createContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMusicPlayback, useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { isOverlayKey, type OverlayKeys } from '@/lib/music/overlayProtocol';
import { needsUpdate, overlayRequest, type Snapshot } from '@/lib/music/musicOverlay';
import { isStoredTrackId } from '@/lib/music/trackId';

const MusicOverlaySetup = dynamic(() => import('./MusicOverlaySetup'), { ssr: false });
const STORAGE = 'arkpedia:music-overlay:v1';
type Status = 'ready' | 'sharing' | 'retrying' | 'expired' | 'error';
export type OverlayControl = {
  keys: OverlayKeys | null;
  status: Status;
  busy: boolean;
  toggle: () => void;
  revoke: () => void;
};

export const OverlayContext = createContext<{ active: boolean; openSetup: () => void } | null>(null);

function storedKeys(): OverlayKeys | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE) || 'null');
    return isOverlayKey(value?.writer) && isOverlayKey(value?.reader) ? value : null;
  } catch { return null; }
}

function clearOverlay(writer: string) {
  return overlayRequest({ action: 'update', writer, state: null, sentAt: Date.now() }, true);
}

/** Persist the reusable keys, never permission to broadcast. An explicit start
 * takes over from any other tab, and the global player survives route changes. */
export default function MusicOverlayProvider({ children }: { children: ReactNode }) {
  // Load the setup only on request, then keep its mode and layout between visits.
  const [setup, setSetup] = useState<'unused' | 'open' | 'closed'>('unused');
  const [keys, setKeys] = useState<OverlayKeys | null>(null);
  const [status, setStatus] = useState<Status>('ready');
  const [busy, setBusy] = useState(false);
  const active = status === 'sharing' || status === 'retrying';

  useEffect(() => {
    function refresh() {
      setKeys(storedKeys());
      setStatus('ready');
    }
    function changed(event: StorageEvent) {
      if (!event.key || event.key === STORAGE) refresh();
    }
    refresh();
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  function forget(reason: Status) {
    setKeys(null);
    setStatus(reason);
    try { localStorage.removeItem(STORAGE); } catch { /* Private browsing. */ }
  }

  async function change(revoke: boolean) {
    setBusy(true);
    setStatus('ready');
    try {
      if (keys && (active || revoke)) {
        const response = await (revoke ? overlayRequest({ action: 'stop', writer: keys.writer }) : clearOverlay(keys.writer));
        if (response.status === 404 || (response.ok && revoke)) forget('ready');
        else if (!response.ok) setStatus('error');
        return;
      }
      let pair = keys;
      if (!pair) {
        const response = await overlayRequest({ action: 'start' });
        if (!response.ok) throw new Error();
        pair = await response.json() as OverlayKeys;
        if (!isOverlayKey(pair.reader) || !isOverlayKey(pair.writer)) throw new Error();
        setKeys(pair);
      }
      // Even the same keys must dispatch a storage event to previous senders.
      try { localStorage.setItem(STORAGE, JSON.stringify({ ...pair, started: Date.now() })); } catch { /* This tab only. */ }
      setStatus('sharing');
    } catch { setStatus('error'); }
    finally { setBusy(false); }
  }

  return <OverlayContext.Provider value={{ active, openSetup: () => setSetup('open') }}>
    {children}
    {setup !== 'unused' && <MusicOverlaySetup open={setup === 'open'} onClose={() => setSetup('closed')}
      keys={keys} status={status} busy={busy} toggle={() => void change(false)} revoke={() => void change(true)} />}
    {active && keys && <Publisher writer={keys.writer} report={result => result === 'expired' ? forget(result) : setStatus(result)} />}
  </OverlayContext.Provider>;
}

function Publisher({ writer, report }: { writer: string; report: (result: Status) => void }) {
  const { videoId, isPlaying } = useMusicPlayer();
  const { currentTime, duration, seeking } = useMusicPlayback();
  const last = useRef<Snapshot | undefined>(undefined);
  const pending = useRef(false);
  const [tick, advance] = useState(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const timer = window.setInterval(() => advance(n => n + 1), 5000);
    const hide = () => { void clearOverlay(writer).catch(() => {}); last.current = undefined; };
    window.addEventListener('pagehide', hide);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      window.removeEventListener('pagehide', hide);
    };
  }, [writer]);

  useEffect(() => {
    if (pending.current || seeking) return;
    const snapshot: Snapshot = {
      sentAt: Date.now(),
      state: isPlaying && isStoredTrackId(videoId)
        ? { id: videoId, playing: true, position: currentTime, duration } : null,
    };
    if (!needsUpdate(last.current, snapshot)) return;
    pending.current = true;
    last.current = snapshot;
    void overlayRequest({ action: 'update', writer, ...snapshot }).then(response => {
      if (!mounted.current) return;
      if (response.status === 404) return report('expired');
      if (!response.ok) throw response.status;
      report('sharing');
    }).catch(status => {
      if (!mounted.current) return;
      report('retrying');
      last.current = undefined;
      return new Promise(resolve => setTimeout(resolve, status === 429 ? 60_000 : 5000));
    }).finally(() => {
      pending.current = false;
      if (mounted.current) advance(n => n + 1);
    });
  }, [writer, currentTime, duration, seeking, videoId, isPlaying, report, tick]);
  return null;
}
