import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ContentContext } from '@/lib/content/context';
import type { ContentRelease } from '@/lib/content/types';
import type { CampaignEdit } from '@/lib/dashboard/campaignStore';
import { isLootBar, lootBarPool } from '@/lib/sponsors/lootBar';
import { samePlacements, type CampaignSchedule } from '@/lib/sponsors/campaignSchedule';
import type { Edition } from '@/lib/edition/editions';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { campaignEdition, SPONSOR_PLACEMENTS, type SponsorArtwork, type SponsorCampaign } from '@/lib/sponsors/campaigns';
import { campaignLabel, SITE_LABEL, SITE_OPTIONS } from './campaignLabel';
import CampaignHistory from './CampaignHistory';
import { dashboardErrorMessage, formatLocalTimePreview, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import ArtworkPreview from './ArtworkPreview';
import { ADMIN_ICON, IconAction, SaveBar, StatusPill, StepTrack, type PillTone, type TrackStep } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import { ContentImg } from '@/components/content/ContentImage';
import StyledSelect from '@/components/ui/StyledSelect';
import { loadAssetImage } from '@/lib/assets/assetRetry';
import styles from './CampaignEditor.module.css';

export interface Catalog extends CampaignSchedule { release?: ContentRelease | null; base: SponsorCampaign[]; edits: CampaignEdit[]; groups: Record<string, string> }
type SaveAction = 'save' | 'restore' | 'remove';
const blankArt: SponsorArtwork = { image: '', width: 0, height: 0, alt: '' };
const blank: SponsorCampaign = { ...blankArt, id: '', sponsor: '', status: 'draft', url: '', placements: [...SPONSOR_PLACEMENTS], mainArtwork: null, startAt: null, endAt: null };
/** Endfield has a homepage and page headers, no Support page. */
const blankFor = (site: Edition): SponsorCampaign => site === 'endfield' ? { ...blank, edition: site, placements: ['header', 'home'] } : blank;

const TEXT = {
  intro: 'Sponsor banners on the homepage, the page banner, the mobile menu and the Support page, for Arkpedia and the Endfield site apart. A saved change reaches open pages within about two minutes.',
  noneHere: 'No campaigns on this site yet. Fill in the draft to add the first.',
  campaigns: 'Campaigns',
  newDraft: 'New draft',
  refresh: 'Refresh',
  refreshing: 'Refreshing…',
  duplicate: 'Duplicate',
  history: 'History',
  removedSuffix: ' (removed)',
  stands: 'Where this campaign stands',
  stepDraft: 'Draft',
  stepScheduled: 'Scheduled',
  stepLive: 'Live',
  stepEnded: 'Ended',
  where: 'Where it shows',
  placements: 'Placements',
  notShown: 'Not shown here',
  noArt: 'No artwork yet',
  when: 'When it runs',
  subjectNew: 'New draft',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  discard: 'Discard edits',
  saving: 'Saving…',
  restore: 'Restore published version',
  remove: 'Remove campaign',
  noticeRemoved: 'Campaign removed',
  noticeRestored: 'Published version restored',
  noticeDraft: (name: string) => `${name}: draft saved`,
  noticeWaiting: (name: string) => `${name}: saved, waiting for Global dates`,
  noticeSaved: (name: string) => `${name} saved`,
  noticeSavedDetail: 'Open pages pick it up within about two minutes.',
  noticeFailed: (name: string) => `${name}: not saved`,
} as const;

const PLACEMENT_LABEL = { header: 'Page and mobile menu', home: 'Homepage', support: 'Support page (Page artwork)' } as const;

/** Where a campaign's group sits in the rail. A group this list does not name (a newer
 *  server's) goes before the ended ones, never after them. */
const GROUP_ORDER = ['Live now', 'Up next', 'Waiting for Global dates', 'Drafts', 'Paused'];
function groupRank(group?: string): number {
  if (group === 'Ended') return GROUP_ORDER.length + 1;
  const at = GROUP_ORDER.indexOf(group ?? '');
  return at < 0 ? GROUP_ORDER.length : at;
}

const campaignIds = (catalog: Catalog) => [...new Set([...catalog.base.map(c => c.id), ...catalog.edits.filter(e => e.campaign).map(e => e.id)])];
/** The rail's campaigns in the order an editor works: what runs now, what comes, what is
 *  being written, and last what is over. */
function railRecords(catalog: Catalog): SponsorCampaign[] {
  return campaignIds(catalog).map(id => catalog.edits.find(e => e.id === id)?.campaign ?? catalog.base.find(c => c.id === id)!)
    .map((campaign, index) => ({ campaign, index }))
    .sort((a, b) => groupRank(catalog.groups[a.campaign.id]) - groupRank(catalog.groups[b.campaign.id]) || a.index - b.index)
    .map(row => row.campaign);
}

function groupTone(group?: string): PillTone {
  const lower = group?.toLowerCase() ?? '';
  if (lower.includes('live')) return 'live';
  if (lower.includes('wait') || lower.includes('next')) return 'waiting';
  return 'muted';
}

/** The campaign's course, with where the catalogue says it stands. */
function lifeSteps(group?: string): TrackStep[] {
  const at = group === 'Live now' || group === 'Paused' ? 2 : group === 'Ended' ? 3 : group === 'Up next' || group === 'Waiting for Global dates' ? 1 : 0;
  const here: TrackStep['state'] = group === 'Paused' || group === 'Waiting for Global dates' ? 'waiting' : 'current';
  const labels = [TEXT.stepDraft, TEXT.stepScheduled, TEXT.stepLive, TEXT.stepEnded];
  return labels.map((label, index) => ({
    label,
    state: index < at ? 'done' : index === at ? here : 'todo',
    note: index === at && (group === 'Paused' || group === 'Waiting for Global dates' || group === 'Up next') ? group : undefined,
  }));
}

/** A slot of the site in miniature with the banner in it, so the editor sees the placement rather than reads its name. */
function SlotMock({ kind, art, on }: { kind: 'page' | 'menu' | 'home' | 'support'; art?: SponsorArtwork; on: boolean }) {
  const banner = <span className={styles.mockSlot} data-on={on || undefined}
    style={on && art?.image && art.width > 0 && art.height > 0 ? { aspectRatio: `${art.width} / ${art.height}` } : undefined}>
    {on && art?.image ? <ContentImg src={art.image} alt="" /> : <span>{on ? TEXT.noArt : TEXT.notShown}</span>}
  </span>;
  return <span className={styles.mock} data-kind={kind} aria-hidden="true">
    <span className={styles.mockBar} />
    {kind === 'page' && <span className={styles.mockRow}><span className={styles.mockTitle} />{banner}</span>}
    {kind === 'menu' && <><span className={styles.mockLine} /><span className={styles.mockLine} /><span className={styles.mockLine} />{banner}</>}
    {kind === 'home' && <>{banner}<span className={styles.mockBlocks}><span /><span /><span /></span></>}
    {kind === 'support' && <><span className={styles.mockTitle} /><span className={styles.mockLine} />{banner}<span className={styles.mockLine} /></>}
  </span>;
}

type Upload = { art: SponsorArtwork; encoded: string };

async function readArtwork(file: File): Promise<Upload> {
  if (file.size > 600 * 1024) throw new Error('Choose a PNG, JPEG or WebP image of 600 KiB or less.');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read artwork.'));
    reader.readAsDataURL(file);
  });
  const img = await loadAssetImage(data);
  return { art: { image: data, width: img.naturalWidth, height: img.naturalHeight, alt: '' }, encoded: data.slice(data.indexOf(',') + 1) };
}

