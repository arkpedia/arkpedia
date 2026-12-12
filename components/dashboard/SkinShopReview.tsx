import { useCallback, useEffect, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { RewardAmount } from '@/components/pulls/RewardAmount';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { EmptyState, Skeleton, StatusPill, StepTrack, type TrackStep } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import { OperatorFace, useOperatorFaces } from './admin/OperatorFace';
import { dashboardErrorMessage, publicSiteOrigin, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import type { ShopReviewAction, ShopReviewStatus } from '@/lib/skin-shop-review/model';
import releaseStyles from './ReleaseQueue.module.css';
import styles from './SkinShopReview.module.css';

const formatDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich',
});

const actionMessages: Record<ShopReviewAction, string> = {
  hold: 'Auto-publish paused.',
  resume: 'Auto-publish resumed.',
  publish: 'Skin Planner update published.',
};

const TEXT = {
  title: 'Skin Planner release',
  intro: 'Review upcoming CN skin shop prices and rotations before publishing them to the public Skin Planner. Holding pauses publication without changing the live page.',
  loading: 'Loading Skin Planner release…',
  emptyTitle: 'Nothing to review',
  emptyBody: 'No CN outfit update is ready for review.',
  track: 'Where this update stands',
  prepared: 'Prepared',
  review: 'In review',
  site: 'On the site',
  paused: 'Auto-publish paused',
  refresh: 'Refresh',
  hold: 'Hold update',
  resume: 'Resume auto-publish',
  publish: 'Publish now',
  confirmTitle: 'Publish this Skin Planner update?',
  confirmLabel: 'Publish update',
  open: 'Open Skin Planner',
  noPrices: 'No new price records.',
  noRotations: 'No shop rotations in this update.',
  failed: 'Could not load the Skin Planner release.',
} as const;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** An outfit is written "Operator / Outfit name"; the face is the operator's. */
const outfitOwner = (outfit: string) => outfit.split(' / ', 1)[0];

function formatPreparedAt(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
}

