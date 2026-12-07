import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import ModalDialog from '@/components/ui/ModalDialog';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { useContentUrl } from '@/lib/content/context';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH, type MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { BUILT_IN_RULES_ONLY, claimRiskReasons, hasMusicClaimRisk, type ClaimRiskReason, type StreamSafeVerdict } from '@/lib/music/claimRisk';
import type { StreamSafeEdit } from '@/lib/dashboard/musicStreamSafe';
import { STREAM_SAFE_NOTE_MAX } from '@/lib/music/streamSafeOverrides';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import styles from './MusicMetadata.module.css';

const endpoint = '/api/dashboard/music';

/* Every string the tab shows, in one place, for the site-language layer to replace later. */
const TEXT = {
  title: 'Music',
  intro: 'Search the music catalogue and set how each song behaves in the player’s Stream-safe mode. Auto follows the built-in rules; Hidden and Plays override them for every reader within a few minutes, with no release.',
  search: 'Search songs',
  searchPlaceholder: 'Title, artist, album or ID',
  loading: 'Loading the music catalogue…',
  empty: 'No songs match.',
  views: { all: 'All songs', hidden: 'Hidden in Stream-safe', edited: 'Set by editors' },
  hidden: 'Hidden in Stream-safe',
  plays: 'Plays in Stream-safe',
  verdicts: { auto: 'Auto', blocked: 'Hidden', cleared: 'Plays' },
  verdictHelp: {
    auto: 'Follow the built-in rules below.',
    blocked: 'Hide from Stream-safe mode, e.g. after a claim was reported.',
    cleared: 'Play in Stream-safe mode even if a rule flags it, e.g. a claim was released.',
  },
  reasons: {
    'catalogue-flag': 'Flagged in the catalogue (its copyright field or a rule below)',
    'cleared-recording': 'Cleared recording in the built-in list',
    'listed-recording': 'Reported recording (Monster Siren ID list)',
    'listed-video': 'Reported YouTube upload',
    'flagged-artist': 'Credited artist on the claim list',
  } satisfies Record<ClaimRiskReason, string>,
  noRule: 'No built-in rule applies.',
  note: 'Note for editors (not shown to readers)',
  save: 'Save',
  close: 'Close',
  edit: 'Edit',
  saved: 'Saved. Readers get it within a few minutes, at their next page load.',
  savedSlow: 'Saved. The cached copy could not be cleared, so readers may wait a few minutes longer.',
} as const;

type Verdict = StreamSafeVerdict | 'auto';
type View = keyof typeof TEXT.views;

function baseRuleHides(song: MusicCatalogueSong) {
  return hasMusicClaimRisk(song, BUILT_IN_RULES_ONLY);
}

function hiddenNow(song: MusicCatalogueSong, edit: StreamSafeEdit | undefined) {
  return edit?.verdict ? edit.verdict === 'blocked' : baseRuleHides(song);
}

function Status({ hidden }: { hidden: boolean }) {
  return <span className={hidden ? styles.hidden : styles.plays}>{hidden ? TEXT.hidden : TEXT.plays}</span>;
}

function SongDialog({ song, edit, onClose, onSaved }: {
  song: MusicCatalogueSong; edit: StreamSafeEdit | undefined; onClose: () => void; onSaved: (edit: StreamSafeEdit, message: string) => void;
}) {
  const request = useDashboardRequest();
  const [verdict, setVerdict] = useState<Verdict>(edit?.verdict ?? 'auto');
  const [note, setNote] = useState(edit?.note ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const reasons = claimRiskReasons(song);
  const unchanged = verdict === (edit?.verdict ?? 'auto') && note.trim() === (edit?.note ?? '');
  const ruleHides = baseRuleHides(song);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || unchanged) return;
    setBusy(true); setError('');
    try {
      const response = await request(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId: song.id, verdict: verdict === 'auto' ? null : verdict, note, revision: edit?.revision ?? 0 }),
      });
      const data = await readDashboardJson<StreamSafeEdit & { refreshed?: boolean }>(response);
      if (!response.ok || !data) throw new Error(dashboardErrorMessage(response, data, 'Could not save this song'));
      const { refreshed, ...saved } = data;
      onSaved(saved, refreshed === false ? TEXT.savedSlow : TEXT.saved);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this song');
      setBusy(false);
    }
  }

  return <ModalDialog ariaLabel={song.title} onClose={onClose} dismissible={!busy} initialFocusRef={first} className={styles.dialog}>
    <div className={styles.heading}><h2 className="section-title">{song.title}</h2>
      <button ref={first} type="button" className="ghost btn-sm" onClick={onClose} disabled={busy}>{TEXT.close}</button></div>
    <dl className={styles.meta}>
      {song.altTitle && <><dt>Also titled</dt><dd>{song.altTitle}</dd></>}
      <dt>Artist</dt><dd>{song.artist || '—'}</dd>
      <dt>Album</dt><dd>{song.album || '—'}{song.albumOriginal ? ` (${song.albumOriginal})` : ''}</dd>
      <dt>Game</dt><dd>{song.game === 'endfield' ? 'Arknights: Endfield' : 'Arknights'}</dd>
      <dt>Track ID</dt><dd><code>{song.id}</code></dd>
      {song.cid && <><dt>Monster Siren</dt><dd><a href={`https://monster-siren.hypergryph.com/music/${song.cid}`} target="_blank" rel="noreferrer">{song.cid} ↗</a></dd></>}
      {!song.id.startsWith('msr:') && <><dt>YouTube</dt><dd><a href={`https://www.youtube.com/watch?v=${song.id}`} target="_blank" rel="noreferrer">{song.id} ↗</a></dd></>}
      <dt>Built-in rules</dt><dd>
        <Status hidden={ruleHides} />
        {reasons.length ? <ul className={styles.reasons}>{reasons.map(r => <li key={r.reason}>{TEXT.reasons[r.reason]}{r.detail ? `: ${r.detail}` : ''}</li>)}</ul>
          : <p className="hint">{TEXT.noRule}</p>}
      </dd>
      {edit && <><dt>Last set</dt><dd>{new Date(edit.updatedAt).toLocaleString()} by {edit.editor}</dd></>}
    </dl>
    <form onSubmit={save} className={styles.fields}>
      <fieldset disabled={busy} className={styles.fields}>
        <legend className="section-title">Stream-safe</legend>
        <SegmentedControl label="Stream-safe" value={verdict} onChange={setVerdict}
          options={(['auto', 'blocked', 'cleared'] as const).map(value => ({ value, label: TEXT.verdicts[value] }))} />
        <p className="hint">{TEXT.verdictHelp[verdict]}</p>
        <label className={styles.note}>{TEXT.note}
          <textarea rows={3} maxLength={STREAM_SAFE_NOTE_MAX} value={note} onChange={e => setNote(e.target.value)} /></label>
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}><button type="submit" className="primary btn-sm" disabled={busy || unchanged}>{TEXT.save}</button></div>
      </fieldset>
    </form>
  </ModalDialog>;
}

