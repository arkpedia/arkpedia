import { reducedMotion } from '@/lib/ui/reducedMotion';
import { subscribeReducedMotion } from '@/lib/settings/useReducedMotion';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { useRouter } from 'next/router';
import { siteServerNow } from '@/lib/time/siteServer';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { usePrivacyChoice } from '@/lib/privacy/preferences';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { MAIN_AUDIO_START } from '@/lib/music/pageMusic';
import { EventEntranceContext, EventEntranceLandingContext, EventReplayContext } from '@/lib/events/eventEntranceContext';
import { entranceAsset, entranceForUrl, type EventEntrance } from '@/lib/events/eventEntrance';
import { entranceCues, fetchEntranceSound, playEntranceSound, stopEntranceSound, type EntranceAudio, type EntranceScene, type EntranceSound } from '@/lib/events/entranceSound';
import type { GameUiPlayer } from '@/lib/events/gameUiPlayer';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ENTRANCE_TEXT } from './entranceStrings';
import { fetchGameUiSpineAssets, type GameUiSpineText } from '@/lib/events/gameUiSpineAssets';

type Prepared = {
  scene: EntranceScene;
  textures: Blob[];
  cues: EntranceSound[];
  sound: Promise<ArrayBuffer[] | null> | null;
  spine?: GameUiSpineText[];
  url: string;
};
type Session = { id: number; entry: EventEntrance; pathname: string; trigger?: HTMLElement };
type Phase = 'black' | 'playing' | 'docking' | 'fading';
const BLACK_MS = 160, DOCK_MS = 560, FADE_MS = 180, LOAD_BUDGET_MS = 1800;
// How long a press on an event link stays tied to the route it asked for. The route's own
// pathname and the clear on every route start already tie the two; this only lets go of a
// press whose navigation never came. It was 500 ms, which a busy page overruns between the
// press and the route starting (0.5 to 1 s measured on a loaded machine): the reader then
// got the event with no entrance.
const INTENT_MS = 4000;

