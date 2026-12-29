import { useEffect, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useMusicPlayer, type QueueTrack } from '@/lib/music/musicPlayerContext';
import { readPlaylists } from '@/lib/music/musicPlaylists';
import { hasMusicClaimRisk } from '@/lib/music/claimRisk';
import { gameAllowed, type MusicGames } from '@/lib/music/songFilter';
import { standaloneSupported } from '@/lib/music/standalonePlayback';
import { loadStreamSafeOverrides } from '@/lib/music/streamSafeOverrides';
import { isOverlayKey } from '@/lib/music/overlayProtocol';
import type { OverlayLayout } from '@/lib/music/musicOverlay';
import { readStandalone, replaceStandalone, startStandalone, stopStandalone, StandaloneError } from '@/lib/music/standalone';
import { STANDALONE_MAX_TRACKS, type StandaloneKeys } from '@/lib/music/standaloneProtocol';
import { MUSIC_PLAYER_TEXT } from './playerStrings';
import StandaloneOptions from './StandaloneOptions';
import css from './MusicOverlaySetup.module.css';

const KEY = 'arkpedia:obs-music:v1';

function savedLinks(): StandaloneKeys | null {
  try {
    const keys = JSON.parse(localStorage.getItem(KEY) || 'null');
    return isOverlayKey(keys?.source) && isOverlayKey(keys?.dock) ? keys : null;
  } catch { return null; }
}

export default function StandaloneSetup({ layout, libraryTracks }: { layout: OverlayLayout; libraryTracks: QueueTrack[] }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { queue, videoId, games, shuffle, repeatMode, volume, streamSafe } = useMusicPlayer();
  const [overrides, setOverrides] = useState(streamSafe);
  const [playlists] = useState(() => { try { return readPlaylists(localStorage); } catch { return []; } });
  const [choice, setChoice] = useState(queue.length ? 'queue' : 'library');
  const [options, setOptions] = useState({
    games: (games === 'endfield' ? 'endfield' : 'arknights') as MusicGames, streamSafe: true, shuffle, repeat: repeatMode,
  });
  const [keys, setKeys] = useState(savedLinks);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<'sourceCopied' | 'dockCopied' | 'linkError' | 'linkExpired' | 'updated' | null>(null);
  const [manual, setManual] = useState<'source' | 'dock' | null>(null);

  useEffect(() => {
    let disposed = false;
    if (!keys || editing) void loadStreamSafeOverrides().then(result => { if (!disposed) setOverrides(result); });
    else void readStandalone(keys.dock, false).then(({ state }) => {
      if (!disposed) setOptions({ games: state.games ?? 'arknights', streamSafe: state.streamSafe, shuffle: state.shuffle, repeat: state.repeat });
    }).catch(error => {
      if (!disposed && error instanceof StandaloneError && error.status === 404) {
        setKeys(null);
        setMessage('linkExpired');
        try { localStorage.removeItem(KEY); } catch { /* No persisted link. */ }
      }
    });
    return () => { disposed = true; };
  }, [keys, editing]);

  const tracks = new Map(libraryTracks.map(track => [track.id, track]));
  const queueIds = queue.length ? queue.map(track => track.id) : videoId ? [videoId] : [];
  const choices = [
    { value: 'queue', label: text('overlay.queue'), ids: queueIds },
    { value: 'library', label: text('overlay.library'), ids: libraryTracks.map(track => track.id) },
    ...playlists.map(list => ({ value: 'saved-' + list.id, label: list.name, ids: list.tracks })),
  ];
  const selected = [...new Set(choices.find(row => row.value === choice)!.ids)];
  const supported = selected.filter(id => standaloneSupported(tracks.get(id)));
  const matching = supported.filter(id => gameAllowed(options.games, tracks.get(id)!));
  const playable = options.streamSafe ? matching.filter(id => !hasMusicClaimRisk(tracks.get(id)!, overrides)) : matching;
  const urls = {
    source: `${location.origin}/music-overlay?mode=standalone&layout=${layout}#${keys?.source}`,
    dock: `${location.origin}/music-dock#${keys?.dock}`,
  };
  async function copy(type: 'source' | 'dock') {
    setManual(null);
    setMessage(null);
    try { await navigator.clipboard.writeText(urls[type]); setMessage(type === 'source' ? 'sourceCopied' : 'dockCopied'); }
    catch { setManual(type); }
  }

  async function update() {
    setBusy(true);
    setManual(null);
    setMessage(null);
    try {
      if (keys && editing) {
        await replaceStandalone(keys.dock, { ...options, tracks: supported, volume });
        setEditing(false);
        setMessage('updated');
      } else if (keys) {
        await stopStandalone(keys.dock);
        setKeys(null);
        try { localStorage.removeItem(KEY); } catch { /* No persisted link. */ }
      } else {
        const next = await startStandalone({ ...options, tracks: supported, volume });
        setKeys(next);
        try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Keep this session in memory. */ }
      }
    } catch { setMessage('linkError'); }
    finally { setBusy(false); }
  }

  return <>
    {keys && !editing ? <>
      <div className={css.copy}>{text('overlay.obsSource')}</div>
      <div className={css.copy}>{text('overlay.obsDock')}</div>
      <div className={css.actions}>
        <button type="button" className="primary" onClick={() => void copy('source')}>{text('overlay.source')}</button>
        <button type="button" className="ghost" onClick={() => void copy('dock')}>{text('overlay.dock')}</button>
        <button type="button" className="ghost" disabled={busy} onClick={() => { setEditing(true); setManual(null); setMessage(null); }}>{text('overlay.edit')}</button>
        <button type="button" className="ghost" disabled={busy} onClick={update}>{text('overlay.revokeBoth')}</button>
      </div>
      {manual && <input className={css.field} readOnly aria-label={text(manual === 'source' ? 'overlay.url' : 'overlay.dockUrl')}
        value={urls[manual]} onFocus={event => event.target.select()} />}
    </> : <>
      <StyledSelect label={text('overlay.music')} value={choice} disabled={busy || !libraryTracks.length}
        options={choices.map(row => ({ ...row, disabled: !row.ids.length }))} onChange={setChoice} />
      <StandaloneOptions settings={options} disabled={busy}
        onChange={change => setOptions(current => ({ ...current, [change.type]: change.value }))} />
      {libraryTracks.length > 0 && <div className={css.copy}>{supported.length > STANDALONE_MAX_TRACKS ? text('overlay.tooMany', { count: STANDALONE_MAX_TRACKS }) : !supported.length ? text('overlay.noDirect') : !matching.length ? text('overlay.noGame') : !playable.length ? text('overlay.noSafe')
        : text('overlay.direct', { playable: playable.length, total: selected.length })}</div>}
      <div className={css.actions}>
        <button type="button" className="primary" disabled={busy || !playable.length || supported.length > STANDALONE_MAX_TRACKS}
          onClick={update}>{text(editing ? 'overlay.update' : 'overlay.create')}</button>
        {editing && <button type="button" className="ghost" disabled={busy} onClick={() => { setEditing(false); setMessage(null); }}>{text('overlay.cancel')}</button>}
      </div>
    </>}
    <div className={css.note} role="status">{message ? text(`overlay.${message}`) : text(editing ? 'overlay.changeNotice' : keys ? 'overlay.private' : 'overlay.aboutSetup')}</div>
  </>;
}
