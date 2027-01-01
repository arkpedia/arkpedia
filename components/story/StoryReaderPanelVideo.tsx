import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { useContentUrl } from '@/lib/content/context';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { privateStoryFilms, storyFilms, storyFilmSource, type StoryFilm, type StoryFilmCue } from '@/lib/story/storyFilms';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { STORY_TEXT } from './strings';
import styles from './StoryReaderPanelVideo.module.css';
import readerStyles from './StoryReader.module.css';

// A choice and playback position belong to this film on this page only.
// Object URLs exist only while the matching player is open.
const selections = new Map<StoryFilm, File>();
const positions = new Map<StoryFilm, number>();

type FilmPlayer = { film:StoryFilm; stage:string; close:()=>void; suspend?:(active:boolean)=>void };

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
  const contentUrl = useContentUrl();
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const body = useRef<HTMLDivElement>(null);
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
      if (selections.get(film) === file && node.currentTime > 0 && !node.ended) positions.set(film, node.currentTime);
    };
  }, [film, file, src, error]);
  useEffect(() => {
    if (!video.current || !settings) return;
    if (settings.muted || !settings.music && !settings.effects) video.current.muted = true;
    video.current.volume = Math.max(settings.music ? settings.volume.music : 0, settings.effects ? settings.volume.effects : 0);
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
  return <ImportDialog title={t('reader.trigger.video')} onClose={close} className={styles.player}>
    <div ref={body} className={styles.body} data-story-film-player={film} role="region" aria-label={stage}>
      <strong>{stage}</strong>
      {!error && (src || !local) && <video key={src} ref={video} hidden={!src} controls playsInline muted preload="metadata" src={src && contentUrl(src)}
        aria-label={stage} onError={() => setError(true)}
        onLoadedMetadata={({ currentTarget:node }) => {
          const time = positions.get(film);
          if (time && time < node.duration) node.currentTime = time;
        }}
        onEnded={() => { positions.delete(film); close(); }} />}
      {!src && !error && !local && <p>
        <span role="status">{t('reader.video.loading')}</span>{' '}
        <span role="progressbar" aria-label={t('reader.trigger.video')} aria-valuenow={progress}>{progress}%</span>
      </p>}
      {error && <>
        <p data-story-film-caption={film}>{t(`reader.film.${film}`)}</p>
        <p role="alert">{t(local ? 'reader.video.error' : 'reader.video.unavailable')}</p>
      </>}
      {process.env.NODE_ENV === 'development' && local && <>
        {error && <p>{t('reader.video.local', { file:storyFilms[film] })}</p>}
        <input hidden ref={input} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={event => {
          const next = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!next) return;
          if (!/^video\/(mp4|webm|quicktime)$/.test(next.type)) { setError(true); return; }
          select(next);
        }} />
      </>}
      <div>
        <button type="button" className="ghost btn-sm" onClick={close}>{t('reader.video.skip')}</button>
        {process.env.NODE_ENV === 'development' && local && <button type="button" className="ghost btn-sm" onClick={() => input.current?.click()}>{t('reader.video.choose')}</button>}
        {process.env.NODE_ENV === 'development' && file && <button type="button" className="ghost btn-sm" onClick={() => select()}>{t('reader.video.remove')}</button>}
      </div>
    </div>
  </ImportDialog>;
}

/** A forward turn opens the controls at the scripted beat, without autoplay.
 * An explicit replay takes precedence over a future timer on that same turn. */
export function StoryFilmPresentation({ cue, stage, timed, finish, tail = 0, suspend }: {
  cue:StoryFilmCue; stage:string; timed:boolean; finish?:()=>void; tail?:number; suspend:(active:boolean)=>void;
}) {
  const t = useSiteText(STORY_TEXT);
  const [phase, setPhase] = useState<'waiting'|'open'|'dismissed'>('waiting');
  const finished = useEffectEvent(() => finish?.());
  const closing = !!finish;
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
    {!closing && <div className={readerStyles.trigger}>
      <button type="button" className="btn-bare" aria-haspopup="dialog" onClick={() => setPhase('open')}>
        <span data-story-trigger="video">{t('reader.trigger.video')}</span>
      </button>
    </div>}
    {phase === 'open' && <StoryReaderPanelVideo film={cue.film} stage={stage} suspend={suspend}
      close={() => setPhase('dismissed')} />}
  </>;
}
