import { useEffect, useState, type FormEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import NumberInput from '@/components/ui/NumberInput';
import { sponsorCampaignsFor, type SponsorCampaign, type SponsorCampaignTable } from '@/lib/sponsors/campaigns';
import { maxTurnSeconds, rotationLabels, rotationSlots, rotationTurns, type RotationPlan, type RotationPlans, type RotationSlot, type RotationTurn } from '@/lib/sponsors/rotation';
import SegmentedControl from '@/components/ui/SegmentedControl';
import type { Edition } from '@/lib/edition/editions';
import { campaignLabel, SITE_LABEL, SITE_OPTIONS } from './campaignLabel';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import { ADMIN_ICON, EmptyState, IconAction, SaveBar, Skeleton } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import styles from './CampaignRotations.module.css';

const TEXT = {
  intro: 'Each slot shows its banners in turn. Set how long each one stays, their order, and which take part.',
  perLoop: (seconds: number) => `${seconds} seconds per loop`,
  single: 'One banner · shown continuously',
  none: 'No banners in rotation.',
  emptyTitle: 'No banner runs here now.',
  emptyBody: 'A campaign placed in this slot appears here while it is live.',
  seconds: 'Seconds',
  include: 'Include',
  earlier: 'Earlier',
  later: 'Later',
  save: 'Save rotation',
  saving: 'Saving…',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  discard: 'Discard edits',
  savedLine: 'Rotation saved.',
  saveFailed: 'Could not save the rotation.',
  unconfirmed: 'Could not confirm the save. Reload to check.',
  conflict: 'Another editor saved this rotation. Discard edits to load their changes.',
  loading: 'Loading current rotation…',
  loadFailed: 'Could not refresh the current rotation.',
  retry: 'Retry',
  noticeSaved: (slot: string) => `${slot}: rotation saved`,
  noticeFailed: (slot: string) => `${slot}: rotation not saved`,
} as const;

interface RotationCatalog { table: SponsorCampaignTable; plans: RotationPlans }
const emptyPlan: RotationPlan = { revision: 0, turns: [] };

function PlacementRotation({ slot, eligible, plan, refresh, saved }: {
  slot: RotationSlot; eligible: SponsorCampaign[]; plan: RotationPlan; refresh: () => void; saved: (plan: RotationPlan) => void;
}) {
  const fetch = useDashboardRequest();
  const notify = useAdminNotify();
  const [draft, setDraft] = useState<RotationPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Set by a save the server accepted and cleared by the next edit: the bar's "Saved".
  const [landed, setLanded] = useState(false);
  useUnsavedChangesGuard(!!draft);
  const turns = rotationTurns(eligible.map(c => c.id), draft?.turns ?? plan.turns);
  const included = turns.filter(t => t.enabled);
  const total = included.reduce((sum, t) => sum + t.seconds, 0);
  const label = rotationLabels[slot];
  const conflict = !!draft && draft.revision !== plan.revision;

  function edit(next: RotationTurn[]) {
    // Keep preferences for campaigns outside the current event window in their sequence positions.
    const ids = new Set(next.map(t => t.id));
    const prior = draft ?? plan;
    const pending = [...next];
    const merged = prior.turns.map(turn => ids.has(turn.id) ? pending.shift()! : turn);
    setDraft({ revision: prior.revision, turns: [...merged, ...pending] });
    setLanded(false); setError('');
  }

  function move(index: number, direction: number) {
    const ordered = [...turns];
    ordered.splice(index + direction, 0, ...ordered.splice(index, 1));
    edit(ordered);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy || conflict) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/dashboard/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rotation', slot, revision: draft.revision, turns: draft.turns }) });
      const result = await readDashboardJson<RotationPlan>(response);
      if (!response.ok || !result) {
        if (response.status === 409) refresh();
        throw new Error(dashboardErrorMessage(response, result, TEXT.saveFailed));
      }
      saved(result); setDraft(null); setLanded(true);
      const loop = rotationTurns(eligible.map(c => c.id), result.turns).filter(t => t.enabled);
      notify({ tone: 'success', title: TEXT.noticeSaved(label),
        detail: loop.length > 1 ? TEXT.perLoop(loop.reduce((sum, t) => sum + t.seconds, 0)) : loop.length ? TEXT.single : TEXT.none });
    } catch (e) {
      const reason = e instanceof Error ? e.message : TEXT.unconfirmed;
      setError(reason);
      notify({ tone: 'error', title: TEXT.noticeFailed(label), detail: reason });
    } finally { setBusy(false); }
  }

  const art = (campaign: SponsorCampaign, alt: string) => <ContentImg src={campaign.image} alreadyPinned={campaign.image.startsWith('https://')}
    alt={alt} width={campaign.width} height={campaign.height} />;

  return <section className={'panel ' + styles.slot} aria-label={label + ' rotation'}>
    <div className={styles.slotHead}>
      <h2 className="section-title">{label}</h2>
      <p className="sub">{included.length > 1 ? TEXT.perLoop(total) : included.length === 1 ? TEXT.single : TEXT.none}</p>
    </div>
    {turns.length ? <>
      {/* One loop, drawn to scale: each banner as wide as its share of the time. */}
      {included.length > 0 && <div className={styles.loop} aria-hidden="true">{included.map(turn => <span key={turn.id} className={styles.loopTurn} style={{ flexGrow: turn.seconds }}>
        {art(eligible.find(c => c.id === turn.id)!, '')}
        {included.length > 1 && <span>{turn.seconds} s</span>}
      </span>)}</div>}
      <form className={styles.form} onSubmit={save}>
        <fieldset className={styles.fields} disabled={busy}>
          <ol className={styles.turns}>{turns.map((turn, index) => {
            const campaign = eligible.find(c => c.id === turn.id)!;
            const name = campaignLabel(campaign);
            return <li key={turn.id} data-off={!turn.enabled || undefined}>
              {art(campaign, campaign.alt)}
              <strong className={styles.turnName}>{name}</strong>
              <div className={styles.controls}>
                <label>{TEXT.seconds}<NumberInput className="number-input" aria-label={name + ' seconds'} value={turn.seconds} min={1} max={maxTurnSeconds} step={1} required
                  onChange={e => edit(turns.map(t => t.id === turn.id ? { ...t, seconds: e.target.valueAsNumber } : t))} /></label>
                <IconAction label={'Move ' + name + ' earlier'} tip={TEXT.earlier} icon={ADMIN_ICON.up} disabled={index === 0} onClick={() => move(index, -1)} />
                <IconAction label={'Move ' + name + ' later'} tip={TEXT.later} icon={ADMIN_ICON.down} disabled={index === turns.length - 1} onClick={() => move(index, 1)} />
                <label className="check"><input type="checkbox" checked={turn.enabled} aria-label={'Include ' + name}
                  onChange={e => edit(turns.map(t => t.id === turn.id ? { ...t, enabled: e.target.checked } : t))} />{TEXT.include}</label>
              </div>
            </li>;
          })}</ol>
        </fieldset>
        <SaveBar inline dirty={!!draft} saving={busy} saved={landed} subject={label} saveLabel={TEXT.save} savingLabel={TEXT.saving}
          savedLabel={TEXT.saved} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle} discardLabel={TEXT.discard} disabled={conflict}
          onDiscard={() => { setDraft(null); setError(''); setLanded(false); refresh(); }} />
      </form>
    </> : <EmptyState title={TEXT.emptyTitle}>{TEXT.emptyBody}</EmptyState>}
    {(error || conflict) && <p role="alert">{conflict ? TEXT.conflict : error}</p>}
    {landed && <p role="status" className="visually-hidden">{TEXT.savedLine}</p>}
  </section>;
}

