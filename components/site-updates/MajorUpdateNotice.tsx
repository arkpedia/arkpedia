import { useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import LocalTime from '@/components/ui/LocalTime';
import { PRIVACY_KEY, useAnalyticsDecision, useMediaDecision } from '@/lib/privacy/preferences';
import type { SiteUpdate } from '@/lib/site-updates/types';
import SiteUpdateContent from './SiteUpdateContent';
import styles from './SiteUpdate.module.css';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { announcementLanguageQuery, registerAnnouncement } from '@/lib/site-updates/translations';
import { SITE_UPDATES_TEXT } from './strings';

const VISIT_KEY = 'arkpedia:site-update-first-visit';
const SEEN_KEY = 'arkpedia:site-update-last-seen';

export default function MajorUpdateNotice({ pathname }: { pathname: string }) {
  const t = useSiteText(SITE_UPDATES_TEXT);
  const [firstVisit, setFirstVisit] = useState<number | null>(null);
  const { lang, preview, index, version } = useContext(SiteTextContext);
  const query = announcementLanguageQuery(lang, preview);
  const [notice, setNotice] = useState<{ query: string; row: SiteUpdate } | null>(null);
  const update = notice?.query === query ? notice.row : null;
  const mediaDecided = useMediaDecision();
  const analyticsDecided = useAnalyticsDecision();
  const enabled = mediaDecided && analyticsDecided && !['/intro', '/whats-new', '/cookies'].includes(pathname) && !pathname.startsWith('/dashboard');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VISIT_KEY);
      const first = saved === null ? (localStorage.getItem(PRIVACY_KEY) === null ? Date.now() : 0) : Number(saved);
      if (saved === null) localStorage.setItem(VISIT_KEY, String(first));
      setFirstVisit(first);
    } catch { /* Keep automatic notices off when dismissal cannot persist. */ }
  }, []);

  useEffect(() => {
    if (firstVisit === null || !enabled) return;
    const visitedAt = firstVisit;
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch(`/api/site-updates?latest=1${query ? `&${query}` : ''}`, { signal: controller.signal });
        if (!response.ok) return;
        const [latest] = await response.json() as SiteUpdate[];
        const seen = Number(localStorage.getItem(SEEN_KEY) ?? 0);
        if (!controller.signal.aborted && latest && latest.publishedAt > Math.max(visitedAt, seen) &&
            !document.querySelector('dialog[open]')) setNotice({ query, row: latest });
      } catch { /* Optional announcement. */ }
      finally { pending = false; }
    }
    const syncSeen = (event: StorageEvent) => {
      if (event.key === SEEN_KEY) setNotice(current => current && current.row.publishedAt > Number(event.newValue) ? current : null);
    };
    void load();
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('storage', syncSeen);
    return () => {
      controller.abort();
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('storage', syncSeen);
    };
  }, [firstVisit, enabled, query, version]);

  if (!update || !enabled) return null;
  function close() {
    if (!update) return;
    try { localStorage.setItem(SEEN_KEY, String(update.publishedAt)); } catch {}
    setNotice(null);
  }

  registerAnnouncement(index, update);
  return <ImportDialog publishedTranslation title={update.title} titleLang={update.titleLang} onClose={close}>
    <p className="hint"><LocalTime iso={new Date(update.publishedAt).toISOString()} precision="day" /></p>
    <SiteUpdateContent content={update} />
    <div className={styles.actions}>
      <Link prefetch={false} className="ghost btn-sm" href="/whats-new" onClick={close}>{t('notice.all')}</Link>
      <button type="button" className="primary btn-sm" onClick={close}>{t('notice.gotIt')}</button>
    </div>
  </ImportDialog>;
}
