import Head from 'next/head';
import PageMeta from '@/components/layout/PageMeta';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { withContentPage } from '@/lib/content/server';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { formatSeconds } from '@/lib/ui/formatSeconds';
import { MUSIC_CATALOGUE_PATH, loadMusicCatalogue, type MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { loadStreamSafeOverrides } from '@/lib/music/streamSafeOverrides';
import { createSongIndex } from '@/lib/music/songSearch';
import { gameSearchNames, type MusicGames } from '@/lib/music/songFilter';
import { isOverlayKey } from '@/lib/music/overlayProtocol';
import { commandStandalone, readStandalone, replaceStandalone, StandaloneError } from '@/lib/music/standalone';
import { standalonePlayable, standaloneSupported } from '@/lib/music/standalonePlayback';
import { STANDALONE_MAX_TRACKS, type StandaloneAction, type StandaloneState, type StandaloneView } from '@/lib/music/standaloneProtocol';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';
import AlbumCover from '@/components/music/AlbumCover';
import TransportIcon from '@/components/music/TransportIcons';
import StandaloneOptions from '@/components/music/StandaloneOptions';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import css from '@/components/music/MusicDock.module.css';

type Queue = { track: MusicCatalogueSong; index: number }[];
type Pending = { version: number; action: StandaloneAction; at: number; seq?: number };

function useDock() {
  const contentUrl = useContentUrl();
  const [queue, setQueue] = useState<Queue>([]);
  const [library, setLibrary] = useState<string[]>([]);
  const [legacyLibrary, setLegacyLibrary] = useState(false);
  const [replacing, setReplacing] = useState<number>();
  const [overrides, setOverrides] = useState<Awaited<ReturnType<typeof loadStreamSafeOverrides>>>({});
  const [report, setReport] = useState<StandaloneView & { received: number }>();
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState<'dockExpired' | 'dockFailed' | 'retrying'>();
  const serial = useRef(Promise.resolve());

  useEffect(() => {
    const dock = location.hash.slice(1);
    if (!isOverlayKey(dock)) { setError('dockExpired'); return; }
    let disposed = false;
    let timer: number;
    let version: number | undefined;
    let catalogue: Map<string, MusicCatalogueSong> | undefined;
    async function poll() {
      let wait = 2000;
      try {
        const view = await readStandalone(dock, version === undefined, version);
        const received = Date.now();
        if (disposed) return;
        if (view.settings) {
          if (!catalogue) {
            const [songs, rules] = await Promise.all([
              loadMusicCatalogue(contentUrl(MUSIC_CATALOGUE_PATH)), loadStreamSafeOverrides(),
            ]);
            if (disposed) return;
            catalogue = new Map(songs.map(song => [song.id, song]));
            setLibrary(songs.filter(standaloneSupported).map(song => song.id));
            setOverrides(rules);
          }
          const tracks = catalogue;
          // Original links have no list type. Only upgrade the exact old full
          // library automatically. For a partial list require a separate choice.
          const direct = [...tracks.values()].filter(song => song.game !== 'endfield' && standaloneSupported(song));
          const saved = view.settings.tracks;
          setLegacyLibrary(!view.settings.games && saved.length === direct.length && direct.every((song, i) => saved[i] === song.id));
          setReplacing(current => current === view.version ? current : undefined);
          setQueue(view.settings.tracks.flatMap((id, index) => {
            const track = tracks.get(id);
            return track ? [{ track, index }] : [];
          }));
          version = view.version;
        }
        if (view.online && view.state.playing) {
          view.state.position = Math.min(view.state.duration, view.state.position + view.ageMs / 1000);
        }
        setReport({ ...view, received });
        setPending(list => list.filter(item => item.version === view.version && view.online && received - item.at < 10_000
          && (item.seq === undefined || item.seq > view.ack)));
        setError(last => last === 'retrying' ? undefined : last);
      } catch (reason) {
        if (disposed) return;
        if (reason instanceof StandaloneError && reason.status === 404) {
          setError('dockExpired');
          setReport(undefined);
          return;
        }
        setError('retrying');
        wait = reason instanceof StandaloneError && reason.status === 429 ? 60_000 : 4000;
      }
      if (!disposed) timer = window.setTimeout(poll, wait);
    }
    void poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [contentUrl]);

  function send(action: StandaloneAction) {
    const dock = location.hash.slice(1);
    if (!report) return;
    const intent: Pending = { action, version: report.version, at: Date.now() };
    setError(undefined);
    setPending(list => [...list, intent]);
    // Commands must reach the source in the order pressed. Keep optimistic controls
    // visible until the source has acknowledged that exact sequence.
    serial.current = serial.current.then(async () => {
      const seq = await commandStandalone(dock, action, intent.version);
      setPending(list => list.map(item => item === intent ? { ...item, seq } : item));
    }).catch(() => {
      setPending(list => list.filter(item => item !== intent));
      setError('dockFailed');
    });
  }

  function switchToLibrary({ streamSafe, shuffle, repeat, volume }: StandaloneState, games: MusicGames) {
    if (!report || replacing !== undefined) return;
    const dock = location.hash.slice(1);
    setReplacing(report.version);
    setError(undefined);
    serial.current = serial.current.then(() =>
      replaceStandalone(dock, { tracks: library, games, streamSafe, shuffle, repeat, volume })
    ).catch(() => { setReplacing(undefined); setError('dockFailed'); });
  }

  return { queue, report, pending, send, error, overrides, legacyLibrary, switchToLibrary, replacing: replacing !== undefined,
    canExpand: library.length > 0 && library.length <= STANDALONE_MAX_TRACKS && library.length > queue.length };
}

// Each range settles independently, so moving the volume cannot cancel a seek.
function useSlider(type: 'volume' | 'seek', send: (action: StandaloneAction) => void) {
  const [value, setValue] = useState<number>();
  const delay = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(delay.current), []);
  function adjust(next: number) {
    clearTimeout(delay.current);
    setValue(next);
    delay.current = window.setTimeout(() => { setValue(undefined); send({ type, value: next }); }, 180);
  }
  return { value, adjust };
}

function Seek({ position, duration, disabled, since, send }: {
  position: number; duration: number; disabled: boolean; since?: number; send: (action: StandaloneAction) => void;
}) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const seek = useSlider('seek', send);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!since) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [since]);
  const time = seek.value ?? Math.min(duration, position + (since ? Math.max(0, now - since) / 1000 : 0));
  return <div className={css.slider}>
    <span>{formatSeconds(time)}</span>
    <input type="range" aria-label={text('seek.label')} min="0" max={duration} value={time}
      disabled={disabled || !duration} onChange={e => seek.adjust(e.target.valueAsNumber)} />
    <span>{formatSeconds(duration)}</span>
  </div>;
}

