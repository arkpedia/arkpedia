import Image from '@/components/content/ContentImage';
import { usePlannerText } from './usePlannerText';
import { useReadout } from '@/lib/ui/useReadout';

/** A sanity figure with the game's sanity symbol (the one the stage pages and the Pull Planner draw),
 *  and the word for a screen reader: the symbol is the label for everyone else. */
export default function SanityAmount({ amount, size = 'small' }: { amount: number; size?: 'small' | 'large' }) {
  const { t } = usePlannerText();
  const px = size === 'large' ? 26 : 14;
  // The large one is a plan's total: it re-prints when the reader's change moves it (useReadout).
  const ref = useReadout<HTMLSpanElement>(size === 'large' ? amount : null);
  return (
    <span className={`planner-sanity-amount${size === 'large' ? ' large' : ''}`}>
      <Image src="/stat-icons/sanity.webp" width={px} height={px} alt="" />
      <span ref={size === 'large' ? ref : undefined}>{amount.toLocaleString('en-US')}</span>
      <span className="visually-hidden">{t('sanity.word')}</span>
    </span>
  );
}