function ArtworkField({ title, art, fallback, shape, change, upload, clear, clearLabel, empty }: {
  title: string; art: SponsorArtwork; fallback?: SponsorArtwork; shape?: 'header' | 'menu'; change: (alt: string) => void;
  upload: (file: File) => Promise<void>; clear?: () => void; clearLabel?: string; empty?: string;
}) {
  const preview = art.image ? art : fallback;
  return <fieldset className={'panel ' + styles.artwork}><legend>{title}</legend>
    <div className={styles.artworkBody}>
      {preview?.image && <ArtworkPreview art={preview} shape={shape} />}
      {!preview?.image && empty && <p className="sub">{empty}</p>}
      {!art.image && fallback?.image && <small>Using page artwork</small>}
      <label>Image (600 KiB max)<input type="file" accept="image/png,image/jpeg,image/webp"
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file); }} /></label>
      {art.image && <label>Image description<input type="text" required value={art.alt} onChange={e => change(e.target.value)} /></label>}
      {clear && art.image && <button className="btn btn-sm" type="button" onClick={clear}>{clearLabel ?? 'Use page artwork on mobile'}</button>}
    </div>
  </fieldset>;
}

export default function CampaignEditor({ initial, historyId, historyTarget }: {
  initial: Catalog; historyId?: string; historyTarget?: { id: string; seq: number } | null;
}) {
  const fetch = useDashboardRequest();
  const notify = useAdminNotify();
  const [catalog, setCatalog] = useState(initial);
  // The campaign whose save the server last accepted: its bar says Saved until the next edit.
  const [landed, setLanded] = useState('');
  const [selected, select] = useState(() => historyTarget?.id ?? historyId ?? railRecords(initial)[0]?.id ?? '');
  const [draft, setDraft] = useState<SponsorCampaign>(blank);
  const [draftKey, setDraftKey] = useState(0);
  const [formDirty, setFormDirty] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const ids = campaignIds(catalog);
  const source = catalog.base.find(c => c.id === selected);
  const edit = catalog.edits.find(e => e.id === selected);
  // The site on show is the open campaign's own, so a link to a campaign's history lands on its site.
  const site = campaignEdition(selected ? edit?.campaign ?? source ?? {} : draft);
  const all = railRecords(catalog);
  const records = all.filter(c => campaignEdition(c) === site);
  const [message, setMessage] = useState('');
  const [historyOpen, setHistoryOpen] = useState(!!(historyTarget?.id ?? historyId));
  const removed = !!edit && !edit.campaign && !source;
  const lastHistorySeq = useRef(historyTarget?.seq ?? 0);
  const lastHistoryId = useRef(historyId);

  const confirm = useConfirm();
  async function confirmDiscard(): Promise<boolean> {
    if (!formDirty) return true;
    return confirm({ title: 'Discard unsaved campaign changes?', body: <p>The edits to this campaign have not been saved. Discarding them cannot be undone.</p>, confirmLabel: 'Discard changes', cancelLabel: 'Keep editing', tone: 'danger' });
  }

  useEffect(() => {
    if (historyId === lastHistoryId.current) return;
    const prev = lastHistoryId.current;
    lastHistoryId.current = historyId;
    if (!historyId) {
      if (prev) setHistoryOpen(false);
      return;
    }
    select(historyId);
    setHistoryOpen(true);
    setMessage('');
    setRefreshError('');
    setFormDirty(false);
  }, [historyId]);

  useEffect(() => {
    if (!historyTarget || historyTarget.seq === lastHistorySeq.current) return;
    const target = historyTarget;
    lastHistorySeq.current = target.seq;
    void (async () => {
      if (formDirty && !await confirm({ title: 'Discard unsaved campaign changes?', body: <p>The edits to this campaign have not been saved. Discarding them cannot be undone.</p>, confirmLabel: 'Discard changes', cancelLabel: 'Keep editing', tone: 'danger' })) return;
      // The editor may have asked for another campaign's history while the question was up.
      if (lastHistorySeq.current !== target.seq) return;
      select(target.id);
      setHistoryOpen(true);
      setMessage('');
      setRefreshError('');
      setFormDirty(false);
    })();
  }, [historyTarget, formDirty, confirm]);

  async function showSite(next: Edition) {
    if (next === site) return;
    const first = all.find(c => campaignEdition(c) === next);
    if (first) await pick(first.id); else await startDraft(undefined, false, next);
  }

  async function startDraft(copy?: SponsorCampaign, skipConfirm = false, forSite = site) {
    if (!skipConfirm && !await confirmDiscard()) return;
    setHistoryOpen(false);
    let id = '';
    if (copy) {
      const prefix = copy.id.slice(0, 85) + '-next';
      id = prefix;
      let suffix = 2;
      while (ids.includes(id) || catalog.edits.some(e => e.id === id)) id = prefix + '-' + suffix++;
    }
    setDraft(copy ? { ...copy, id, status: 'draft', startAt: null, endAt: null, eventActivityId: undefined, bannerPoolId: undefined, replacesCampaignId: copy.status === 'active' ? copy.id : copy.replacesCampaignId } : blankFor(forSite));
    setDraftKey(n => n + 1);
    select('');
    setMessage('');
    setRefreshError('');
    setFormDirty(false);
  }

  async function refreshCatalog() {
    if (refreshing || !await confirmDiscard()) return;
    setRefreshing(true);
    setRefreshError('');
    try {
      const response = await fetch('/api/dashboard/campaigns', { cache: 'no-store' });
      const next = await readDashboardJson<Catalog>(response);
      if (!response.ok || !next) throw new Error(dashboardErrorMessage(response, next, 'Could not refresh campaigns.'));
      setCatalog(next);
      setDraftKey(n => n + 1);
      setFormDirty(false);
      setMessage('Campaign catalog refreshed.');
    } catch (err) {
      setRefreshError(err instanceof Error ? err.message : 'Could not refresh campaigns.');
    } finally {
      setRefreshing(false);
    }
  }

  async function pick(id: string) {
    if (id === selected) return;
    if (!await confirmDiscard()) return;
    select(id); setMessage(''); setRefreshError(''); setHistoryOpen(false); setFormDirty(false);
  }
  const thumb = (c?: SponsorCampaign) => c?.image
    ? <ContentImg className={styles.railArt} src={c.image} alreadyPinned={c.image.startsWith('https://')} alt="" />
    : <span className={styles.railArt} aria-hidden="true" />;
  const body = <div className={styles.split}>
    <section className={'panel ' + styles.rail} aria-label={TEXT.campaigns}>
      <div className={styles.railHead}>
        <span className="label-tag">{TEXT.campaigns}</span>
        <IconAction label={TEXT.refresh} tip={refreshing ? TEXT.refreshing : TEXT.refresh} icon={ADMIN_ICON.refresh} disabled={refreshing} onClick={() => void refreshCatalog()} />
      </div>
      <SegmentedControl label={SITE_LABEL} options={SITE_OPTIONS} value={site} onChange={next => void showSite(next)} />
      <button type="button" className="btn-sm" onClick={() => void startDraft()}>{TEXT.newDraft}</button>
      {!records.length && <p className="sub">{TEXT.noneHere}</p>}
      <ul className={styles.railList}>
        {!selected && <li><button type="button" className="pick-card btn-bare" data-admin-pick aria-pressed="true">
          {thumb()}<span className={styles.railName}>{TEXT.newDraft}</span>
        </button></li>}
        {removed && <li><button type="button" className="pick-card btn-bare" data-admin-pick aria-pressed="true">
          {thumb()}<span className={styles.railName}>{campaignLabel({ id: selected, sponsor: '' }) + TEXT.removedSuffix}</span>
        </button></li>}
        {records.map(c => <li key={c.id}><button type="button" className="pick-card btn-bare" data-admin-pick aria-pressed={c.id === selected} onClick={() => void pick(c.id)}>
          {thumb(c)}
          <span className={styles.railName}>{campaignLabel(c)}</span>
          {catalog.groups[c.id] && <StatusPill tone={groupTone(catalog.groups[c.id])}>{catalog.groups[c.id]}</StatusPill>}
        </button></li>)}
      </ul>
    </section>
    <div className={styles.main}>
      <div className={styles.tools}>
        <button type="button" className="filter-chip" disabled={!selected || removed} aria-pressed={historyOpen} aria-expanded={historyOpen} aria-controls="campaign-history"
          onClick={() => { setHistoryOpen(!historyOpen); setMessage(''); }}>{TEXT.history}</button>
        <IconAction edge label={TEXT.duplicate} icon={ADMIN_ICON.duplicate} disabled={!selected || removed} onClick={() => void startDraft(edit?.campaign ?? source)} />
      </div>
      {refreshError && <p role="alert">{refreshError}</p>}
      {removed ? <CampaignHistory key={selected} campaignId={selected} currentRevision={edit.revision} /> : <CampaignForm key={selected + '-' + (edit?.revision ?? 0) + '-' + draftKey} source={source} edit={edit} selected={selected}
        draft={draft} events={catalog.events} banners={catalog.banners} records={records} statusGroup={selected ? catalog.groups[selected] : 'New draft'} historyOpen={historyOpen}
        closeHistory={() => setHistoryOpen(false)} landed={!!selected && landed === selected}
        onDirtyChange={dirty => { setFormDirty(dirty); if (dirty) setLanded(''); }}
        onFailed={(name, reason) => notify({ tone: 'error', title: TEXT.noticeFailed(name), detail: reason })}
        onSave={(next, id, action, name) => {
          setCatalog(next); setHistoryOpen(false); setFormDirty(false); setRefreshError('');
          if (id) select(id); else startDraft(undefined, true);
          setLanded(action === 'save' ? id : '');
          // Said from the catalogue the server returned: its group is where the campaign stands now.
          if (action === 'remove') { setMessage('Campaign removed.'); notify({ tone: 'success', title: TEXT.noticeRemoved, detail: name }); return; }
          if (action === 'restore') { setMessage('Restored published version.'); notify({ tone: 'success', title: TEXT.noticeRestored, detail: name }); return; }
          const group = next.groups[id];
          setMessage(group === 'Drafts' ? 'Draft saved.' : group === 'Waiting for Global dates'
            ? 'Saved. Waiting for confirmed Global dates.' : 'Saved. Open pages refresh campaigns within about two minutes.');
          notify(group === 'Drafts' ? { tone: 'success', title: TEXT.noticeDraft(name) }
            : group === 'Waiting for Global dates' ? { tone: 'success', title: TEXT.noticeWaiting(name) }
            : { tone: 'success', title: TEXT.noticeSaved(name), detail: group ? `${group} · ${TEXT.noticeSavedDetail}` : TEXT.noticeSavedDetail });
        }} />}
      {message && <p role="status" className={landed ? 'visually-hidden' : undefined}>{message}</p>}
    </div>
  </div>;

  // Art resolves against the release the catalogue was read from; without one (the
  // sample) the page's own release context stays in force.
  return <section className={styles.workspace + ' ' + styles.root}>
    <p className="sub">{TEXT.intro}</p>
    {catalog.release === undefined ? body : <ContentContext.Provider value={catalog.release}>{body}</ContentContext.Provider>}
  </section>;
}

