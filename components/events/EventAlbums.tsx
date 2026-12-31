import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import AlbumCover from '@/components/music/AlbumCover';
import TransportIcon from '@/components/music/TransportIcons';
import { useContentUrl } from '@/lib/content/context';
import type { EventAlbum } from '@/lib/events/eventAlbums';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH, type MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { songTitle } from '@/lib/music/musicPolish';
import { usePagePlayback } from '@/lib/music/pageAudioPlayback';
import { songAllowed } from '@/lib/music/songFilter';
import { requestExternalMedia } from '@/lib/privacy/preferences';
import { EVENT_TEXT } from './strings';
import styles from './EventAlbums.module.css';

const albumHref = (id: string) => `/music/discover?facet=${encodeURIComponent('album:' + id)}`;

export default function EventAlbums({ albums, onSelect }: {
  albums: EventAlbum[];
  onSelect: (song: MusicCatalogueSong) => void;
}) {
  const text = useSiteText(EVENT_TEXT);
  const names = useOfficialRecordNames();
  const playback = usePagePlayback();
  const { pauseForEvent, excludeCopyrighted, games, streamSafe } = useMusicPlayer();
  const url = useContentUrl()(MUSIC_CATALOGUE_PATH);
  const [picker, setPicker] = useState<EventAlbum | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const catalogue = useRef<Map<string, MusicCatalogueSong> | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); catalogue.current = null; }, [url]);

  const allowed = (song: MusicCatalogueSong) => songAllowed({ excludeCopyrighted, games, streamSafe }, song);
  const playing = playback?.status === 'playing';
  function choose(song: MusicCatalogueSong) {
    if (!allowed(song)) { setError(text('music.filtered')); return; }
    setPicker(null);
    if (playback?.id === song.id) {
      if (playing) playback.pause(); else playback.play();
      return;
    }
    requestExternalMedia(() => {
      if (request.current?.signal.aborted) return;
      pauseForEvent(true);
      onSelect(song);
    });
  }

  async function open(album: EventAlbum) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError('');
    const ids = album.trackIds ?? [];
    if (ids.length > 1) setPicker(album);
    // Keep the catalogue out of event page props. Resolve the release's ordered IDs
    // on demand, before changing either the listener's queue or the lobby track.
    try {
      if (!catalogue.current) {
        setLoading(album.id);
        const songs = await loadMusicCatalogue(url, controller.signal);
        if (controller.signal.aborted) return;
        catalogue.current = new Map(songs.map(song => [song.id, song]));
      }
      if (ids.length < 2) {
        const song = catalogue.current.get(ids[0]);
        if (song) choose(song); else setError(text('music.unavailable'));
      }
    } catch {
      if (!controller.signal.aborted) setError(text('music.unavailable'));
    } finally {
      if (!controller.signal.aborted) setLoading(null);
    }
  }

  return <>
    <div className={styles.albums}>
      {albums.map(album => {
        const { id, cover, title, operator, trackIds } = album;
        const shown = operator && names.operator(operator);
        const active = playback && trackIds?.includes(playback.id) ? playback : null;
        const multiple = (trackIds?.length ?? 0) > 1;
        const action = text(multiple ? 'music.choose' : active && playing ? 'music.pause' : 'music.play', { title });
        const link = text('music.open', { title });
        return <div key={id} className={`pick-card pick-card-picture ${styles.album}`} data-active={active ? '' : undefined}>
          <button type="button" className={`btn-bare ${styles.listen}`} aria-label={action}
            aria-haspopup={multiple ? 'dialog' : undefined} aria-busy={loading === id}
            disabled={!trackIds?.length} onClick={() => void open(album)}>
            <span className={styles.art}>
              <AlbumCover coverPath={cover} size={72} className={styles.cover} />
              <span className={styles.badge}><TransportIcon size={15} name={loading === id || active?.status === 'loading'
                ? 'loading' : multiple ? 'list' : active && playing ? 'pause' : 'play'} /></span>
            </span>
            <span className={styles.caption}>
              <strong>{title.split(/(?<=[.\]])/).map((part, index) =>
                <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>)}</strong>
              <span className="hint">{operator
                ? <>{text('page.operatorEp')} · <span lang={shown ? names.lang : undefined}>{shown || operator}</span></>
                : text('page.eventOst')}</span>
              {active && <span className={styles.status}>{text(`music.${active.status}`)}{multiple && ` · ${active.title}`}</span>}
            </span>
          </button>
          <Link href={albumHref(id)} prefetch={false}
            className={styles.open} aria-label={link} title={link}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M3 13 13 3M4 3h9v9" />
            </svg>
          </Link>
        </div>;
      })}
    </div>
    {!picker && error && <p className="hint" role="status">{error}</p>}
    {picker && <ImportDialog title={picker.title} className={`account-dialog-fit ${styles.picker}`} onClose={() => {
      request.current?.abort(); setLoading(null); setPicker(null); setError('');
    }}>
      {loading || error ? <p className="hint" role="status">{error || text('music.loading')}</p> :
        <ol className={styles.tracks}>
          {picker.trackIds?.map((id, index) => {
            const song = catalogue.current?.get(id);
            const current = playback?.id === id;
            const title = song ? songTitle(song.title, song.altTitle) : text('music.unavailable');
            const disabled = !song || !allowed(song);
            return <li key={id}>
              <button type="button" className="btn-bare" disabled={disabled} aria-current={current || undefined}
                aria-label={disabled ? title : text(current && playing ? 'music.pause' : 'music.play', { title })}
                onClick={() => song && choose(song)}>
                <span className="hint">{index + 1}</span><span>{title}</span>
                {disabled ? <small className="hint">{song ? text('music.filtered') : ''}</small>
                  : <TransportIcon name={current && playing ? 'pause' : 'play'} size={16} />}
              </button>
            </li>;
          })}
        </ol>}
      <div className={styles.footer}>
        <span className="hint">{text('music.trackCount', { count: picker.trackIds?.length ?? 0 })}</span>
        <Link href={albumHref(picker.id)} prefetch={false}>{text('music.openFull')}</Link>
      </div>
    </ImportDialog>}
  </>;
}
