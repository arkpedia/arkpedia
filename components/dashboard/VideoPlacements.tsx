import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import ModalDialog from '@/components/ui/ModalDialog';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { fetchVideoOEmbedInfo } from '@/lib/music/youtube';
import { parseVideoLink, videoKinds, videoWatchUrl, type VideoRow, type VideoTarget } from '@/lib/dashboard/videoPlacements';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import styles from './VideoPlacements.module.css';

const endpoint = '/api/dashboard/videos';
const sections: Record<VideoTarget['scope'], string> = {
  community: 'YouTube / Community', operator: 'Operator guides', ccb: 'Contingency Contract', hcm: 'Holographic Combat Matrix', event: 'Events',
};
const searchable = (text: string, query: string) => query.toLowerCase().trim().split(/\s+/).every(word => text.toLowerCase().includes(word));

function PlacementPicker({ targets, selected, onPick, label }: {
  targets: VideoTarget[]; selected: VideoTarget | null; onPick: (target: VideoTarget | null) => void; label: string;
}) {
  const id = useId();
  const [scope, setScope] = useState<VideoTarget['scope']>(selected?.scope ?? 'community');
  const [search, setSearch] = useState('');
  const options = targets.filter(t => t.scope === scope);
  const matching = options.filter(t => searchable(t.label + ' ' + t.id, search)).slice(0, 30);
  return <div className={styles.picker}>
    <div className={styles.pickerField}><span>Section</span>
      <StyledSelect label={label + ' section'} value={scope}
        options={(Object.keys(sections) as VideoTarget['scope'][]).filter(key => targets.some(t => t.scope === key))
          .map(value => ({ value, label: sections[value] }))}
        onChange={next => {
          setScope(next as VideoTarget['scope']); setSearch('');
          const choices = targets.filter(t => t.scope === next);
          onPick(choices.length === 1 ? choices[0] : null);
        }} />
    </div>
    {(options.length > 1 || (!selected && options.length === 1)) && <div className={styles.pickerField}><label htmlFor={id}>{label}</label><SearchInput id={id} label={label} value={search} placeholder={selected?.label ?? 'Search by name or stage'}
      onChange={value => { setSearch(value); onPick(null); }} suggestions={matching} suggestOnEmpty
      suggestLabel={'Matching ' + label.toLowerCase() + 's'} getKey={t => t.id} renderSuggestion={t => t.label}
      emptyText="No matching placements" onPick={target => { setSearch(''); onPick(target); }} /></div>}
  </div>;
}

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function loadJson<T>(request: typeof fetch, url: string, init?: RequestInit): Promise<T> {
  const response = await request(url, init);
  const data = await readDashboardJson<T>(response);
  if (!response.ok || !data) throw new RequestError(response.status, dashboardErrorMessage(response, data, 'Could not load or save videos'));
  return data;
}