export default function SkinShopReview({ sample = false }: { sample?: boolean }) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const ask = useConfirm();
  const faces = useOperatorFaces();
  const [state, setState] = useState<ShopReviewStatus>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async (command?: { action: ShopReviewAction; id: string }, options?: { preserveError?: boolean }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    if (!options?.preserveError) setError('');
    setNotice('');
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    let shouldReload = false;
    try {
      const result = await request('/api/dashboard/skin-shop-review', command
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: controller.signal }
        : { cache: 'no-store', signal: controller.signal });
      const value = await readDashboardJson<ShopReviewStatus>(result);
      if (controller.signal.aborted) return;
      if (!result.ok || !value) {
        if (result.status === 409) shouldReload = true;
        throw new Error(dashboardErrorMessage(result, value, TEXT.failed));
      }
      setState(value);
      if (command) {
        setNotice(actionMessages[command.action]);
        // Announced from the answer, and a publish only when the answer says it is live.
        const landed = command.action === 'publish' && value.liveId === command.id;
        if (command.action !== 'publish' || landed) {
          notify({ tone: landed ? 'success' : 'info', title: actionMessages[command.action].replace(/\.$/, ''),
            ...(landed ? { link: { href: `${publicSiteOrigin(sample)}/skin-planner`, label: TEXT.open } } : {}) });
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        const reason = cause instanceof Error ? cause.message : TEXT.failed;
        setError(reason);
        if (command) notify({ tone: 'error', title: 'Skin Planner: not changed', detail: reason });
      }
    } finally {
      if (controllerRef.current === controller) {
        busyRef.current = false;
        setBusy(false);
      }
    }
    if (shouldReload && !controller.signal.aborted) {
      void refresh(undefined, { preserveError: true });
    }
  }, [request, notify, sample]);

  useEffect(() => {
    void refresh();
    return () => {
      controllerRef.current?.abort();
      busyRef.current = false;
    };
  }, [refresh]);

  const candidate = state?.candidate;
  const live = !!candidate && candidate.id === state?.liveId;
  const action = (name: ShopReviewAction) => { if (candidate && !busy) void refresh({ action: name, id: candidate.id }); };
  const publishAt = state?.publishAt;
  async function publish() {
    if (!candidate || busy) return;
    const agreed = await ask({
      title: TEXT.confirmTitle,
      body: <p>{count(candidate.prices.length, 'outfit price', 'outfit prices')} and {count(candidate.entries.length, 'shop rotation', 'shop rotations')} go live on the public Skin Planner at once.</p>,
      confirmLabel: TEXT.confirmLabel,
    });
    if (agreed) action('publish');
  }
  const steps: TrackStep[] | null = candidate ? [
    { label: TEXT.prepared, state: 'done', note: <span title={candidate.preparedAt}>{formatPreparedAt(candidate.preparedAt)}</span> },
    { label: TEXT.review, state: live ? 'done' : state.held ? 'waiting' : 'current',
      note: live ? undefined : state.held ? TEXT.paused : publishAt != null
        ? <time dateTime={new Date(publishAt).toISOString()}>Auto-publish at {formatDate.format(publishAt)} Zurich time</time> : undefined },
    { label: TEXT.site, state: live ? 'done' : 'todo' },
  ] : null;
  return <section className={`${releaseStyles.workspace} ${styles.review}`} aria-labelledby="skin-shop-release-heading">
    <div className={`panel release-status-panel ${styles.header}`}
      data-release-status={candidate ? live ? 'published' : state.held ? 'needs_review' : 'queued' : undefined}>
      <div className={styles.summary}>
        <div className={styles.titleRow}>
          <h2 className="section-title" id="skin-shop-release-heading">{TEXT.title}</h2>
          {candidate && <span role="status"><StatusPill tone={live ? 'live' : state.held ? 'waiting' : 'edited'}>{live ? 'Published' : state.held ? 'On hold' : 'Scheduled'}</StatusPill></span>}
          {candidate && <code className={styles.id} title={candidate.id}>{candidate.id.slice(0, 12)}</code>}
        </div>
        <p className="sub">{TEXT.intro}</p>
      </div>
      <div className={styles.actions}>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void refresh()}>{TEXT.refresh}</button>
        {!!candidate && !live && <>
          {state.held
            ? <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => action('resume')}>{TEXT.resume}</button>
            : <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => action('hold')}>{TEXT.hold}</button>}
          <button type="button" className="primary btn-sm" disabled={busy} onClick={() => void publish()}>{TEXT.publish}</button>
        </>}
      </div>
      {steps && <div className={styles.track}><StepTrack label={TEXT.track} steps={steps} subject={candidate?.id ?? ''} /></div>}
      {!state && !error && <>
        <Skeleton className={styles.track} height={64} />
        <p role="status" className="visually-hidden">{TEXT.loading}</p>
      </>}
      {notice && <p role="status" className={styles.feedback}>{notice}</p>}
      {error && <p role="alert" className={`notice notice-danger ${styles.error}`}>{error}</p>}
    </div>
    {state && !candidate && <div className="panel"><EmptyState title={TEXT.emptyTitle}>{TEXT.emptyBody}</EmptyState></div>}
    {!!candidate && <div className={styles.data}>
      <section className={`panel ${styles.panel}`} aria-labelledby="skin-shop-prices">
        <h3 id="skin-shop-prices">CN outfit prices ({candidate.prices.length})</h3>
        {candidate.prices.length ? <ul className={styles.prices}>{candidate.prices.map(price => <li key={`${price.operator}:${price.name}:${price.source}`}>
          {/* The outfit itself where the release has its art; its owner's face otherwise. */}
          {price.image ? <span className={styles.outfit}><ContentImg src={price.image} alreadyPinned={price.image.startsWith('https://')} alt="" width={160} height={200} /></span>
            : <span className={styles.outfit}><OperatorFace record={faces.get(price.operator)} size={72} /></span>}
          <span className={styles.priceText}><span>{price.operator}</span><strong>{price.name}</strong></span>
          <a className={`ghost btn-sm ${styles.priceLink}`} href={price.source} target="_blank" rel="noreferrer"
            aria-label={`${price.operator} · ${price.name}, ${price.op} OP. Open price source`}>
            <RewardAmount resource="op" amount={price.op} /><ExternalLinkIcon />
          </a>
        </li>)}</ul> : <p className="sub">{TEXT.noPrices}</p>}
      </section>
      <section className={`panel ${styles.panel}`} aria-labelledby="skin-shop-rotations">
        <h3 id="skin-shop-rotations">CN shop rotations ({candidate.entries.length})</h3>
        {candidate.entries.length ? <ul className={styles.rotations}>{candidate.entries.map(entry => {
          const title = entry.event.replace(/^\[[^\]]+\]\s*/, '');
          const fresh = entry.rotations.flatMap(rotation => rotation.new);
          return <li key={entry.source}>
            <details>
              <summary>
                <span>{title} · {entry.rotations.length} {entry.rotations.length === 1 ? 'batch' : 'batches'}</span>
                {fresh.length > 0 && <span className={styles.stack} aria-hidden="true">
                  {fresh.slice(0, 6).map(outfit => <OperatorFace key={outfit} record={faces.get(outfitOwner(outfit))} size={28} />)}
                </span>}
              </summary>
              <ul className={styles.batches}>{entry.rotations.map(rotation => <li key={rotation.label}>
                <strong>{rotation.label}</strong> <span>{rotation.start} to {rotation.end}</span>
                <ul className={styles.outfitList}>
                  {rotation.new.map(outfit => <li key={`new:${outfit}`}><OperatorFace record={faces.get(outfitOwner(outfit))} size={28} /><span className={styles.skinTag} data-kind="new">New</span> {outfit}</li>)}
                  {rotation.returning.map(outfit => <li key={`returning:${outfit}`}><OperatorFace record={faces.get(outfitOwner(outfit))} size={28} /><span className={styles.skinTag} data-kind="returning">Returning</span> {outfit}</li>)}
                </ul>
              </li>)}</ul>
            </details>
            <a className="ghost btn-icon" href={entry.source} target="_blank" rel="noreferrer"
              aria-label={`CN notice for ${title}`} title="Open CN notice"><ExternalLinkIcon /></a>
          </li>;
        })}</ul> : <p className="sub">{TEXT.noRotations}</p>}
      </section>
    </div>}
  </section>;
}
