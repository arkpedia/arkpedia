import { useEditionHref } from '@/lib/edition/pageEdition';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import XButton from '@/components/ui/XButton';
import { readPrivacy, savePrivacy, useAnalyticsDecision, useMediaDecision } from '@/lib/privacy/preferences';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PRIVACY_PROMPT_TEXT } from './promptStrings';

export default function StatisticsPrompt() {
  const link = useEditionHref();
  const { pathname } = useRouter();
  const text = useSiteText(PRIVACY_PROMPT_TEXT);
  const decided = useAnalyticsDecision(), mediaDecided = useMediaDecision();
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState(false);
  if (pathname === link('/cookies') || !mediaDecided || decided || dismissed) return null;
  const choose = (analytics: boolean) => {
    try { savePrivacy({ ...readPrivacy(), analytics }); }
    catch {
      if (analytics) { setError(true); return; }
      // Refusing still dismisses this tab when browser storage is unavailable.
      setDismissed(true);
    }
  };
  return <section className="statistics-prompt panel reading-copy" role="region" aria-label={text('statistics.region')}>
    <div className="statistics-prompt-heading"><h2 className="entity-title entity-title-sm">{text('statistics.title')}</h2><XButton label={text('statistics.close')} onClick={() => choose(false)} /></div>
    <p>{text('statistics.body')}</p>
    <div className="statistics-prompt-actions"><button type="button" className="ghost btn-sm" onClick={() => choose(true)}>{text('statistics.allow')}</button><button type="button" className="ghost btn-sm" onClick={() => choose(false)}>{text('prompt.noThanks')}</button></div>
    <Link prefetch={false} href={link('/cookies')}>{text('prompt.choices')}</Link>
    {error && <p role="alert">{text('statistics.saveFailed')}</p>}
  </section>;
}