export default function EventEntranceProvider({ children }: { children: ReactNode }) {
  const text = useSiteText(ENTRANCE_TEXT);
  const router = useRouter();
  const enabled = useSiteSetting('eventMusic'), consent = usePrivacyChoice('externalMedia');
  const { isPlaying, starting, buffering, volume, pauseForEvent } = useMusicPlayer();
  const audioAllowed = enabled && consent && !isPlaying && !starting && !buffering && volume > 0;
  const preferences = useRef({ audioAllowed, volume, eventAudioEnabled: enabled && consent }); preferences.current = { audioAllowed, volume, eventAudioEnabled: enabled && consent };
  const [session, setSession] = useState<Session | null>(null), [phase, setPhase] = useState<Phase>('black'), [holding, setHolding] = useState(false);
  const [lobbySessionId, setLobbySessionId] = useState<number | null>(null);
  const [landing, setLanding] = useState<EventEntrance | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const lastVisit = useRef('');
  const lastVariants = useRef(new Map<string, string>());
  const pending = useRef<{ pathname: string; entry: EventEntrance } | null>(null);
  const [target, setTarget] = useState<CSSProperties>({});
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const serial = useRef(0), intent = useRef<{ pathname: string; at: number; entry: EventEntrance } | null>(null);
  const active = useRef<Session | null>(null); active.current = session;
  const control = useRef<{ stop: () => void } | null>(null);
  const cache = useRef<{ url: string; abort: AbortController; promise: Promise<Prepared> } | null>(null);
  const sound = useRef<EntranceAudio | null>(null);

  const stopSound = useCallback(() => {
    if (sound.current) stopEntranceSound(sound.current);
  }, []);
  const finish = useCallback((cancelSound = true) => {
    control.current?.stop(); control.current = null;
    if (cancelSound) stopSound();
    active.current = null; setHolding(false); setSession(null);
  }, [stopSound]);

  const prepare = useCallback((entry: EventEntrance): Promise<Prepared> => {
    const url = new URL(entranceAsset(entry, 'scene.json'), window.location.origin).href;
    if (cache.current?.url === url) return cache.current.promise;
    cache.current?.abort.abort();
    const abort = new AbortController();
    const promise = (async () => {
      const response = await fetchAsset(url, { signal: abort.signal });
      if (!response.ok) throw new Error('Entrance unavailable');
      const scene: EntranceScene = await response.json();
      if (scene.schemaVersion !== 1) throw new Error('Unsupported entrance scene');
      const base = new URL('.', url);
      const cues = entranceCues(scene);
      const soundBytes = preferences.current.audioAllowed && cues.length ? fetchEntranceSound(cues, base, abort.signal) : null;
      const [textures, spine] = await Promise.all([
        Promise.all(scene.textures.map(async t => {
          const r = await fetchAsset(new URL(t.file, base).href, { signal: abort.signal });
          if (!r.ok) throw new Error('Entrance artwork unavailable');
          return r.blob();
        })),
        scene.spineGraphics?.length ? fetchGameUiSpineAssets(scene.spineGraphics, base, abort.signal) : undefined,
      ]);
      return { scene, textures, cues, sound: soundBytes, spine, url };
    })();
    cache.current = { url, abort, promise };
    void promise.catch(() => { if (cache.current?.promise === promise) cache.current = null; });
    return promise;
  }, []);

  useEffect(() => {
    if (!audioAllowed) stopSound();
    if (sound.current) sound.current.gain.gain.value = Math.min(volume, 15) / 100;
  }, [audioAllowed, volume, stopSound]);

  useEffect(() => {
    if (!failed) return;
    const timeout = setTimeout(() => setFailed(null), 5000);
    return () => clearTimeout(timeout);
  }, [failed]);

  const activateAudio = useCallback(() => {
    if (preferences.current.eventAudioEnabled) {
      pauseForEvent();
      try {
        stopSound();
        if (!sound.current || sound.current.context.state === 'closed') {
          const context = new AudioContext(), gain = context.createGain(); gain.connect(context.destination);
          sound.current = { context, gain, sources: new Set() };
        }
        // Resume inside the real click/keyboard activation, before async routing.
        void sound.current.context.resume().catch(() => {});
      } catch { /* Silent animation when native audio is unavailable. */ }
    }
  }, [pauseForEvent, stopSound]);
  const land = useCallback((entry: EventEntrance | null) => {
    setFailed(null);
    setLanding(entry);
    if (entry?.variant !== undefined) {
      lastVariants.current.set(entry.id, entry.variant);
      try { sessionStorage.setItem('arkpedia:event-entrance:' + entry.id, entry.variant); }
      catch { /* In-memory rotation when storage is unavailable. */ }
    }
  }, []);
  const open = useCallback((entry: EventEntrance, pathname: string, trigger?: HTMLElement) => {
    finish(false); setTarget({}); setPhase('black'); setHolding(true);
    const nextSession = { id: ++serial.current, entry, pathname, trigger };
    active.current = nextSession; setSession(nextSession);
  }, [finish]);
  const replayControls = useMemo(() => ({
    failed,
    warm(entry: EventEntrance) {
      if (!active.current) void prepare(entry).catch(() => {});
    },
    replay(entry: EventEntrance, trigger: HTMLElement) {
      if (active.current) return;
      // The user requested playback, including when automatic entrances are disabled.
      activateAudio();
      land(entry);
      open(entry, location.pathname, trigger);
    },
  }), [activateAudio, failed, land, open, prepare]);

  useEffect(() => {
    let warmTimer: ReturnType<typeof setTimeout> | undefined;
    const pick = (href: string) => entranceForUrl(href, location.origin, siteServerNow(), Date.now(), id => {
      try { return sessionStorage.getItem('arkpedia:event-entrance:' + id) ?? lastVariants.current.get(id) ?? null; }
      catch { return lastVariants.current.get(id) ?? null; }
    });
    const arrive = (href: string) => {
      const pathname = new URL(href, location.origin).pathname;
      if (lastVisit.current === pathname) return;
      lastVisit.current = pathname;
      const entry = pending.current?.pathname === pathname ? pending.current.entry : pick(href);
      pending.current = null;
      land(entry);
    };
    if (router.isReady) arrive(location.href);
    const anchor = (event: Event) => event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    const warm = (event: Event) => {
      if (active.current || reducedMotion()) return;
      const a = anchor(event);
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      clearTimeout(warmTimer);
      const href = a.href;
      if (!pick(href)) return;
      warmTimer = setTimeout(() => {
        if (active.current || reducedMotion()) return;
        const entry = pick(href);
        if (entry) void prepare(entry).catch(() => {});
      }, 150);
    };
    const arm = (event: MouseEvent) => {
      if (event.defaultPrevented || !event.isTrusted || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || reducedMotion()) return;
      const a = anchor(event);
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href), entry = pick(a.href);
      if (!entry || url.pathname === window.location.pathname) return;
      clearTimeout(warmTimer);
      intent.current = { pathname: url.pathname, at: performance.now(), entry };
      void prepare(entry).catch(() => {});
      activateAudio();
    };
    const start = (href: string, options: { shallow: boolean }) => {
      const next = new URL(href, window.location.origin), armed = intent.current;
      intent.current = null;
      if (options.shallow) return;
      pending.current = null;
      if (!armed || armed.pathname !== next.pathname || performance.now() - armed.at > INTENT_MS || reducedMotion()) { finish(); return; }
      pending.current = armed;
      open(armed.entry, next.pathname);
    };
    // Next marks an error `cancelled` when something else took over: a newer navigation (its own
    // start, or Back's popstate, decides about the entrance) or a newer render. A render can
    // supersede an earlier one to the same event, so the error names the page the reader is
    // arriving at, and closing on it cut that arrival's entrance short (seen on a busy CI
    // runner). Only a navigation that failed outright ends the entrance; one that never lands
    // still ends on its own, by the load watchdog or the scene's end.
    const cancel = (error: unknown, href: string) => {
      if ((error as { cancelled?: boolean } | null)?.cancelled) return;
      const pathname = new URL(href, location.origin).pathname;
      if (pending.current?.pathname === pathname) pending.current = null;
      if (active.current?.pathname === pathname) finish();
    };
    const pop = () => { intent.current = null; finish(); };
    const motion = () => { if (reducedMotion()) finish(); };
    document.addEventListener('pointerover', warm, true); document.addEventListener('focusin', warm, true);
    document.addEventListener('click', arm, true); window.addEventListener('popstate', pop, true);
    const unsubscribeMotion = subscribeReducedMotion(motion); window.addEventListener(MAIN_AUDIO_START, stopSound);
    router.events.on('routeChangeStart', start); router.events.on('routeChangeError', cancel); router.events.on('routeChangeComplete', arrive);
    return () => {
      clearTimeout(warmTimer); document.removeEventListener('pointerover', warm, true); document.removeEventListener('focusin', warm, true);
      document.removeEventListener('click', arm, true); window.removeEventListener('popstate', pop, true);
      unsubscribeMotion(); window.removeEventListener(MAIN_AUDIO_START, stopSound);
      router.events.off('routeChangeStart', start); router.events.off('routeChangeError', cancel); router.events.off('routeChangeComplete', arrive);
    };
  }, [router.isReady, router.events, activateAudio, finish, land, open, prepare, stopSound]);

  useEffect(() => {
    if (!session || !dialog.current || !canvas.current) return;
    const box = dialog.current, element = canvas.current, abort = new AbortController();
    let disposed = false, raf = 0, player: GameUiPlayer | null = null, docked = false;
    let timer: ReturnType<typeof setTimeout> | undefined, watchdog: ReturnType<typeof setTimeout> | undefined;
    const overflow = document.documentElement.style.overflow, gutter = document.documentElement.style.scrollbarGutter, entered = performance.now();
    box.showModal(); box.querySelector('button')?.focus({ preventScroll: true });
    // Where the page scrollbar takes room, the event page stops that far short of the window's
    // edge. The entrance has the whole window, but its artwork is laid out on the page's frame
    // from the first frame and only spills over the scrollbar's strip. Handing it to the page
    // then moves nothing: fitted to the window instead, it had to shrink by the bar's width.
    const stage = element.parentElement!, probe = document.createElement('i');
    Object.assign(probe.style, { position: 'fixed', inset: '0', visibility: 'hidden', pointerEvents: 'none' });
    box.append(probe);
    const bar = Math.max(0, innerWidth - probe.getBoundingClientRect().width);
    probe.remove();
    // Written to the element, not through state: the size has to be in place in the same frame
    // as the scrollbar's room comes back, and must not follow `vw`, which changes with it.
    const frame = () => {
      if (bar) { box.style.setProperty('--entrance-frame', `${innerWidth - bar}px`); box.style.setProperty('--entrance-bar', `${bar}px`); }
      if (player) player.frameShare = element.offsetWidth ? Math.min(1, stage.offsetWidth / element.offsetWidth) : 1;
    };
    frame();
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.scrollbarGutter = 'auto';
    control.current = { stop: () => { disposed = true; abort.abort(); cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(watchdog); } };
    const updateTarget = () => {
      // Fade the full portrait composition into the cover image.
      if (element.dataset.portraitFit === 'contain' && matchMedia('(orientation: portrait)').matches) return false;
      const art = document.querySelector<HTMLElement>('[data-event-entrance-art]');
      if (art?.dataset.eventEntranceFolder !== session.entry.folder) return false;
      const rect = art?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight) return false;
      setTarget({
        '--entrance-x': `${rect.left}px`, '--entrance-y': `${rect.top}px`,
        '--entrance-scale-x': rect.width / stage.offsetWidth, '--entrance-scale-y': rect.height / stage.offsetHeight,
      } as CSSProperties);
      return true;
    };
    const resize = () => { frame(); if (docked) updateTarget(); };
    window.addEventListener('resize', resize);
    const budget = session.trigger ? 8000 : LOAD_BUDGET_MS;
    const unavailable = () => {
      if (disposed) return;
      if (session.trigger) setFailed(session.entry.id);
      finish();
    };
    element.addEventListener('webglcontextlost', unavailable);
    const load = (async () => {
      const [prepared, module] = await Promise.all([prepare(session.entry), import('@/lib/events/gameUiPlayer')]);
      if (disposed) return;
      if (prepared.scene.portraitFit === 'contain') {
        element.dataset.portraitFit = 'contain';
        element.style.setProperty('--entrance-aspect', String(prepared.scene.width / prepared.scene.height));
      }
      player = new module.GameUiPlayer(element, prepared.scene);
      frame();
      await player.load(new URL('.', prepared.url), abort.signal, prepared.textures, prepared.spine);
      let buffers: AudioBuffer[] | null = null;
      const audio = sound.current;
      if (preferences.current.audioAllowed && audio && prepared.cues.length) {
        // Hover may have warmed the art before the reader enabled Event Music.
        const soundBytes = prepared.sound ?? fetchEntranceSound(prepared.cues, new URL('.', prepared.url), abort.signal);
        // Cold taps have no hover prewarm. Give their SFX the remaining load
        // budget instead of silently dropping it after only 120 ms.
        const soundBudget = Math.max(0, budget - (performance.now() - entered) - 100);
        const bytes = await Promise.race([soundBytes, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), soundBudget); })]);
        clearTimeout(timer);
        if (bytes && !disposed) {
          try { buffers = await Promise.all(bytes.map(byte => audio.context.decodeAudioData(byte.slice(0)))); }
          catch { /* Silent fallback when the native cue set cannot be decoded. */ }
        }
      }
      if (disposed) return;
      clearTimeout(watchdog);
      const begin = () => {
        if (disposed || !player) return;
        const began = performance.now();
        const lobbyOffset = prepared.cues.length ? undefined : session.entry.lobbyMusicDuringEntrance?.offset;
        let lobbyReleased = false;
        setPhase('playing');
        if (buffers && audio && preferences.current.audioAllowed && audio.context.state === 'running') {
          playEntranceSound(audio, prepared.cues, buffers, preferences.current.volume);
        } else if (audio) void audio.context.suspend().catch(() => {});
        const frame = (now: number) => {
          if (disposed || !player) return;
          const elapsed = (now - began) / 1000;
          try { player.draw(Math.min(elapsed, prepared.scene.duration)); } catch { unavailable(); return; }
          if (!lobbyReleased && lobbyOffset !== undefined && elapsed >= lobbyOffset && elapsed < prepared.scene.duration) {
            lobbyReleased = true;
            setLobbySessionId(session.id);
          }
          if (elapsed >= prepared.scene.duration && !docked) {
            docked = true;
            // Restore the normal page frame before measuring its landing art.
            document.documentElement.style.scrollbarGutter = gutter;
            setHolding(false); // Cue the already prepared event theme at the handoff.
            const canDock = updateTarget();
            setPhase(canDock ? 'docking' : 'fading');
            timer = setTimeout(() => {
              if (disposed) return;
              setPhase('fading'); timer = setTimeout(() => finish(false), FADE_MS);
            }, canDock ? DOCK_MS : 0);
          }
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      };
      timer = setTimeout(begin, Math.max(0, BLACK_MS - (performance.now() - entered)));
    })();
    watchdog = setTimeout(unavailable, budget);
    void load.catch(unavailable);
    return () => {
      disposed = true; abort.abort(); cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(watchdog);
      player?.dispose(); window.removeEventListener('resize', resize); element.removeEventListener('webglcontextlost', unavailable);
      delete element.dataset.portraitFit; element.style.removeProperty('--entrance-aspect');
      box.style.removeProperty('--entrance-frame'); box.style.removeProperty('--entrance-bar');
      box.close(); document.documentElement.style.overflow = overflow; document.documentElement.style.scrollbarGutter = gutter;
      const restore = session.trigger?.isConnected ? session.trigger : document.getElementById('page-content');
      restore?.focus({ preventScroll: true });
    };
  }, [session, prepare, finish]);

  useEffect(() => () => { cache.current?.abort.abort(); stopSound(); void sound.current?.context.close().catch(() => {}); }, [stopSound]);
  const lobby = holding && session?.entry.lobbyMusicDuringEntrance ? session.entry : null;
  const lobbyReleased = phase === 'playing' && session?.id === lobbySessionId;
  const value = useMemo(() => ({ holding, lobby, lobbyReleased }), [holding, lobby, lobbyReleased]);
  return <EventEntranceContext.Provider value={value}>
    <EventReplayContext.Provider value={replayControls}>
      <EventEntranceLandingContext.Provider value={session?.entry ?? landing}>{children}</EventEntranceLandingContext.Provider>
    </EventReplayContext.Provider>
    <dialog ref={dialog} className="event-entrance" data-phase={phase} aria-label={session ? text('entrance.opening', { event: session.entry.title }) : text('entrance.label')} tabIndex={-1}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); finish(); }}>
      <button type="button" className="btn-bare event-entrance-skip" aria-label={text('entrance.skip')} onClick={e => { e.stopPropagation(); finish(); }}>
        <span className="event-entrance-stage" style={target}><canvas ref={canvas} aria-hidden="true" /></span>
      </button>
    </dialog>
  </EventEntranceContext.Provider>;
}
