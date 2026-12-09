import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Image from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import ReorderHandle from '@/components/ui/ReorderHandle';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import ModalDialog from '@/components/ui/ModalDialog';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { useListReorder } from '@/components/ui/useListReorder';
import { fetchVideoOEmbedInfo } from '@/lib/music/youtube';
import { parseVideoLink, videoKinds, videoWatchUrl, type VideoDocument, type VideoRow, type VideoTarget } from '@/lib/dashboard/videoPlacements';
import type { SearchableOperatorRecord } from '@/lib/operators/operatorSearch';
import { ADMIN_ICON, EmptyState, IconAction, Skeleton, StatusPill } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { OperatorFace, useOperatorFaces } from './admin/OperatorFace';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import styles from './VideoPlacements.module.css';

const endpoint = '/api/dashboard/videos';
const sections: Record<VideoTarget['scope'], string> = {
  community: 'YouTube / Community', operator: 'Operator guides', ccb: 'Contingency Contract', hcm: 'Holographic Combat Matrix', event: 'Events',
};
const TEXT = {
  title: 'Videos',
  add: 'Add video',
  loadingPlacements: 'Loading placements…',
  loadingVideos: 'Loading videos…',
  choose: 'Choose a placement to see its videos.',
  unavailable: 'The linked placement is unavailable. Choose a placement to continue.',
  noMatch: 'No videos match this search.',
  emptyTitle: 'No videos here yet',
  emptyBody: 'Add a YouTube link and it appears in this placement on the site.',
  edited: 'Edited',
  editedTitle: 'Added or changed in Admin.',
  removed: 'Removed',
  pending: 'The public page shows it after its next refresh.',
  clearSearchToReorder: 'Clear search to reorder.',
  orderSaved: 'Video order saved.',
} as const;

type Faces = ReadonlyMap<string, SearchableOperatorRecord>;

const SCOPE_GLYPH: Record<VideoTarget['scope'], ReactNode> = {
  community: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3V9Z" /></>,
  operator: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
  ccb: <><path d="M12 3 4 7.500v9L12 21l8-4.500v-9L12 3Z" /><path d="M12 8v5" /><path d="M12 16v.01" /></>,
  hcm: <><rect x="4" y="4" width="7" height="7" /><rect x="13" y="4" width="7" height="7" /><rect x="4" y="13" width="7" height="7" /><rect x="13" y="13" width="7" height="7" /></>,
  event: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16" /><path d="M9 3v4M15 3v4" /></>,
};

/** A placement's picture: the operator's face, or its section's glyph where the
 *  placement has no published art of its own (stages, events, the community page). */
function TargetArt({ target, faces, size }: { target: VideoTarget; faces: Faces; size: number }) {
  if (target.scope === 'operator') return <OperatorFace record={faces.get(target.label)} size={size} />;
  return <span className={styles.glyph} style={{ width: size, height: size }} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" strokeLinejoin="round">{SCOPE_GLYPH[target.scope]}</svg>
  </span>;
}

const thumbnail = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

const searchable = (text: string, query: string) => query.toLowerCase().trim().split(/\s+/).every(word => text.toLowerCase().includes(word));

