import { useCallback, useEffect, useState } from 'react';
import { RewardAmount } from '@/components/pulls/RewardAmount';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { useDashboardRequest } from './DashboardRequest';
import type { ShopReviewAction, ShopReviewStatus } from '@/lib/skin-shop-review/model';
import releaseStyles from './ReleaseQueue.module.css';
import styles from './SkinShopReview.module.css';

const formatDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich',
});

export default function SkinShopReview() {
  const request = useDashboardRequest();
  const [state, setState] = useState<ShopReviewStatus>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const refresh = useCallback(async (command?: { action: ShopReviewAction; id: string }) => {
    setBusy(true);
    setError('');
    try {
      const result = await request('/api/dashboard/skin-shop-review', command
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) }
        : { cache: 'no-store' });
      const value = await result.json();
      if (!result.ok) throw Error(value.error ?? 'Could not load the Skin Planner release.');
      setState(value);
      setConfirm(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the Skin Planner release.');
    } finally { setBusy(false); }
  }, [request]);
  useEffect(() => { void refresh(); }, [refresh]);

  const candidate = state?.candidate;
  const live = !!candidate && candidate.id === state?.liveId;
  const action = (name: ShopReviewAction) => { if (candidate) void refresh({ action: name, id: candidate.id }); };
  const publishAt = state?.publishAt;
  return <section className={`${releaseStyles.workspace} ${styles.review}`} aria-labelledby="skin-shop-release-heading">
    <div className={`panel release-status-panel ${styles.header}`}
      data-release-status={candidate ? live ? 'published' : state.held ? 'needs_review' : 'queued' : undefined}>
      <div className={styles.summary}>
        <h2 className="section-title" id="skin-shop-release-heading">Skin Planner release</h2>
        {!state && !error && <p role="status">Loading Skin Planner release…</p>}
        {state && !candidate && <p role="status">No CN outfit update is ready for review.</p>}
        {candidate && <div className={styles.status} role="status">
          <strong>{live ? 'Published' : state.held ? 'On hold' : 'Scheduled'}</strong>
          {!live && (state.held ? <span>Auto-publish paused</span> : publishAt != null &&
            <time dateTime={new Date(publishAt).toISOString()}>Auto-publish at {formatDate.format(publishAt)} Zurich time</time>)}
        </div>}
      </div>
      <div className={styles.actions}>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void refresh()}>Refresh</button>
        {!!candidate && !live && <>
          {state.held
            ? <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => action('resume')}>Resume auto-publish</button>
            : <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => action('hold')}>Hold update</button>}
          {confirm ? <>
            <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" className="primary btn-sm" disabled={busy} onClick={() => action('publish')}>Confirm publish</button>
          </> : <button type="button" className="primary btn-sm" disabled={busy} onClick={() => setConfirm(true)}>Publish now</button>}
        </>}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
    {!!candidate && <div className={styles.data}>
      <section className={`panel ${styles.panel}`} aria-labelledby="skin-shop-prices">
        <h3 id="skin-shop-prices">CN outfit prices</h3>
        {candidate.prices.length ? <ul className={styles.prices}>{candidate.prices.map(price => <li key={price.source}>
          <span>{price.operator} · {price.name}</span>
          <a className="ghost btn-sm" href={price.source} target="_blank" rel="noreferrer"
            aria-label={`${price.operator} · ${price.name}, ${price.op} OP. Open price source`}>
            <RewardAmount resource="op" amount={price.op} /><ExternalLinkIcon />
          </a>
        </li>)}</ul> : <p className="sub">No new price records.</p>}
      </section>
      <section className={`panel ${styles.panel}`} aria-labelledby="skin-shop-rotations">
        <h3 id="skin-shop-rotations">CN shop rotations</h3>
        {candidate.entries.length ? <ul className={styles.rotations}>{candidate.entries.map(entry => {
          const title = entry.event.replace(/^\[[^\]]+\]\s*/, '');
          return <li key={entry.source}>
            <details>
              <summary>{title} · {entry.rotations.length} {entry.rotations.length === 1 ? 'batch' : 'batches'}</summary>
              <ul className={styles.batches}>{entry.rotations.map(rotation => <li key={rotation.label}>
                <strong>{rotation.label}</strong> <span>{rotation.start} to {rotation.end}</span>
                <ul>{[...rotation.new, ...rotation.returning].map(outfit => <li key={outfit}>{outfit}</li>)}</ul>
              </li>)}</ul>
            </details>
            <a className="ghost btn-icon" href={entry.source} target="_blank" rel="noreferrer"
              aria-label={`CN notice for ${title}`} title="Open CN notice"><ExternalLinkIcon /></a>
          </li>;
        })}</ul> : <p className="sub">No shop rotations in this update.</p>}
      </section>
    </div>}
  </section>;
}
