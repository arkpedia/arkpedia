import { useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import LocalTime from '@/components/ui/LocalTime';
import { PRIVACY_KEY, useAnalyticsDecision, useMediaDecision } from '@/lib/privacy/preferences';
import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { watchTabReturn } from '@/lib/hooks/tabReturn';
import { publicFeedOptions } from '@/lib/edition/liveApi';
import { appliesToEdition, type SiteUpdate } from '@/lib/site-updates/types';
import SiteUpdateContent from './SiteUpdateContent';
import styles from './SiteUpdate.module.css';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { announcementQuery, isAnnouncementLanguage, registerAnnouncement } from '@/lib/site-updates/translations';
import { SITE_UPDATES_TEXT } from './strings';

const VISIT_KEY = 'arkpedia:site-update-first-visit';

export default function MajorUpdateNotice({ pathname }: { pathname: string }) {
  const edition = usePageEdition();
  const link = useEditionHref();
  const seenKey = edition === 'endfield' ? 'arkpedia:endfield:site-update-last-seen' : 'arkpedia:site-update-last-seen';
  const t = useSiteText(SITE_UPDATES_TEXT);
  const [firstVisit, setFirstVisit] = useState<number | null>(null);
  const { lang, preview, index, version } = useContext(SiteTextContext);
  const query = announcementQuery(edition, lang, preview);
  const [notice, setNotice] = useState<{ query: string; row: SiteUpdate } | null>(null);
  const update = notice?.query === query ? notice.row : null;
  const mediaDecided = useMediaDecision();
  const analyticsDecided = useAnalyticsDecision();
  const enabled = mediaDecided && analyticsDecided && ![link('/whats-new'), link('/cookies')].includes(pathname) && !pathname.startsWith('/dashboard');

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
        const response = await fetch(`/api/site-updates?latest=1${query ? `&${query}` : ''}`,
          publicFeedOptions(controller.signal, preview || isAnnouncementLanguage(lang)));
        if (!response.ok) return;
        const [latest] = await response.json() as SiteUpdate[];
        const seen = Number(localStorage.getItem(seenKey) ?? 0);
        if (!controller.signal.aborted && latest && appliesToEdition(latest.edition, edition) && latest.publishedAt > Math.max(visitedAt, seen) &&
            !document.querySelector('dialog[open]')) setNotice({ query, row: latest });
      } catch { /* Optional announcement. */ }
      finally { pending = false; }
    }
    const syncSeen = (event: StorageEvent) => {
      if (event.key === seenKey) setNotice(current => current && current.row.publishedAt > Number(event.newValue) ? current : null);
    };
    void load();
    const stopWatching = watchTabReturn(load);
    window.addEventListener('storage', syncSeen);
    return () => {
      controller.abort();
      stopWatching();
      window.removeEventListener('storage', syncSeen);
    };
  }, [firstVisit, enabled, query, version, edition, seenKey, preview, lang]);

  if (!update || !enabled) return null;
  function close() {
    if (!update) return;
    try { localStorage.setItem(seenKey, String(update.publishedAt)); } catch {}
    setNotice(null);
  }

  registerAnnouncement(index, update);
  return <ImportDialog publishedTranslation title={update.title} titleLang={update.titleLang} onClose={close}>
    <p className="hint"><LocalTime iso={new Date(update.publishedAt).toISOString()} precision="day" /></p>
    <SiteUpdateContent content={update} />
    <div className={styles.actions}>
      <Link prefetch={false} className="ghost btn-sm" href={link('/whats-new')} onClick={close}>{t('notice.all')}</Link>
      <button type="button" className="primary btn-sm" onClick={close}>{t('notice.gotIt')}</button>
    </div>
  </ImportDialog>;
}