export default function CampaignRotations({ active }: { active: boolean }) {
  const fetch = useDashboardRequest();
  const [catalog, setCatalog] = useState<RotationCatalog | null>(null);
  const [site, setSite] = useState<Edition>('arknights');
  const [request, setRequest] = useState(0);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const refresh = () => setRequest(n => n + 1);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/dashboard/campaigns?view=rotation', { cache: 'no-store', signal: controller.signal });
        const result = await readDashboardJson<RotationCatalog>(response);
        if (!response.ok || !result) throw new Error(dashboardErrorMessage(response, result, TEXT.loadFailed));
        if (!controller.signal.aborted) { setCatalog(result); setNow(Date.now()); setError(''); }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : TEXT.loadFailed);
      }
    }
    void load();
    const timer = window.setTimeout(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { controller.abort(); window.clearTimeout(timer); window.removeEventListener('focus', refresh); };
  }, [active, request, fetch]);
  useEffect(() => {
    if (!active || !catalog) return;
    const next = Math.min(...catalog.table.campaigns.flatMap(c => [c.startAt, c.endAt])
      .map(date => date ? Date.parse(date) : NaN).filter(time => time > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(0, next - Date.now()), 2147483647));
    return () => window.clearTimeout(timer);
  }, [active, catalog, now]);
  return <section className={styles.root}>
    <p className="sub">{TEXT.intro}</p>
    <SegmentedControl label={SITE_LABEL} options={SITE_OPTIONS} value={site} onChange={setSite} />
    {error && <p role="alert">{error} <button type="button" className="btn-sm" onClick={refresh}>{TEXT.retry}</button></p>}
    {!catalog && !error && <div className={styles.grid}><p role="status" className="visually-hidden">{TEXT.loading}</p>
      {rotationSlots.map(slot => <Skeleton key={slot} height={260} />)}</div>}
    {catalog && <div className={styles.grid}>{rotationSlots.map(slot => <PlacementRotation key={site + slot} slot={slot}
      eligible={sponsorCampaignsFor({ ...catalog.table, rotations: undefined }, slot, now, false, site)}
      plan={catalog.plans[slot] ?? emptyPlan} refresh={refresh} saved={plan => {
        setCatalog(current => current && { ...current, plans: { ...current.plans, [slot]: plan } });
        refresh();
      }} />)}</div>}
  </section>;
}
