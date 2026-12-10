import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';

/** Shared understated beta label used by the site brand and account setup. */
export default function BetaLabel({ className = '' }: { className?: string }) {
  const t = useSiteText(COMMON_TEXT);
  return <span className={`beta-label${className ? ` ${className}` : ''}`}>{t('beta')}</span>;
}
