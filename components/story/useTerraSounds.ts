import { createContext, useCallback, useContext, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { useRouter } from 'next/router';
import { leavesPage } from '@/lib/hooks/useQueryState';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { terraSoundLevel, terraTexture, type TerraSound } from '@/lib/story/terraSound';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';

const key = 'arkpedia:terra:sound';
type Session = { context: AudioContext; level: number; failed: () => void };
export const TerraSounds = createContext<ReturnType<typeof useTerraSounds> | null>(null);

export function useTerraSounds(motion: boolean) {
  const { events } = useRouter();
  const { ready, volume, isPlaying, starting, buffering } = useMusicPlayer();
  const story = useSiteSetting('storyAudio');
  const [enabled, setEnabled] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [stored, setStored] = useState<number>();
  const audio = useRef<Session | null>(null);
  const close = useCallback(() => {
    const context = audio.current?.context;
    audio.current = null;
    if (!context) return;
    context.onstatechange = null;
    void context.close().catch(() => {});
  }, []);
  useClientLayoutEffect(() => {
    const read = () => {
      try {
        setEnabled(localStorage.getItem(key) === '1');
        // The player restores its volume only when its engine loads.
        const value = Number(localStorage.getItem('musicVolume') ?? 50);
        if (value >= 0 && value <= 100) setStored(value);
      } catch { /* The checkbox still works for this visit. */ }
    };
    read();
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key === key || event.key === 'musicVolume') read();
    };
    const leave = (url: string) => { if (leavesPage(location.pathname, url)) close(); };
    const hide = () => { if (document.hidden) close(); };
    events.on('routeChangeStart', leave);
    window.addEventListener('storage', changed);
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', hide);
    return () => {
      events.off('routeChangeStart', leave);
      window.removeEventListener('storage', changed);
      window.removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', hide);
      close();
    };
  }, [close, events]);

  const { level, reason } = terraSoundLevel(ready ? volume : stored ?? volume, isPlaying || starting || buffering, story);
  const activate = useCallback(() => {
    if (!motion || !level || document.hidden) return;
    try {
      const context = audio.current?.context ?? new AudioContext();
      const failed = () => { if (audio.current?.context === context) setBlocked(true); };
      audio.current ??= { context, level, failed };
      const update = () => setBlocked(context.state !== 'running');
      context.onstatechange = update;
      update();
      // Never queue a sound in a pending context. Only an animation
      // that actually paints while running can create a source.
      if (context.state !== 'running') void context.resume().catch(failed);
    } catch { setBlocked(true); }
  }, [motion, level]);
  useClientLayoutEffect(() => {
    if (!enabled || !motion || !level) close();
    else if (audio.current) audio.current.level = level;
    // A client-side visit may still carry the gesture that opened Terra.
    else if (navigator.userActivation?.isActive) activate();
  }, [enabled, motion, level, close, activate]);

  return useMemo(() => ({
    audio, enabled,
    reason: enabled && motion ? reason ?? (blocked ? 'terra.soundBlocked' as const : null) : null,
    gesture(event: SyntheticEvent) {
      if (enabled && event.isTrusted && audio.current?.context.state !== 'running') activate();
    },
    toggle(event: SyntheticEvent) {
      if (!enabled && event.isTrusted) activate();
      setEnabled(!enabled);
      try { localStorage.setItem(key, enabled ? '0' : '1'); } catch { /* Keep it in memory. */ }
    },
  }), [activate, blocked, enabled, motion, reason]);
}

// Each visual clock gets one opportunity to start. An opt-in, unmute or
// late browser unlock cannot resurrect an animation already in progress.
export function useTerraCue(kind: TerraSound, active: boolean) {
  const audio = useContext(TerraSounds)?.audio;
  const draw = useRef<((phase: number | null, returning?: number) => void) | null>(null);
  useClientLayoutEffect(() => {
    const session = audio?.current;
    if (!active || !session) return;
    const { context } = session;
    let voice: ReturnType<typeof terraTexture> | undefined;
    const stop = () => {
      draw.current = null;
      voice?.stop();
      voice = undefined;
    };
    draw.current = (phase, returning = 0) => {
      if (audio.current !== session || context.state !== 'running' || document.hidden ||
        document.querySelector('dialog[open], [aria-modal="true"]') || phase === null) {
        stop();
        return;
      }
      try {
        voice ??= terraTexture(context, kind);
        voice.frame(phase, returning, session.level);
      } catch { session.failed(); stop(); }
    };
    return stop;
  }, [audio, kind, active]);
  return draw;
}