function VideoForm({ source, targets, row, onClose, onReload, onSaved }: {
  source: VideoTarget; targets: VideoTarget[]; row: VideoRow | null; onClose: () => void; onReload: () => void;
  onSaved: (target: VideoTarget, message: string) => void;
}) {
  const request = useDashboardRequest();
  const [destination, setDestination] = useState<VideoTarget | null>(source);
  const [changePlacement, setChangePlacement] = useState(false);
  const [link, setLink] = useState(row ? videoWatchUrl(row) : '');
  const [title, setTitle] = useState(row?.title ?? '');
  const [creator, setCreator] = useState(row?.creator ?? '');
  const [kind, setKind] = useState(row?.kind ?? videoKinds(source.scope)[0]?.value ?? '');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const lastId = useRef(row?.videoId ?? '');
  const manual = useRef({ title: false, creator: false });
  const linkInput = useRef<HTMLInputElement>(null);
  const parsed = parseVideoLink(link.trim());
  const moving = destination && source.id !== destination.id;
  const name = row?.removed ? 'Restore video' : !row ? 'Add video' : 'Edit video';
  const fields = videoKinds(destination?.scope ?? source.scope);
  useEffect(() => () => { lastId.current = ''; }, []);

  function changeLink(value: string) {
    setLink(value); setError('');
    const id = parseVideoLink(value.trim())?.videoId ?? '';
    if (id === lastId.current) return;
    lastId.current = id;
    if (!manual.current.title) setTitle('');
    if (!manual.current.creator) setCreator('');
    if (!id) return;
    void fetchVideoOEmbedInfo(id).then(info => {
      if (lastId.current !== id) return;
      if (!manual.current.title && info.title) setTitle(info.title);
      if (!manual.current.creator && info.author) setCreator(info.author);
    });
  }

  function pickTarget(target: VideoTarget | null) {
    setDestination(target);
    if (target) {
      const kinds = videoKinds(target.scope);
      if (!kinds.some(k => k.value === kind)) setKind(kinds[0]?.value ?? '');
      setChangePlacement(false);
    }
  }

  async function save(action: 'save' | 'remove') {
    if (saving.current) return;
    const removing = action === 'remove';
    if (!removing && (!parsed || !destination || !title.trim())) {
      setError('Choose a placement and enter a valid YouTube link and a title.'); return;
    }
    if (removing && !row) return;
    const target = removing ? source : destination!;
    const command = removing
      ? { action, target: source.id, videoId: row!.videoId, revision: row!.revision }
      : { action: !row ? 'add' : moving ? 'move' : 'save', target: row ? source.id : target.id,
        ...(moving && row ? { destination: target.id } : {}), videoId: row?.videoId ?? parsed!.videoId,
        revision: row?.revision ?? 0, value: { ...parsed!, title: title.trim(), creator: creator.trim(), kind } };
    setError(''); saving.current = true; setBusy(true);
    try {
      const saved = await loadJson<{ pending?: string[] }>(request, endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
      const notice = removing ? 'Video removed.' : moving && row ? 'Video moved to ' + target.label + '.' : row?.removed ? 'Video restored.' : 'Video saved.';
      onSaved(target, saved.pending?.length ? notice + ' The public page will update on its next refresh.' : notice);
    } catch (e) {
      setConflict(e instanceof RequestError && e.status === 409);
      setError(e instanceof Error ? e.message : 'Could not save this video.');
    } finally { saving.current = false; setBusy(false); }
  }

  return <ModalDialog ariaLabel={name} onClose={onClose} dismissible={!busy} initialFocusRef={linkInput} className={styles.dialog}>
    <div className={styles.heading}><h2 className="section-title">{name}</h2><button type="button" className="ghost btn-sm" onClick={onClose} disabled={busy}>Close</button></div>
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); void save('save'); }}>
      <fieldset disabled={busy} className={styles.fields}>
        <div className={styles.placement}>
          <span className="label-tag">Placement</span>
          {changePlacement ? <><PlacementPicker targets={targets} selected={destination} label="Destination" onPick={pickTarget} />
            <button type="button" className="ghost btn-sm" onClick={() => pickTarget(source)}>Keep original placement</button></>
            : <div className={styles.heading}><strong>{destination?.label}</strong>
              {!row?.removed && <button type="button" className="ghost btn-sm" onClick={() => setChangePlacement(true)}>Change placement</button>}</div>}
        </div>
        <label>YouTube URL<input type="text" inputMode="url" ref={linkInput} readOnly={row?.removed} required autoComplete="off" placeholder="https://www.youtube.com/watch?v=…" value={link} onChange={e => changeLink(e.target.value)} /></label>
        <label>Title<input required maxLength={500} type="text" value={title} onChange={e => { manual.current.title = true; setTitle(e.target.value); }} /></label>
        <div className={styles.columns}><label>Creator<input maxLength={200} type="text" value={creator} onChange={e => { manual.current.creator = true; setCreator(e.target.value); }} /></label>
          <div className={styles.pickerField}><span>Category</span>
            <StyledSelect label="Category" value={kind} options={fields} onChange={setKind} /></div></div>
        {error && <p role="alert" className="notice">{error}</p>}
        {conflict && <button type="button" className="ghost btn-sm" onClick={onReload}>Discard edits and reload</button>}
        <div className={styles.actions}>
          <button type="submit" className="primary btn-sm" disabled={!parsed || !destination || !title.trim() || changePlacement}>{busy ? 'Saving…' : row?.removed ? 'Restore video' : moving && row ? 'Move video' : 'Save video'}</button>
          <button type="button" className="ghost btn-sm" onClick={onClose}>Cancel</button>
          {row && !row.removed && <button type="button" className={'ghost btn-sm ' + styles.remove} onClick={() => void save('remove')}>Remove from placement</button>}
        </div>
      </fieldset>
    </form>
  </ModalDialog>;
}

