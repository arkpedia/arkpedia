import Link from 'next/link';
import { useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import type { Artwork, Section } from '../lib/archive';
import { operatorPath } from '../lib/operators';
import { siteHref } from '../lib/siteHref';
import GameArt, { useGameArt } from './GameArt';
import styles from './ArtworkDialog.module.css';

export default function ArtworkDialog({ item, section, items = [item], show, close, closeUp }: {
  item: Artwork; closeUp?: string; section?: Section; items?: Artwork[]; show?: (id: string) => void; close: () => void;
}) {
  const art = useGameArt();
  const [detail, setDetail] = useState(false);
  const image = detail && closeUp ? closeUp : item.image;
  const index = items.indexOf(item);
  const step = (by: number) => show?.(items[(index + by + items.length) % items.length].id);
  // A cached image can decode before passive effects run. Bind the displayed item at commit.
  useClientLayoutEffect(() => {
    if (!show || items.length < 2) return;
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return <ImportDialog title={item.name} onClose={close}
    className={`account-dialog-fit ${section === 'bosses' ? styles.portrait : styles.viewer}`}>
    <a className={styles.image} href={art(image)} data-detail={detail && !!closeUp || undefined} target="_blank" rel="noopener noreferrer"
      aria-label={`Open full-size artwork for ${item.name} in a new tab`}>
      <GameArt eager key={image} src={image} alt={item.name} />
    </a>
    <div className={styles.controls}>
      {closeUp && <button className="ghost btn-sm" type="button" onClick={() => setDetail(!detail)}>
        {detail ? 'Show reveal' : 'Show close-up'}
      </button>}
      {item.inGameName && <span className="hint">In game · {item.inGameName}</span>}
      {show && items.length > 1 && <div className={styles.sequence}>
        <button className="ghost btn-icon" type="button" aria-label="Previous artwork" aria-keyshortcuts="ArrowLeft" onClick={() => step(-1)}>‹</button>
        <span className={styles.position} role="status">
          <span className="visually-hidden">{item.name}, </span>{index + 1} / {items.length}
        </span>
        <button className="ghost btn-icon" type="button" aria-label="Next artwork" aria-keyshortcuts="ArrowRight" onClick={() => step(1)}>›</button>
      </div>}
      {item.operator && <Link className="ghost" href={siteHref(operatorPath(item.operator))} prefetch={false}>View operator</Link>}
      {section === 'stories' && item.version && <Link className="ghost" prefetch={false}
        href={{ pathname: siteHref('/archive'), query: { section: 'patches', item: item.version } }}>Version {item.version}</Link>}
    </div>
  </ImportDialog>;
}
