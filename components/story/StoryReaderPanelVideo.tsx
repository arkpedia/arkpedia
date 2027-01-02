import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { storyFilmVolume } from '@/lib/story/storyAudioPreferences';
import { filmResumeTime } from '@/lib/story/readerNavigation';
import { privateStoryFilms, storyFilms, storyFilmSource, type StoryFilm, type StoryFilmCue } from '@/lib/story/storyFilms';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { readerOverlayOpen } from './StoryReaderTools';
import { STORY_TEXT } from './strings';
import styles from './StoryReaderPanelVideo.module.css';
import readerStyles from './StoryReader.module.css';

// A choice and playback position belong to this film on this page only.
// Object URLs exist only while the matching player is open.
const selections = new Map<StoryFilm, File>();
const positions = new Map<StoryFilm, number>();

type FilmPlayer = { film:StoryFilm; stage:string; close:(ended:boolean)=>void; suspend?:(active:boolean)=>void };

/** A visual description occupies the film's own beat, never a new transcript
 * row. A seek settles to the description immediately, as it does the art. */
export function StoryFilmCaption({ cue, timed }:{ cue:StoryFilmCue; timed:boolean }) {
  const t = useSiteText(STORY_TEXT);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!timed || !cue.at) return;
    const timer = setTimeout(() => setReady(true), cue.at * 1000);
    return () => clearTimeout(timer);
  }, [cue.at, timed]);
  if (timed && cue.at && !ready) return null;
  return <p className={styles.caption} data-story-film-caption={cue.film} role="status">{t(`reader.film.${cue.film}`)}</p>;
}

