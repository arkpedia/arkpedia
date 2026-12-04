import { useEffect, useState } from 'react';
import type { RecentCampaignChange } from '@/lib/dashboard/campaignStore';
import type { SponsorCampaign } from '@/lib/sponsors/campaigns';
import { campaignLabel } from './CampaignEditor';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import styles from './CampaignEditor.module.css';

export default function RecentCampaignChanges({ base, historyPath = '/dashboard/campaigns', onOpenHistory }: {
  base?: SponsorCampaign[]; historyPath?: string; onOpenHistory?: (id: string) => void;
}) {
  const fetch = useDashboardRequest();
  const [rows, setRows] = useState<RecentCampaignChange[]>([]);
  const [request, setRequest] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/dashboard/campaigns?view=recent', { signal: controller.signal });
        const result = await readDashboardJson<RecentCampaignChange[]>(response);
        if (!response.ok || !Array.isArray(result)) {
          throw new Error(dashboardErrorMessage(response, result, 'Could not load recent changes. Use Refresh to try again.'));
        }
        if (!controller.signal.aborted) { setRows(result); setStatus('ready'); setErrorMessage(''); }
      } catch (err) {
        if (!controller.signal.aborted) {
          setStatus('error');
          setErrorMessage(err instanceof Error ? err.message : 'Could not load recent changes. Use Refresh to try again.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [request, fetch]);

  return <section className={styles.workspace}><div className={'panel ' + styles.dashboardSection}>
    <div className={styles.sectionHeader}>
      <h2 className="section-title">Latest save per campaign</h2>
      <button className="btn-sm" type="button" disabled={status === 'loading'}
        onClick={() => { setStatus('loading'); setRequest(n => n + 1); }}>Refresh</button>
    </div>
    {status === 'loading' && <p role="status">Loading recent changes…</p>}
    {status === 'error' && <p role="alert">{errorMessage}</p>}
    {status === 'ready' && !rows.length && <p>No campaign edits yet.</p>}
    <ul className={styles.pageList}>{rows.map(row => {
      const source = base?.find(campaign => campaign.id === row.id);
      const change = row.cleared ? (source ? 'Reverted to published campaign' : base ? 'Campaign removed' : 'Campaign override cleared')
        : row.changes.join(', ') || (row.revision === 1 ? 'First admin save' : 'Campaign saved');
      return <li key={row.id} className={styles.changeRow}>
        <div><div className="reading-copy"><a
          href={historyPath + '?history=' + encodeURIComponent(row.id)}
          onClick={event => {
            if (onOpenHistory && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
              event.preventDefault();
              onOpenHistory(row.id);
            }
          }}>
          {campaignLabel(row.sponsor ? row : source ?? row)}</a></div><div>{change}</div></div>
        <div>{row.actor}<div className="sub"><time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleString()}</time> · v{row.revision}</div></div>
      </li>;
    })}</ul>
  </div></section>;
}
