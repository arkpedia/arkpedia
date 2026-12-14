import type { Appearance } from '@/lib/operators/operatorAppearances';
import styles from './OperatorPage.module.css';
import { useAppearanceName } from './useAppearanceName';
import { useCaptionHandoff } from './useCaptionHandoff';

/** Reserve the tallest caption so long outfit names never resize the artwork. */
export default function OperatorArtworkCaption({ operator, appearances, activeIndex, prices }: {
  /** Whose outfits these are, for their official names in the reader's language. */
  operator: string;
  appearances: Appearance[];
  activeIndex: number;
  prices: Record<string, string>;
}) {
  const appearanceName = useAppearanceName();
  const label = appearances[activeIndex]?.label ?? null;
  const motion = useCaptionHandoff(label, activeIndex, appearances.length);
  return <div className={styles.artworkCaption} aria-live="polite" aria-atomic="true">
    {appearances.map((appearance, index) => <div key={`${appearance.label}:${motion.revision}`} className={styles.artworkCaptionVariant}
      aria-hidden={index !== activeIndex} data-current={index === activeIndex}
      data-artwork-caption={index === activeIndex && motion.revision > 0 ? 'enter' : appearance.label === motion.previous ? 'exit' : undefined}
      data-dir={motion.dir}>
      <span className={styles.artworkName} data-caption-name>{appearanceName(appearance.label, operator)}</span>
      {prices[appearance.label] && <span className={styles.artworkPrice} data-caption-price>{prices[appearance.label]}</span>}
    </div>)}
  </div>;
}