export function StoryReaderPanelVideo({ film, stage, close, suspend }:FilmPlayer) {
  const t = useSiteText(STORY_TEXT);
  const description = useId();
  const contentUrl = useContentUrl();
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const settings = useSiteSetting('storyAudio');
  const local = process.env.NODE_ENV === 'development' && privateStoryFilms();
  const [file, setFile] = useState(() => local ? selections.get(film) : undefined);
  const [picked, setPicked] = useState<string>();
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(false);
  const source = useMemo(() => storyFilmSource(film), [film]);
  const src = !file && typeof source === 'string' ? source : picked;
  useEffect(() => {
    if (!source || typeof source === 'string') return;
    const controller = new AbortController();
    let url:string | undefined;
    async function prepare(movie:Exclude<typeof source, string | undefined>) {
      const codec = movie.codec === 'h264' ? 'avc1.4D4028' : 'vp09.00.40.08';
      if (!video.current?.canPlayType('video/mp4; codecs="' + codec + ', mp4a.40.2"')) {
        throw new Error('Unsupported Story film');
      }
      const blob = await movie.load(controller.signal, setProgress);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setPicked(url);
    }
    void prepare(source).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPicked(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useClientLayoutEffect(() => {
    suspend?.(true);
    return () => suspend?.(false);
  }, [suspend]);
  // The film occupies the scene itself. Tab may leave it and the browser
  // keeps its own playback, volume, seeking and native fullscreen keys.
  useEffect(() => {
    function key(event:KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || readerOverlayOpen() ||
        video.current && document.fullscreenElement === video.current) return;
      event.preventDefault();
      close(false);
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [close]);
  useClientLayoutEffect(() => {
    if (!readerOverlayOpen()) body.current?.focus({ preventScroll:true });
  }, []);
  useClientLayoutEffect(() => {
    if (document.activeElement !== body.current && document.activeElement !== document.body) return;
    const target = error ? skip.current : src ? video.current : body.current;
    target?.focus({ preventScroll:true });
  }, [src, error]);
  useClientLayoutEffect(() => {
    // Freeze the scene at the command. Do not revive animations cancelled
    // by a seek or a section change while the player was open.
    const animations = body.current?.closest('article[aria-label]')?.getAnimations({ subtree:true })
      .filter(animation => animation.playState === 'running') ?? [];
    for (const animation of animations) animation.pause();
    return () => {
      for (const animation of animations) if (animation.playState === 'paused') animation.play();
    };
  }, []);
  useClientLayoutEffect(() => {
    const node = video.current;
    if (!node) return;
    const pause = () => { if (document.hidden) node.pause(); };
    document.addEventListener('visibilitychange', pause);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      node.pause();
      if (selections.get(film) !== file) return;
      const time = filmResumeTime(node);
      if (time === 0) positions.delete(film);
      else if (time !== undefined) positions.set(film, time);
    };
  }, [film, file, src, error]);
  useEffect(() => {
    if (!video.current || !settings) return;
    const level = storyFilmVolume(settings);
    if (settings.muted || !level) video.current.muted = true;
    video.current.volume = level;
  }, [settings, src]);

  function select(next?:File) {
    setError(false);
    setPicked(undefined);
    positions.delete(film);
    if (next) selections.set(film, next);
    else selections.delete(film);
    setFile(next);
  }
  if (!source && !local) return null;
  return <div ref={body} className={styles.film} data-story-film-player={film} role="region" aria-label={stage} tabIndex={-1}>
    <strong className="visually-hidden">{stage}</strong>
    {!error && src && <span id={description} hidden>{t(`reader.film.${film}`)}</span>}
    {!error && (src || !local) && <video key={src} ref={video} hidden={!src} controls playsInline muted preload="metadata" src={src && contentUrl(src)}
      tabIndex={0} aria-label={stage} aria-describedby={src ? description : undefined} onError={() => setError(true)}
      onLoadedMetadata={({ currentTarget:node }) => {
        const time = positions.get(film);
        if (time && time < node.duration) node.currentTime = time;
      }}
      onEnded={() => { positions.delete(film); close(true); }} />}
    {!src && !error && !local && <p className={styles.loading}>
      <span role="status">{t('reader.video.loading')}</span>{' '}
      <span role="progressbar" aria-label={t('reader.trigger.video')} aria-valuenow={progress}>{progress}%</span>
    </p>}
    {error && <div className={styles.description} tabIndex={0} role="region" aria-label={t('reader.trigger.video')}>
      <div>
        <strong>{stage}</strong>
        <p data-story-film-caption={film}>{t(`reader.film.${film}`)}</p>
        <p role="alert">{t(local ? 'reader.video.error' : 'reader.video.unavailable')}</p>
        {process.env.NODE_ENV === 'development' && local && <p>{t('reader.video.local', { file:storyFilms[film] })}</p>}
      </div>
    </div>}
    {process.env.NODE_ENV === 'development' && local && <>
      <input hidden ref={input} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={event => {
        const next = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!next) return;
        if (!/^video\/(mp4|webm|quicktime)$/.test(next.type)) { setError(true); return; }
        select(next);
      }} />
    </>}
    <div className={styles.filmTools}>
      <button ref={skip} type="button" className="btn-bare" aria-keyshortcuts="Escape" onClick={() => close(false)}>{t('reader.video.skip')}</button>
      {process.env.NODE_ENV === 'development' && local && <button type="button" className="btn-bare" onClick={() => input.current?.click()}>{t('reader.video.choose')}</button>}
      {process.env.NODE_ENV === 'development' && file && <button type="button" className="btn-bare" onClick={() => select()}>{t('reader.video.remove')}</button>}
    </div>
  </div>;
}

/** A forward turn opens the controls at the scripted beat, without autoplay.
 * An explicit replay takes precedence over a future timer on that same turn. */
export function StoryFilmPresentation({ cue, stage, timed, finish, tail = 0, suspend, onDismiss }: {
  cue:StoryFilmCue; stage:string; timed:boolean; finish?:()=>void; tail?:number; suspend:(active:boolean)=>void; onDismiss?:(ended:boolean)=>void;
}) {
  const t = useSiteText(STORY_TEXT);
  const [phase, setPhase] = useState<'waiting'|'open'|'dismissed'>('waiting');
  const finished = useEffectEvent(() => finish?.());
  const closing = !!finish;
  const trigger = useRef<HTMLButtonElement>(null);
  useClientLayoutEffect(() => {
    if (phase === 'dismissed' && document.activeElement === document.body) trigger.current?.focus({ preventScroll:true });
  }, [phase]);
  useEffect(() => {
    if (phase === 'waiting' && timed) {
      const timer = setTimeout(() => setPhase('open'), cue.at * 1000);
      return () => clearTimeout(timer);
    }
    if (phase === 'dismissed' && closing) {
      const timer = setTimeout(finished, tail * 1000);
      return () => clearTimeout(timer);
    }
  }, [cue.at, phase, timed, tail, closing]);
  return <>
    {!closing && phase !== 'open' && <div className={readerStyles.trigger}>
      <button ref={trigger} type="button" className="btn-bare" onClick={() => setPhase('open')}>
        <span data-story-trigger="video">{t('reader.trigger.video')}</span>
      </button>
    </div>}
    {phase === 'open' && <StoryReaderPanelVideo film={cue.film} stage={stage} suspend={suspend}
      close={ended => { onDismiss?.(ended); setPhase('dismissed'); }} />}
  </>;
}
