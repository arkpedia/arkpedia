import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import controls from '@/components/operators/OperatorAppearancePicker.module.css';
import caption from '@/components/operators/OperatorPage.module.css';
import { useCaptionHandoff } from '@/components/operators/useCaptionHandoff';
import { stepArtwork, type Artwork } from '../lib/media';
import styles from './OperatorMedia.module.css';

export interface ArtworkChoice {
  items: Artwork[];
  index: number;
  /** The way the turn goes (1 next, -1 back): the stage's shutter cuts that way. */
  select: (index: number, direction: number) => void;
}

function Preview({ item }: { item: Artwork }) {
  const [failed, setFailed] = useState(false);
  if (!item.thumbnail || failed) return <span aria-hidden="true">{item.level ? `P${item.level}` : 'Art'}</span>;
  return <ContentImg alreadyPinned alt="" width={96} height={54} draggable={false} src={item.thumbnail}
    ref={image => { if (image?.complete && !image.naturalWidth) setFailed(true); }}
    onError={() => setFailed(true)} />;
}

// Match the outfit picker, but name each unlock by its potential level and official title.
export default function ArtworkPicker({ items, index, select, rotating, toggle, countdown, target }: ArtworkChoice & {
  target: string;
  rotating?: boolean;
  toggle?: () => void;
  /** With motion on, the bar draining under the play button is rotation's clock: its end
   *  asks for the next turn (OperatorMedia's tryAdvance). A new key refills it. */
  countdown?: { key: string; end: () => void };
}) {
  /* The caption hands off as Arkpedia's outfit caption does (styles/core/motion.css). By
     place, not URL: the first picture's URL changes when its splash falls back to the
     portrait, which is no turn. */
  const motion = useCaptionHandoff(String(index), index, items.length);
  if (items.length < 2) return null;
  const playLabel = rotating ? 'Pause artwork rotation' : 'Start artwork rotation';
  return <div className={`${controls.picker} ${styles.picker}`} role="group" aria-label="Operator artwork">
    <div className={`${caption.artworkCaption} ${styles.caption}`} aria-live={rotating ? 'off' : 'polite'} aria-atomic="true">
      {items.map((item, i) => <div key={`${i === 0 ? 'base' : item.url}:${motion.revision}`} className={caption.artworkCaptionVariant}
        data-current={index === i} aria-hidden={index !== i}
        data-artwork-caption={index === i && motion.revision > 0 ? 'enter' : String(i) === motion.previous ? 'exit' : undefined}
        data-dir={motion.dir}>
        <span className={caption.artworkName} data-caption-name>
          {item.label}
          {!toggle && item.artist && <span className={styles.artist}>Artist · {item.artist}</span>}
        </span>
        <span className={caption.artworkPrice} data-caption-price>{i + 1} / {items.length}</span>
      </div>)}
    </div>
    <div className={`${controls.controls} ${controls.withArrows} ${styles.controls}`}>
      <button type="button" className={`${controls.arrow} ${controls.previous}`}
        aria-label="Previous artwork" aria-controls={target} onClick={() => select(stepArtwork(index, -1, items.length), -1)}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m10 3-5 5 5 5" /></svg>
      </button>
      <div className={styles.previews} role="group" aria-label="Choose artwork">
        {items.map((item, i) => <button type="button" key={i === 0 ? 'base' : item.url}
          className={`btn-bare pick-card ${controls.thumbnail} ${styles.preview}`} title={item.label}
          aria-pressed={i === index} aria-label={`${item.label}, ${i + 1} of ${items.length}`}
          aria-controls={target} tabIndex={i === index ? 0 : -1} onClick={() => select(i, Math.sign(i - index))}
          onKeyDown={event => {
            const key = event.key;
            const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1 :
              key === 'ArrowRight' ? stepArtwork(i, 1, items.length) : key === 'ArrowLeft' ? stepArtwork(i, -1, items.length) : null;
            if (next === null) return;
            event.preventDefault();
            // The arrows wrap, so they go their own way; Home and End go toward their end.
            select(next, key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : Math.sign(next - index));
            event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus({ preventScroll: true });
          }}>
          <Preview item={item} />
        </button>)}
      </div>
      <button type="button" className={`${controls.arrow} ${controls.next}`}
        aria-label="Next artwork" aria-controls={target} onClick={() => select(stepArtwork(index, 1, items.length), 1)}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 3 5 5-5 5" /></svg>
      </button>
      {toggle && <button type="button" className={`${controls.play} ${styles.play}`} aria-label={playLabel} title={playLabel}
        aria-controls={target} onClick={toggle}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
          {rotating ? <path d="M3 2h4v12H3zm6 0h4v12H9z" /> : <path d="m4 2 10 6-10 6z" />}
        </svg>
        {countdown && <span key={countdown.key} className={styles.countdown} data-ef-countdown aria-hidden="true"
          onAnimationEnd={countdown.end} />}
      </button>}
    </div>
  </div>;
}
