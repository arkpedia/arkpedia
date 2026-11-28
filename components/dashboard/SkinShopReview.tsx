import { useCallback, useEffect, useState } from 'react';
import { useDashboardRequest } from './DashboardRequest';
import type { ShopReviewAction, ShopReviewStatus } from '@/lib/skin-shop-review/model';
import styles from './ReleaseQueue.module.css';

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
  return <section className={styles.workspace} aria-labelledby="skin-shop-release-heading">
    <div className={`panel ${styles.detail} ${styles.review}`}>
      <div className={styles.row}>
        <h2 className="section-title" id="skin-shop-release-heading">Skin Planner release</h2>
        <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => void refresh()}>Refresh</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!state && !error && <p role="status">Loading Skin Planner release…</p>}
      {state && !candidate && <p role="status">No CN outfit update is ready for review.</p>}
      {candidate && <>
        <div role="status">
          <strong>{live ? 'Published' : state.held ? 'On hold' : 'Scheduled'}</strong>
          {!live && (state.held
            ? <p>Automatic publication is paused until you resume it.</p>
            : <p>Automatic publication <time dateTime={new Date(state.publishAt!).toISOString()}>{formatDate.format(state.publishAt!)} Zurich time</time>.</p>)}
        </div>
        {!live && <div className={styles.row}>
          {state.held
            ? <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => action('resume')}>Resume auto-publish</button>
            : <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => action('hold')}>Hold update</button>}
          {confirm ? <>
            <button type="button" className="primary btn-sm" disabled={busy} onClick={() => action('publish')}>Confirm publish</button>
            <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
          </> : <button type="button" className="primary btn-sm" disabled={busy} onClick={() => setConfirm(true)}>Publish now</button>}
        </div>}
        <h3>CN outfit prices</h3>
        {candidate.prices.length ? <ul className={styles.pages}>{candidate.prices.map(price => <li key={price.source}>
          <span>{price.operator} · {price.name}</span>
          <a className="ghost btn-sm" href={price.source} target="_blank" rel="noreferrer">{price.op} OP <span aria-hidden>↗</span></a>
        </li>)}</ul> : <p>No new price records.</p>}
        <h3>CN shop rotations</h3>
        {candidate.entries.length ? <ul className={styles.pages}>{candidate.entries.map(entry => <li key={entry.source}>
          <details>
            <summary>{entry.event.replace(/^\[[^\]]+\]\s*/, '')} · {entry.rotations.length} {entry.rotations.length === 1 ? 'batch' : 'batches'}</summary>
            <ul>{entry.rotations.map(rotation => <li key={rotation.label}>
              <strong>{rotation.label}</strong> · {rotation.start} to {rotation.end}
              <ul>{[...rotation.new, ...rotation.returning].map(outfit => <li key={outfit}>{outfit}</li>)}</ul>
            </li>)}</ul>
          </details>
          <a className="ghost btn-sm" href={entry.source} target="_blank" rel="noreferrer">CN notice <span aria-hidden>↗</span></a>
        </li>)}</ul> : <p>No shop rotations in this update.</p>}
      </>}
    </div>
  </section>;
}