export default function MusicMetadata() {
  const request = useDashboardRequest();
  const contentUrl = useContentUrl();
  const [songs, setSongs] = useState<MusicCatalogueSong[] | null>(null);
  const [edits, setEdits] = useState<Map<string, StreamSafeEdit>>(new Map());
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('all');
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const catalogueUrl = contentUrl(MUSIC_CATALOGUE_PATH);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void Promise.all([
      loadMusicCatalogue(catalogueUrl, controller.signal),
      request(endpoint, { signal: controller.signal }).then(async response => {
        const data = await readDashboardJson<{ edits: StreamSafeEdit[] }>(response);
        if (!response.ok || !data) throw new Error(dashboardErrorMessage(response, data, 'Could not load the Stream-safe settings'));
        return data.edits;
      }),
    ]).then(([catalogue, saved]) => {
      setSongs(catalogue);
      setEdits(new Map(saved.map(edit => [edit.trackId, edit])));
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load the music catalogue');
    });
    return () => controller.abort();
  }, [catalogueUrl, request, retry]);

  const counts = useMemo(() => songs ? {
    all: songs.length,
    hidden: songs.filter(song => hiddenNow(song, edits.get(song.id))).length,
    edited: songs.filter(song => edits.get(song.id)?.verdict).length,
  } : null, [songs, edits]);
  const matches = useMemo(() => (songs ?? []).filter(song => {
    const edit = edits.get(song.id);
    if (view === 'hidden' && !hiddenNow(song, edit)) return false;
    if (view === 'edited' && !edit?.verdict) return false;
    const query = search.trim();
    return !query || matchesSearch([song.title, song.altTitle, song.artist, song.album, song.albumOriginal, song.id, song.cid].filter(Boolean).join(' '), query);
  }), [songs, edits, view, search]);
  useEffect(() => { setLimit(50); }, [search, view]);
  const active = open ? songs?.find(song => song.id === open) : undefined;

  return <section className={styles.workspace} aria-label="Music">
    <div className={styles.heading}><h2 className="section-title">{TEXT.title}</h2></div>
    <p className="hint">{TEXT.intro}</p>
    {error && <div className={styles.actions}><p role="alert">{error}</p><button type="button" className="ghost btn-sm" onClick={() => setRetry(n => n + 1)}>Retry</button></div>}
    {!songs && !error && <p role="status">{TEXT.loading}</p>}
    {songs && counts && <>
      <div className={styles.filters}>
        <SearchInput label={TEXT.search} placeholder={TEXT.searchPlaceholder} value={search} onChange={setSearch} />
        <SegmentedControl label="Show" value={view} onChange={setView}
          options={(Object.keys(TEXT.views) as View[]).map(value => ({ value, label: TEXT.views[value], count: counts[value] }))} />
      </div>
      {status && <p role="status">{status}</p>}
      {matches.length === 0 ? <p className="hint">{TEXT.empty}</p> : <ul className={styles.rows}>{matches.slice(0, limit).map(song => {
        const edit = edits.get(song.id);
        return <li key={song.id}>
          <div className={styles.song}>
            <strong>{song.title}</strong>
            <span className="hint">{[song.artist, song.album].filter(Boolean).join(' · ') || song.id}</span>
          </div>
          <div className={styles.state}>
            <Status hidden={hiddenNow(song, edit)} />
            <span className="hint">{edit?.verdict ? `Set: ${TEXT.verdicts[edit.verdict]}` : TEXT.verdicts.auto}</span>
          </div>
          <button type="button" className="ghost btn-sm" onClick={() => { setStatus(''); setOpen(song.id); }} aria-label={`${TEXT.edit} ${song.title}`}>{TEXT.edit}</button>
        </li>;
      })}</ul>}
      <LoadOnScroll shown={Math.min(limit, matches.length)} total={matches.length} onMore={() => setLimit(n => n + 50)} />
    </>}
    {active && <SongDialog song={active} edit={edits.get(active.id)} onClose={() => setOpen(null)}
      onSaved={(saved, message) => {
        setEdits(current => new Map(current).set(saved.trackId, saved));
        setOpen(null); setStatus(`${active.title}: ${message}`);
      }} />}
  </section>;
}