function PlacementPicker({ targets, selected, onPick, label, faces }: {
  targets: VideoTarget[]; selected: VideoTarget | null; onPick: (target: VideoTarget | null) => void; label: string; faces: Faces;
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
      suggestLabel={'Matching ' + label.toLowerCase() + 's'} getKey={t => t.id}
      renderSuggestion={t => <span className={styles.suggestion}><TargetArt target={t} faces={faces} size={28} />{t.label}</span>}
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

function VideoForm({ source, targets, row, faces, onClose, onReload, onSaved }: {
  source: VideoTarget; targets: VideoTarget[]; row: VideoRow | null; faces: Faces; onClose: () => void; onReload: () => void;
  onSaved: (target: VideoTarget, message: string, pending: boolean) => void;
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
      onSaved(target, notice, !!saved.pending?.length);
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
          {changePlacement ? <><PlacementPicker targets={targets} selected={destination} label="Destination" onPick={pickTarget} faces={faces} />
            <button type="button" className="ghost btn-sm" onClick={() => pickTarget(source)}>Keep original placement</button></>
            : <div className={styles.heading}><span className={styles.suggestion}>{destination && <TargetArt target={destination} faces={faces} size={28} />}<strong>{destination?.label}</strong></span>
              {!row?.removed && <button type="button" className="ghost btn-sm" onClick={() => setChangePlacement(true)}>Change placement</button>}</div>}
        </div>
        {parsed && <div className={styles.preview}>
          <Image className={styles.thumb} src={thumbnail(parsed.videoId)} alt="" width={160} height={90} />
          <div className={styles.video}><strong>{title || parsed.videoId}</strong>{creator && <span className="hint">{creator}</span>}</div>
        </div>}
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
  const notify = useAdminNotify();
  const faces = useOperatorFaces();
  const [targets, setTargets] = useState<VideoTarget[]>([]);
  const [selected, setSelected] = useState<VideoTarget | null>(null);
  const [list, setList] = useState<VideoDocument | null>(null);
  const [search, setSearch] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const [limit, setLimit] = useState(30);
  const [form, setForm] = useState<{ row: VideoRow | null } | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [announced, setAnnounced] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [pickerVersion, setPickerVersion] = useState(0);
  const [reordering, setReordering] = useState(false);
  const reorderingRef = useRef(false);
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
        if (initialTarget && !target) setMessage(TEXT.unavailable);
        setPickerVersion(n => n + 1);
      })
      .catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [request, catalogRetry, initialTarget]);

  useEffect(() => {
    if (!selected) return;
    const abort = new AbortController();
    setError(''); setList(null);
    loadJson<VideoDocument>(request, endpoint + '?' + new URLSearchParams({ target: selected.id }), { signal: abort.signal, cache: 'no-store' })
      .then(data => { if (!abort.signal.aborted) setList(data); })
      .catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [request, selected, refresh]);

  const rows = selected && selected.id === list?.target.id ? list.rows : null;
  const activeRows = rows?.filter(r => !r.removed) ?? [];
  const removed = (rows?.length ?? 0) - activeRows.length;
  const canReorder = !!rows && !search.trim() && activeRows.length >= 2;
  const matches = rows?.filter(row => (!row.removed || showRemoved) && searchable([row.title, row.creator, row.videoId].join(' '), search)) ?? [];

  async function reorderVideos(from: number, to: number) {
    if (!selected || !list || list.target.id !== selected.id || !canReorder || reorderingRef.current || from === to) return;
    const active = list.rows.filter(row => !row.removed);
    const removedRows = list.rows.filter(row => row.removed);
    if (from < 0 || to < 0 || from >= active.length || to >= active.length) return;
    const nextActive = [...active];
    const [moved] = nextActive.splice(from, 1);
    nextActive.splice(to, 0, moved);
    const previous = list;
    const target = selected;
    const expectedRevision = list.orderRevision ?? 0;
    setList({ ...list, rows: [...nextActive, ...removedRows] });
    setError(''); setMessage('');
    reorderingRef.current = true; setReordering(true);
    try {
      const saved = await loadJson<{ orderRevision?: number; pending?: string[] }>(request, endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reorder', target: target.id, revision: expectedRevision, videoIds: nextActive.map(row => row.videoId) }),
      });
      const nextRevision = saved.orderRevision ?? expectedRevision + 1;
      setList(current => current && current.target.id === target.id ? { ...current, orderRevision: nextRevision } : current);
      const pending = !!saved.pending?.length;
      setAnnounced(pending ? TEXT.orderSaved + ' ' + TEXT.pending : TEXT.orderSaved);
      notify({ tone: pending ? 'info' : 'success', title: TEXT.orderSaved.replace(/\.$/, ''), detail: pending ? target.label + ' · ' + TEXT.pending : target.label });
    } catch (e) {
      setList(current => current && current.target.id === target.id ? previous : current);
      const msg = e instanceof Error ? e.message : 'Could not save video order.';
      setError(msg);
      notify({ tone: 'error', title: 'Could not save video order', detail: msg });
    } finally {
      reorderingRef.current = false; setReordering(false);
    }
  }

  const drag = useListReorder((from, to) => { void reorderVideos(from, to); }, list?.rows, { scrollPage: true });

  function select(target: VideoTarget | null) {
    drag.cancel();
    if (target?.id !== selected?.id) setList(null);
    setSelected(target); setSearch(''); setShowRemoved(false); setLimit(30); setMessage(''); setAnnounced(''); setError('');
  }
  const kindLabel = (row: VideoRow) => videoKinds(selected!.scope).find(k => k.value === row.kind)?.label ?? row.kind;
  return <section className={styles.workspace} aria-label="Video placements">
    <div className={styles.heading}><h2 className="section-title">{TEXT.title}</h2>
      <button type="button" className="primary btn-sm" disabled={!selected || !rows} onClick={() => setForm({ row: null })}>{TEXT.add}</button></div>
    {targets.length > 0 && <PlacementPicker key={pickerVersion} targets={targets} selected={selected} label="Placement" onPick={select} faces={faces} />}
    {unavailable.length > 0 && <div className={styles.actions}><p role="status">Could not load {unavailable.join(', ')}.</p><button className="ghost btn-sm" type="button" onClick={() => setCatalogRetry(n => n + 1)}>Retry placements</button></div>}
    {message && <p role="status" className="notice">{message}</p>}
    {announced && <p role="status" className="visually-hidden">{announced}</p>}
    {error && <div className={styles.actions}><p role="alert">{error}</p><button type="button" className="ghost btn-sm" onClick={() => targets.length ? setRefresh(n => n + 1) : setCatalogRetry(n => n + 1)}>Retry</button></div>}
    {selected && <div className={'panel ' + styles.list}>
      <div className={styles.placementHead}>
        <TargetArt target={selected} faces={faces} size={48} />
        <div className={styles.video}><h3 className="section-title">{selected.label}</h3>
          <span className="hint">{[selected.label === sections[selected.scope] ? '' : sections[selected.scope],
            rows ? (rows.length - removed) + (rows.length - removed === 1 ? ' video' : ' videos') : ''].filter(Boolean).join(' · ')}</span></div>
      </div>
      {rows && (rows.length > 0 || search) && <div className={styles.filters}>
        <SearchInput label="Filter videos" placeholder="Filter by title, creator or video ID" value={search} onChange={q => { drag.cancel(); setSearch(q); setLimit(30); }} />
        {removed > 0 && <label className="check"><input type="checkbox" checked={showRemoved} onChange={e => setShowRemoved(e.target.checked)} />Show removed ({removed})</label>}
        {search.trim() && activeRows.length >= 2 && <span className="hint">{TEXT.clearSearchToReorder}</span>}
      </div>}
      {rows && matches.length > 0 && <div className={styles.rows} role="list" data-reorder-list ref={drag.list}>{matches.slice(0, limit).map((row, index) => {
        const draggableRow = canReorder && !row.removed;
        const dropSide = draggableRow ? drag.dropSide(index) : null;
        const label = row.title || row.videoId;
        return <div key={row.videoId} role="listitem" data-removed={row.removed || undefined}
          data-display-pos={draggableRow ? index : undefined}
          draggable={draggableRow && !reordering}
          onDragStart={draggableRow && !reordering ? event => drag.startNative(event, index, label) : undefined}
          onDragEnd={draggableRow ? drag.cancel : undefined}
          className={`${styles.row}${canReorder ? ' ' + styles.rowReorderable : ''}${draggableRow ? ' reorder-row' : ''}${draggableRow && drag.dragPos === index ? ' dragging' : ''}${dropSide ? ' drop-' + dropSide : ''}`}>
          {canReorder && (draggableRow
            ? <ReorderHandle className={styles.grip} aria-label={'Reorder ' + label} title="Drag or use arrow keys to reorder"
                disabled={reordering}
                onPointerDown={event => { if (!reordering) drag.startPointer(event, index, label); }}
                onMoveUp={index > 0 ? () => drag.move(index, index - 1) : undefined}
                onMoveDown={index + 1 < activeRows.length ? () => drag.move(index, index + 1) : undefined} />
            : <span aria-hidden="true" />)}
          <Image className={styles.thumb} src={thumbnail(row.videoId)} alt="" width={128} height={72} />
          <div className={styles.video + ' reading-copy'}><a href={videoWatchUrl(row)} target="_blank" rel="noreferrer">{label} <ExternalLinkIcon /></a>
            <span className={styles.meta}>
              <span className="hint">{[row.creator, kindLabel(row)].filter(Boolean).join(' · ')}</span>
              {row.removed ? <StatusPill tone="muted">{TEXT.removed}</StatusPill>
                : row.customized && <span title={TEXT.editedTitle}><StatusPill tone="edited">{TEXT.edited}</StatusPill></span>}
            </span></div>
          <IconAction label={(row.removed ? 'Restore ' : 'Edit ') + label} tip={row.removed ? 'Restore' : 'Edit'}
            icon={row.removed ? ADMIN_ICON.restore : ADMIN_ICON.edit} onClick={() => setForm({ row })} />
        </div>;
      })}</div>}
      {rows && matches.length === 0 && (search ? <p className="hint">{TEXT.noMatch}</p>
        : <EmptyState title={TEXT.emptyTitle}>{TEXT.emptyBody}</EmptyState>)}
      {!rows && !error && <>
        <div className={styles.rows} aria-hidden="true">{Array.from({ length: 4 }, (_, i) => <div key={i} className={styles.row}>
          <Skeleton width={128} height={72} /><Skeleton width="60%" height={18} /><span /></div>)}</div>
        <p role="status" className="visually-hidden">{TEXT.loadingVideos}</p>
      </>}
      <LoadOnScroll shown={Math.min(limit, matches.length)} total={matches.length} onMore={() => setLimit(n => n + 30)} />
    </div>}
    {!selected && !error && <p className="hint">{targets.length ? TEXT.choose : TEXT.loadingPlacements}</p>}
    {drag.feedback}
    {form && selected && <VideoForm source={selected} targets={targets} row={form.row} faces={faces} onClose={() => setForm(null)}
      onReload={() => { setForm(null); setRefresh(n => n + 1); }}
      onSaved={(target, notice, pending) => {
        setForm(null); select(target); setPickerVersion(n => n + 1); setRefresh(n => n + 1);
        // The server answered: say it where the editor is looking and keep it behind the bell.
        setAnnounced(pending ? notice + ' ' + TEXT.pending : notice);
        notify({ tone: pending ? 'info' : 'success', title: notice.replace(/\.$/, ''), detail: pending ? target.label + ' · ' + TEXT.pending : target.label });
      }} />}
  </section>;
}