function CampaignForm({ source, edit, selected, draft, events, banners, records, statusGroup, historyOpen, closeHistory, landed, onDirtyChange, onSave, onFailed }: CampaignSchedule & {
  source?: SponsorCampaign; edit?: CampaignEdit; selected: string;
  draft: SponsorCampaign; records: SponsorCampaign[]; statusGroup?: string;
  historyOpen: boolean; closeHistory: () => void; landed: boolean; onDirtyChange: (dirty: boolean) => void;
  onSave: (next: Catalog, id: string, action: SaveAction, name: string) => void;
  onFailed: (name: string, reason: string) => void;
}) {
  const fetch = useDashboardRequest();
  const confirm = useConfirm();
  const initialCampaign = useMemo(() => edit?.campaign ?? source ?? draft, [edit, source, draft]);
  const initialTiming = useMemo(() => (edit?.campaign ? edit.followsRelease : !!source) ? 'published'
    : initialCampaign.eventActivityId || (!selected && !initialCampaign.edition) ? 'event' : 'fixed', [edit, source, initialCampaign.eventActivityId, initialCampaign.edition, selected]);
  const [c, set] = useState<SponsorCampaign>(initialCampaign);
  const [mode, setTiming] = useState(initialTiming);
  const timing = isLootBar(c) ? 'banner' : mode;
  const poolId = c.bannerPoolId ?? (source && initialTiming === 'published' ? lootBarPool(source) : lootBarPool(c));
  const banner = banners.find(b => b.id === poolId);
  const bannerOptions = banners.map(b => ({ value: b.id, label: b.name,
    group: b.startAt ? 'Global headhunting' : 'Waiting for exact Global dates' }));
  if (poolId && !banner) bannerOptions.push({ value: poolId, label: poolId, group: 'Waiting for exact Global dates' });
  // Endfield's ads run on their own dates: the event schedule here is Arknights Global's.
  const endfield = c.edition === 'endfield';
  const onlyHome = c.placements.length === 1 && c.placements[0] === 'home';
  const separateMain = c.placements.includes('home') && (!onlyHome || c.mainArtwork !== undefined);
  const mainArt = c.mainArtwork === undefined ? c : c.mainArtwork ?? blankArt;
  const event = events.find(e => e.id === c.eventActivityId);
  const publishedEvent = source?.eventActivityId ? events.find(e => e.id === source.eventActivityId) : undefined;
  const previous = records.find(r => r.id === c.replacesCampaignId && r.id !== c.id && r.status === 'active' && !isLootBar(r) && samePlacements(r, c));
  const replacements = records.filter(r => r.id !== c.id && r.status === 'active' && !isLootBar(r) && samePlacements(r, c));
  const eventOptions = events.map(e => ({ value: e.id, label: e.name }));
  if (c.eventActivityId && !event) eventOptions.push({ value: c.eventActivityId, label: c.eventActivityId });
  const [main, setMain] = useState<string>();
  const [desktop, setDesktop] = useState<string>();
  const [mobile, setMobile] = useState<string>();
  const saveButton = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [restored, setRestored] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const patch = (fields: Partial<SponsorCampaign>) => set(old => ({ ...old, ...fields }));
  const name = selected ? campaignLabel(c) : TEXT.subjectNew;

  const dirty = useMemo(() => (
    mode !== initialTiming
    || !!main || !!desktop || !!mobile
    || JSON.stringify(c) !== JSON.stringify(initialCampaign)
  ), [c, initialCampaign, mode, initialTiming, main, desktop, mobile]);

  useUnsavedChangesGuard(dirty);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  async function upload(file: File, slot: 'main' | 'page' | 'mobile') {
    setBusy(true); setError(''); setRestored('');
    try {
      const { art, encoded } = await readArtwork(file);
      if (slot === 'main') { patch({ mainArtwork: { ...art, alt: c.mainArtwork?.alt ?? c.alt } }); setMain(encoded); }
      else if (slot === 'mobile') { patch({ mobileArtwork: { ...art, alt: c.mobileArtwork?.alt ?? c.alt } }); setMobile(encoded); }
      else { patch({ ...art, alt: c.alt }); setDesktop(encoded); }
    } catch { setError('Choose a readable PNG, JPEG or WebP image of 600 KiB or less.'); }
    finally { setBusy(false); }
  }

  async function save(reset = false, status = c.status) {
    if (reset) {
      if (!await confirm(source
        ? { title: 'Restore the published version?', body: <p>Any admin overrides and unsaved edits for this campaign are discarded.</p>, confirmLabel: 'Restore', tone: 'danger' }
        : { title: 'Remove this campaign?', body: <p>This deletes the draft from the admin catalog.</p>, confirmLabel: 'Remove', tone: 'danger' })) return;
    }
    setBusy(true); setError('');
    try {
      const image = desktop ? '' : c.image;
      const mobileArtwork = c.placements.includes('header') ? c.mobileArtwork : undefined;
      const campaign = { ...c, status, image,
        mainArtwork: c.mainArtwork && { ...c.mainArtwork, image: main ? '' : c.mainArtwork.image },
        bannerPoolId: timing === 'banner' ? poolId : undefined,
        eventActivityId: timing === 'event' ? c.eventActivityId : undefined,
        replacesCampaignId: timing === 'event' ? previous?.id : undefined,
        mobileArtwork: mobileArtwork && { ...mobileArtwork, image: mobile ? '' : mobileArtwork.image },
        ...(timing !== 'fixed' && { startAt: null, endAt: null }) };
      const response = await fetch('/api/dashboard/campaigns', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id, revision: edit?.revision ?? 0,
          campaign: reset ? null : campaign, creating: !selected, followsRelease: timing === 'published', mainUpload: main, desktopUpload: desktop, mobileUpload: mobile }) });
      const result = await readDashboardJson<Catalog>(response);
      if (!response.ok || !result) throw new Error(dashboardErrorMessage(response, result, 'Save failed.'));
      const action: SaveAction = reset ? (source ? 'restore' : 'remove') : 'save';
      onSave(result, reset && !source ? '' : c.id, action, name);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Save failed.';
      setError(reason);
      onFailed(name, reason);
    }
    finally { setBusy(false); }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    void save(false, button?.value === 'schedule' ? 'active' : c.status);
  }

  function handleInvalid(e: FormEvent<HTMLFormElement>) {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (detailsRef.current && detailsRef.current.contains(target) && !detailsRef.current.open) {
      detailsRef.current.open = true;
      setError('Complete the required fields in Campaign details before saving.');
      requestAnimationFrame(() => target.focus());
    }
  }

  const missingReasons: string[] = [];
  if (!(onlyHome && separateMain ? mainArt.image : c.image)) missingReasons.push('artwork');
  if (!c.placements.length) missingReasons.push('at least one placement');
  if (timing === 'banner' && !poolId) missingReasons.push('a Global headhunting banner');
  if (timing === 'event' && !c.eventActivityId) missingReasons.push('a Global event');
  const incomplete = missingReasons.length > 0;

  function restoreArtwork(version: SponsorCampaign, label: string) {
    const { image, width, height, alt } = version;
    patch({ image, width, height, alt, mainArtwork: version.mainArtwork, mobileArtwork: c.placements.includes('header') ? version.mobileArtwork : undefined });
    setMain(undefined); setDesktop(undefined); setMobile(undefined); setError('');
    setRestored(label + ' artwork loaded. Save your changes to apply it.');
    closeHistory();
    requestAnimationFrame(() => saveButton.current?.focus());
  }
  return <><section id="campaign-history" hidden={!historyOpen}>
    {historyOpen && <CampaignHistory key={selected} campaignId={selected} source={source} currentRevision={edit?.revision ?? 0}
      disabled={busy} restore={restoreArtwork} />}
  </section><form hidden={historyOpen} onSubmit={submit} onInvalid={handleInvalid}><fieldset disabled={busy} className={styles.form}>
    <div className={styles.formHeader}>
      <h2 className="section-title">{name}</h2>
      {statusGroup && <StatusPill tone={groupTone(statusGroup)}>{statusGroup}</StatusPill>}
      {edit?.campaign && <span className={styles.formHeaderEnd}><IconAction edge label={source ? TEXT.restore : TEXT.remove} danger={!source}
        icon={source ? ADMIN_ICON.restore : ADMIN_ICON.remove} onClick={() => void save(true)} /></span>}
    </div>
    <StepTrack label={TEXT.stands} steps={lifeSteps(selected ? statusGroup : undefined)} subject={selected} />
    <section className={'panel ' + styles.block} aria-label={TEXT.where}>
      <h3 className="section-title">{TEXT.where}</h3>
      <fieldset className={styles.placements}><legend className="visually-hidden">{TEXT.placements}</legend>{SPONSOR_PLACEMENTS.filter(placement => !endfield || placement !== 'support').map(placement => {
        const on = c.placements.includes(placement);
        return <div key={placement} className={styles.placement} data-on={on || undefined}>
          <label className="check"><input type="checkbox"
            checked={on} onChange={event => patch({
              placements: event.target.checked ? [...c.placements, placement] : c.placements.filter(value => value !== placement),
              ...(placement === 'home' && event.target.checked && c.mainArtwork === undefined && { mainArtwork: null }),
            })} />
            {PLACEMENT_LABEL[placement]}</label>
          <div className={styles.mocks}>
            {placement === 'header' && <><SlotMock kind="page" art={c} on={on} /><SlotMock kind="menu" art={c.mobileArtwork?.image ? c.mobileArtwork : c} on={on} /></>}
            {placement === 'home' && <SlotMock kind="home" art={separateMain ? mainArt : c} on={on} />}
            {placement === 'support' && <SlotMock kind="support" art={c} on={on} />}
          </div>
        </div>;
      })}</fieldset>
    </section>
    <div className={styles.artworkGrid}>
      {separateMain && <ArtworkField title="Main artwork" art={mainArt}
        empty="Awaiting main artwork" change={alt => patch({ mainArtwork: { image: mainArt.image, width: mainArt.width, height: mainArt.height, alt } })}
        upload={f => upload(f, 'main')} clearLabel="Remove main artwork" clear={() => { patch({ mainArtwork: null }); setMain(undefined); }} />}
      {(!onlyHome || !separateMain) && <ArtworkField title={onlyHome ? 'Main artwork' : 'Page artwork'} art={c} shape={c.placements.includes('header') ? 'header' : undefined} change={alt => patch({ alt })} upload={f => upload(f, 'page')} />}
      {c.placements.includes('header') && <ArtworkField title="Mobile menu artwork" art={c.mobileArtwork ?? blankArt} fallback={c} shape="menu"
        change={alt => patch({ mobileArtwork: { ...(c.mobileArtwork ?? blankArt), alt } })} upload={f => upload(f, 'mobile')}
        clear={() => { patch({ mobileArtwork: undefined }); setMobile(undefined); }} />}
    </div>
    <section className={'panel ' + styles.block + ' ' + styles.fields} aria-label={TEXT.when}>
      <h3 className="section-title">{TEXT.when}</h3>
      {timing === 'banner' ? <>
        <label>Global headhunting banner<StyledSelect label="Global headhunting banner" value={poolId ?? ''} placeholder="Choose a banner"
          onChange={id => patch({ bannerPoolId: id })} options={bannerOptions} /></label>
        {!banners.length && <p role="status">Global banners are unavailable. Reload to try again.</p>}
        {poolId && <p className="notice">{banner?.startAt && banner.endAt
          ? <>{banner.datamined && 'Datamined · '}{new Date(banner.startAt).toUTCString()} – {new Date(banner.endAt).toUTCString()}</>
          : 'Waiting for Global banner dates.'}</p>}
      </> : <label>Timing<StyledSelect label="Timing" value={timing} onChange={setTiming} options={[
        ...(endfield ? [] : [{ value: 'event', label: 'Follow a Global event' }]), { value: 'fixed', label: 'Set dates or run continuously' },
        ...(source ? [{ value: 'published', label: 'Follow published campaign schedule' }] : []),
      ]} /></label>}
      {timing === 'published' && source?.eventActivityId && <p className="notice">
        {publishedEvent?.name ?? source.eventActivityId} · {publishedEvent?.startAt
          ? 'Confirmed Global opening · ' + new Date(publishedEvent.startAt).toUTCString()
          : 'Waiting for Global dates'}
      </p>}
      {timing === 'event' && <>
        <label>Global event<StyledSelect label="Global event" value={c.eventActivityId ?? ''} placeholder="Choose an event"
          onChange={id => patch({ eventActivityId: id })} options={eventOptions} /></label>
        <label>At event opening<StyledSelect label="At event opening" value={previous?.id ?? ''}
          onChange={id => patch({ replacesCampaignId: id || undefined })}
          options={[{ value: '', label: 'Keep other campaigns' }, ...replacements.map(r => ({ value: r.id, label: 'Replace ' + campaignLabel(r) }))]} /></label>
        {!events.length && <p role="status">Global events are unavailable. Reload to try again or choose fixed dates.</p>}
        {c.eventActivityId && <p className="notice">
          {event?.startAt ? 'Confirmed Global opening · ' + new Date(event.startAt).toUTCString() : 'Waiting for confirmed Global dates.'}
          {previous && ' ' + campaignLabel(previous) + ' runs until the handoff.'}
          {c.status === 'draft' && ' Choose Schedule campaign when ready.'}
        </p>}
      </>}
      {timing === 'fixed' && (['startAt','endAt'] as const).map(key => {
        const value = c[key] ?? '';
        const preview = formatLocalTimePreview(value);
        return <label key={key}>{key === 'startAt' ? 'Starts' : 'Ends'} (optional, with timezone)
          <input type="text" placeholder="2026-12-01T15:00:00Z" value={value} onChange={e => patch({ [key]: e.target.value || null })} />
          <small className="hint">{value
            ? (preview ?? 'Enter an ISO 8601 date with timezone, e.g. 2026-12-01T15:00:00Z.')
            : 'ISO 8601 format with timezone, e.g. 2026-12-01T15:00:00Z.'}</small>
        </label>;
      })}
    </section>
    <details ref={detailsRef} className={'panel ' + styles.details} open={!selected && !draft.sponsor}>
      <summary>Campaign details</summary>
      <div className={styles.detailsGrid}>
      <label>Campaign ID<input type="text" required pattern="[a-z0-9][a-z0-9\-]*" maxLength={100} readOnly={!!selected} value={c.id} onChange={e => patch({ id: e.target.value })} /></label>
      <label>Sponsor or site name<input type="text" required value={c.sponsor} onChange={e => patch({ sponsor: e.target.value })} /></label>
      <label>Destination (HTTPS or Arkpedia path)<input type="text" required={c.status === 'active'} value={c.url ?? ''} placeholder="/music/discover" onChange={e => patch({ url: e.target.value })} /></label>
      <label>Status<StyledSelect label="Status" value={c.status} onChange={status => patch({ status: status as SponsorCampaign['status'] })}
        options={[{ value: 'active', label: 'Active' }, { value: 'ended', label: 'Paused' }, { value: 'draft', label: 'Draft' }]} /></label>
      </div>
    </details>
    <SaveBar inline dirty={dirty} saving={busy} saved={landed} subject={name} saveLabel="" savingLabel={TEXT.saving}
      savedLabel={TEXT.saved} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle} discardLabel={TEXT.discard}
      onDiscard={() => { set(initialCampaign); setTiming(initialTiming); setMain(undefined); setDesktop(undefined); setMobile(undefined); setError(''); setRestored(''); }}
      action={<>
        <button ref={saveButton} className="primary btn-sm" disabled={incomplete}>
          {c.status === 'draft' ? 'Save draft' : c.status === 'active' && (timing === 'event' || timing === 'banner') ? 'Schedule campaign' : 'Save campaign'}</button>
        {c.status === 'draft' && (timing === 'event' || timing === 'banner') && <button className="btn-sm" type="submit" value="schedule" disabled={incomplete}>Schedule campaign</button>}
      </>} />
    <div className={styles.actions}>
      {incomplete && <small className="hint">Add {missingReasons.join(', ')} to save.</small>}
      {restored && <p role="status">{restored}</p>}
      {error && <p role="alert">{error}</p>}</div>
  </fieldset></form></>;
}