export default function VideoPlacements({ initialTarget }: { initialTarget?: string }) {
  const request = useDashboardRequest();
  const [targets, setTargets] = useState<VideoTarget[]>([]);
  const [selected, setSelected] = useState<VideoTarget | null>(null);
  const [list, setList] = useState<{ target: VideoTarget; rows: VideoRow[] } | null>(null);
  const [search, setSearch] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const [limit, setLimit] = useState(30);
  const [form, setForm] = useState<{ row: VideoRow | null } | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [pickerVersion, setPickerVersion] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError('');
    loadJson<{ targets: VideoTarget[]; unavailable?: string[] }>(request, endpoint, { signal: abort.signal, cache: 'no-store' })
      .then(data => {
        if (abort.signal.aborted) return;
        setTargets(data.targets);
        setUnavailable(data.unavailable ?? []);
        const target = initialTarget
          ? data.targets.find(t => t.id === initialTarget)
            ?? data.targets.find(t => t.scope === 'operator' && 'operator:' + t.label === initialTarget)
          : data.targets.find(t => t.scope === 'community') ?? data.targets[0];
        setSelected(target ?? null);
        if (initialTarget && !target) setMessage('The linked placement is unavailable. Choose a placement to continue.');
        setPickerVersion(n => n + 1);
      })
      .catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [request, catalogRetry, initialTarget]);

  useEffect(() => {
    if (!selected) return;
    const abort = new AbortController();
    setError(''); setList(null);
    loadJson<{target: VideoTarget; rows: VideoRow[]}>(request, endpoint + '?' + new URLSearchParams({ target: selected.id }), { signal: abort.signal, cache: 'no-store' })
      .then(data => { if (!abort.signal.aborted) setList(data); })
      .catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [request, selected, refresh]);

  function select(target: VideoTarget | null) {
    if (target?.id !== selected?.id) setList(null);
    setSelected(target); setSearch(''); setShowRemoved(false); setLimit(30); setMessage(''); setError('');
  }
  const rows = selected && selected.id === list?.target.id ? list.rows : null;
  const removed = rows?.filter(r => r.removed).length ?? 0;
  const matches = rows?.filter(row => (!row.removed || showRemoved) && searchable([row.title, row.creator, row.videoId].join(' '), search)) ?? [];
  return <section className={styles.workspace} aria-label="Video placements">
    <div className={styles.heading}><h2 className="section-title">Videos</h2>
      <button type="button" className="primary btn-sm" disabled={!selected || !rows} onClick={() => setForm({ row: null })}>Add video</button></div>
    {targets.length > 0 && <PlacementPicker key={pickerVersion} targets={targets} selected={selected} label="Placement" onPick={select} />}
    {unavailable.length > 0 && <div className={styles.actions}><p role="status">Could not load {unavailable.join(', ')}.</p><button className="ghost btn-sm" type="button" onClick={() => setCatalogRetry(n => n + 1)}>Retry placements</button></div>}
    {message && <p role="status" className="notice">{message}</p>}
    {error && <div className={styles.actions}><p role="alert">{error}</p><button type="button" className="ghost btn-sm" onClick={() => targets.length ? setRefresh(n => n + 1) : setCatalogRetry(n => n + 1)}>Retry</button></div>}
    {selected && <div className={'panel ' + styles.list}>
      <div className={styles.heading}><h3 className="section-title">{selected.label}</h3>
        {rows && <span className="hint">{rows.length - removed} videos</span>}</div>
      {rows && (rows.length > 0 || search) && <div className={styles.filters}>
        <SearchInput label="Filter videos" placeholder="Filter by title, creator or video ID" value={search} onChange={q => { setSearch(q); setLimit(30); }} />
        {removed > 0 && <label className="check"><input type="checkbox" checked={showRemoved} onChange={e => setShowRemoved(e.target.checked)} />Show removed ({removed})</label>}
      </div>}
      {rows && matches.length > 0 && <ul className={styles.rows}>{matches.slice(0, limit).map(row => <li key={row.videoId}>
        <div className={styles.video + ' reading-copy'}><a href={videoWatchUrl(row)} target="_blank" rel="noreferrer">{row.title || row.videoId} ↗</a>
          <span className="hint">{[row.creator, videoKinds(selected.scope).find(k => k.value === row.kind)?.label ?? row.kind, row.removed ? 'Removed' : ''].filter(Boolean).join(' · ')}</span></div>
        <button type="button" className="ghost btn-sm" aria-label={(row.removed ? 'Restore ' : 'Edit ') + (row.title || row.videoId)} onClick={() => setForm({ row })}>{row.removed ? 'Restore' : 'Edit'}</button>
      </li>)}</ul>}
      {rows && matches.length === 0 && <p className="hint">{search ? 'No videos match this search.' : 'No videos in this placement.'}</p>}
      {!rows && !error && <p role="status" className="hint">Loading videos…</p>}
      <LoadOnScroll shown={Math.min(limit, matches.length)} total={matches.length} onMore={() => setLimit(n => n + 30)} />
    </div>}
    {!selected && !error && <p className="hint">{targets.length ? 'Choose a placement to see its videos.' : 'Loading placements…'}</p>}
    {form && selected && <VideoForm source={selected} targets={targets} row={form.row} onClose={() => setForm(null)}
      onReload={() => { setForm(null); setRefresh(n => n + 1); }}
      onSaved={(target, notice) => { setForm(null); select(target); setPickerVersion(n => n + 1); setMessage(notice); setRefresh(n => n + 1); }} />}
  </section>;
}
