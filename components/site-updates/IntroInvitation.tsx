import { useEffect, useState } from 'react';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import { PRIVACY_KEY, useAnalyticsDecision, useMediaDecision } from '@/lib/privacy/preferences';
import styles from './SiteUpdate.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SITE_UPDATES_TEXT } from './strings';

const INTRO_KEY = 'arkpedia:intro-offer-v1';

export default function IntroInvitation({ pathname }: { pathname: string }) {
  const t = useSiteText(SITE_UPDATES_TEXT);
  const [pending, setPending] = useState(false);
  const mediaDecided = useMediaDecision();
  const analyticsDecided = useAnalyticsDecision();

  useEffect(() => {
    try {
      const offer = localStorage.getItem(INTRO_KEY);
      const firstVisit = offer === 'pending' || (offer === null && localStorage.getItem(PRIVACY_KEY) === null);
      if (firstVisit && offer === null) localStorage.setItem(INTRO_KEY, 'pending');
      setPending(firstVisit);
    } catch { /* The Intro remains available in About. */ }
  }, []);

  if (!pending || pathname !== '/' || !mediaDecided || !analyticsDecided) return null;
  function dismiss() {
    try { localStorage.setItem(INTRO_KEY, 'dismissed'); } catch {}
    setPending(false);
  }

  return <ImportDialog title={t('invite.title')} onClose={dismiss}>
    <p>{t('invite.body')}</p>
    <div className={styles.actions}>
      <button className="ghost btn-sm" type="button" onClick={dismiss}>{t('invite.skip')}</button>
      <Link prefetch={false} className="btn primary btn-sm" href="/intro" onClick={dismiss}>{t('invite.start')}</Link>
    </div>
  </ImportDialog>;
}