const STATUS = {
  ready: 'overlay.dockReady', paused: 'overlay.dockPaused', playing: 'overlay.dockPlaying',
  loading: 'transport.loading', blocked: 'overlay.dockBlocked', error: 'overlay.dockError', empty: 'overlay.dockEmpty',
} as const;

export default function MusicDock() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { queue, report, pending, send, error, overrides, legacyLibrary, switchToLibrary, replacing, canExpand } = useDock();
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(30);
  const volume = useSlider('volume', send);
  const state = report && { ...report.state };
  if (state) {
    for (const { action } of pending) {
      switch (action.type) {
        case 'play': case 'pause': state.playing = action.type === 'play'; break;
        case 'seek': state.position = action.value; break;
        case 'volume': state.volume = action.value; break;
        case 'repeat': state.repeat = action.value; break;
        case 'games': state.games = action.value; break;
        case 'streamSafe': case 'shuffle': state[action.type] = action.value; break;
      }
    }
  }
  const safe = !!state?.streamSafe;
  const games = state?.games ?? 'arknights';
  const index = useMemo(() => createSongIndex(queue.filter(row => standalonePlayable(row.track, games, safe, overrides)),
    row => ({ ...row.track, extra: gameSearchNames(row.track.game) })), [queue, games, safe, overrides]);
  const missingGame = (games !== 'arknights' && !queue.some(row => row.track.game === 'endfield'))
    || (games !== 'endfield' && !queue.some(row => row.track.game !== 'endfield'));
  const matches = useMemo(() => index.search(search), [index, search]);
  const track = queue.find(row => row.track.id === state?.id)?.track;
  const disabled = !report?.online || error === 'retrying' || replacing;
  const playing = !!state?.playing || state?.status === 'loading';
  const level = volume.value ?? state?.volume ?? 0;
  const status = error ? text(`overlay.${error}`) : !report ? text('transport.loading')
    : !report.online ? text('overlay.waiting') : pending.length || replacing ? text('overlay.pending')
    : missingGame && report.state.status === 'empty' ? text('overlay.noGame') : text(STATUS[report.state.status]);

  return <>
    <PageMeta title={text('overlay.dockTitle')} description={text('overlay.dockDescription')} noindex />
    <Head>
      <meta key="robots" name="robots" content="noindex,nofollow" />
      <meta name="referrer" content="same-origin" />
    </Head>
    <div className={css.dock} data-music-surface="dock" role="main" aria-label={text('overlay.dockTitle')}>
      <div className={css.head}>
        {track && <AlbumCover className={css.cover} size={64} coverPath={track.cover ?? null} />}
        <div className={css.title}>
          <h1 className={track ? 'visually-hidden' : css.heading}>{text('overlay.dockTitle')}</h1>
          {track && <b>{track.title}</b>}
          {track && <span>{track.artist || track.album}</span>}
          <div role="status">{status}</div>
        </div>
      </div>
      {state && <>
        <Seek key={state.id} position={state.position} duration={state.duration} disabled={disabled}
          since={state.playing && !disabled && !pending.some(item => item.action.type === 'seek') ? report?.received : undefined}
          send={send} />
        <div className={css.controls}>
          <button type="button" className="ghost btn-icon" aria-label={text('transport.previous')}
            disabled={disabled || state.status === 'empty'} onClick={() => send({ type: 'previous' })}><TransportIcon name="prev" /></button>
          <button type="button" className="primary" disabled={disabled || state.status === 'empty'}
            onClick={() => send({ type: playing ? 'pause' : 'play' })}>
            <TransportIcon name={playing ? 'pause' : 'play'} />{text(playing ? 'transport.pause' : 'transport.play')}
          </button>
          <button type="button" className="ghost btn-icon" aria-label={text('transport.next')}
            disabled={disabled || state.status === 'empty'} onClick={() => send({ type: 'next' })}><TransportIcon name="next" /></button>
        </div>
        <div className={css.slider}>
          <TransportIcon name={level ? 'volume' : 'muted'} />
          <input type="range" aria-label={text('volume.label')} min="0" max="100" value={level}
            disabled={disabled} onChange={e => volume.adjust(e.target.valueAsNumber)} />
          <span>{text('volume.value', { volume: level })}</span>
        </div>
        <StandaloneOptions settings={state} disabled={disabled} onChange={action => {
          if (action.type === 'games') {
            setShown(30);
            if (legacyLibrary && canExpand && action.value !== 'arknights') {
              switchToLibrary(state, action.value);
              return;
            }
          }
          send(action);
        }} />
        {report?.online && !state.games && <div>{text('overlay.refreshSource')}</div>}
        <SearchInput value={search} label={text('overlay.dockSearch')} placeholder={text('overlay.dockSearch')}
          onChange={value => { setSearch(value); setShown(30); }} />
        <div className={css.list} role="region" aria-label={text('nav.queue')}>
          {missingGame && canExpand && <div>
            <div>{text('overlay.replace', { game: text(queue.some(row => row.track.game === 'endfield') ? 'games.endfield' : 'games.arknights') })}</div>
            <button type="button" className="ghost" disabled={disabled} onClick={() => switchToLibrary(state, games)}>{text('overlay.expand')}</button>
          </div>}
          {!matches.length && !(missingGame && canExpand) && <div>{text('overlay.nothing')}</div>}
          {matches.slice(0, shown).map(row => <button type="button" key={row.index} disabled={disabled}
            className={`btn-bare ${css.song}`} aria-current={row.track.id === state.id || undefined}
            onClick={() => send({ type: 'track', value: row.index })}>
            <AlbumCover className={css.thumb} size={36} coverPath={row.track.cover ?? null} />
            <span><b>{row.track.title}</b><small>{row.track.artist || row.track.album}</small></span>
          </button>)}
          <LoadOnScroll shown={shown} total={matches.length} onMore={() => setShown(n => n + 30)} />
        </div>
      </>}
    </div>
  </>;
}

export const getStaticProps = withContentPage('/music-dock', async () => ({ props: {} }), { bundledWhenUnpublished: true });
