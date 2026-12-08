import { windowCountdown } from '@/lib/schedule/gameWindow';
import { useEffect, useState } from 'react';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from './strings';

function formatRemaining(ms: number, t: SiteText<typeof COMMON_TEXT.messages>): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return t('countdown.days', { days, hours, minutes });
  if (hours > 0) return t('countdown.hours', { hours, minutes, seconds });
  return t('countdown.minutes', { minutes, seconds });
}

/** `label` is already in the reader's language: the caller's own text. The window's own labels
 *  ("Starts in", "Ends in") are named by windowCountdown and said here. */
export default function CountdownTimer({ target, label, start, closed = false }: { target: Date; label?: string; start?: Date; closed?: boolean }) {
  const t = useSiteText(COMMON_TEXT);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Avoid a server/client mismatch -- render nothing meaningful until
  // mounted, since "now" can only be known client-side.
  if (!now) return <span className="countdown-timer">--</span>;

  const state = start ? windowCountdown(start, target, now) : null;
  const remaining = state?.remaining ?? target.getTime() - now.getTime();
  const activeLabel = state ? (state.label === 'Starts in' ? t('countdown.startsIn') : t('countdown.endsIn')) : label;
  if (remaining <= 0) return <span className="countdown-timer countdown-timer-closed">{t('countdown.ended')}</span>;
  const status = closed ? 'closed' : state?.label === 'Starts in' ? 'starts' : 'ends';
  const time = formatRemaining(remaining, t);
  return (
    <span className={`countdown-timer countdown-timer-${status}`}>
      {activeLabel ? t('countdown.labelled', { label: activeLabel, time }) : time}
    </span>
  );
}
