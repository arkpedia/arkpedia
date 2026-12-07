import { useEffect, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import type { CampaignEdit, RecentCampaignChange } from '@/lib/dashboard/campaignStore';
import type { SponsorCampaign } from '@/lib/sponsors/campaigns';
import { campaignLabel } from './CampaignEditor';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest } from './DashboardRequest';
import { ADMIN_ICON, EmptyState, IconAction, Skeleton, StatusPill } from './admin/AdminKit';
import styles from './RecentCampaignChanges.module.css';

const TEXT = {
  heading: 'Latest save per campaign',
  intro: 'Open a campaign to see every saved version and restore its artwork.',
  refresh: 'Refresh',
  loading: 'Loading recent changes…',
  loadFailed: 'Could not load recent changes. Use Refresh to try again.',
  emptyTitle: 'No campaign edits yet.',
  emptyBody: 'Each campaign’s latest admin save appears here, with who made it and when.',
  reverted: 'Reverted to published campaign',
  removed: 'Campaign removed',
  cleared: 'Campaign override cleared',
  first: 'First admin save',
  savedOnly: 'Campaign saved',
  version: (revision: number) => `v${revision}`,
} as const;

export default function RecentCampaignChanges({ base, edits, historyPath = '/dashboard/campaigns', onOpenHistory }: {
  base?: SponsorCampaign[]; edits?: CampaignEdit[]; historyPath?: string; onOpenHistory?: (id: string) => void;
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
          throw new Error(dashboardErrorMessage(response, result, TEXT.loadFailed));
        }
        if (!controller.signal.aborted) { setRows(result); setStatus('ready'); setErrorMessage(''); }
      } catch (err) {
        if (!controller.signal.aborted) {
          setStatus('error');
          setErrorMessage(err instanceof Error ? err.message : TEXT.loadFailed);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [request, fetch]);

  return <section className={styles.root}><div className={'panel ' + styles.card}>
    <div className={styles.head}>
      <div>
        <h2 className="section-title">{TEXT.heading}</h2>
        <p className="sub">{TEXT.intro}</p>
      </div>
      <IconAction edge label={TEXT.refresh} icon={ADMIN_ICON.refresh} disabled={status === 'loading'}
        onClick={() => { setStatus('loading'); setRequest(n => n + 1); }} />
    </div>
    {status === 'loading' && <p role="status" className="visually-hidden">{TEXT.loading}</p>}
    {status === 'loading' && !rows.length && <div className={styles.rows}><Skeleton height={64} /><Skeleton height={64} /><Skeleton height={64} /></div>}
    {status === 'error' && <p role="alert">{errorMessage}</p>}
    {status === 'ready' && !rows.length && <EmptyState title={TEXT.emptyTitle}>{TEXT.emptyBody}</EmptyState>}
    {rows.length > 0 && <ul className={styles.rows}>{rows.map(row => {
      const source = base?.find(campaign => campaign.id === row.id);
      // The banner as it stands now: the admin's version when there is one, else the published one.
      const shown = edits?.find(edit => edit.id === row.id)?.campaign ?? source;
      const change = row.cleared ? (source ? TEXT.reverted : base ? TEXT.removed : TEXT.cleared)
        : row.changes.join(', ') || (row.revision === 1 ? TEXT.first : TEXT.savedOnly);
      return <li key={row.id} className={styles.row} data-admin-entry>
        {shown?.image
          ? <ContentImg className={styles.thumb} src={shown.image} alreadyPinned={shown.image.startsWith('https://')} alt="" width={shown.width} height={shown.height} />
          : <span className={styles.thumb} data-empty aria-hidden="true" />}
        <div className={styles.what}>
          <a className={styles.name}
            href={historyPath + '?history=' + encodeURIComponent(row.id)}
            onClick={event => {
              if (onOpenHistory && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                onOpenHistory(row.id);
              }
            }}>
            {campaignLabel(row.sponsor ? row : source ?? row)}</a>
          <span>{change}</span>
        </div>
        <div className={styles.who}>
          <span>{row.actor}</span>
          <span className="sub"><time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleString()}</time></span>
        </div>
        <StatusPill tone="muted">{TEXT.version(row.revision)}</StatusPill>
      </li>;
    })}</ul>}
  </div></section>;
}
