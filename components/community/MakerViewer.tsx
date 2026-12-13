import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { LazyOperatorPreview } from '@/components/operators/LazyOperatorPreview';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteLabel } from '@/lib/i18n/useSiteText';
import type { TierItem } from '@/lib/tier-list/catalogue';
import { officialTileText } from './makerParts';
import { isSvgMark } from './tierTile';
import styles from './TierList.module.css';

const Artwork = dynamic(() => import('@/components/skins/SkinZoomOverlay'), { ssr: false });
const EndfieldOperatorPreview = dynamic(() => import('./EndfieldOperatorPreview'), { ssr: false });

interface Props {
  root: RefObject<HTMLElement | null>;
  wasDrag: () => boolean;
  pool: readonly TierItem[];
  placed: readonly string[];
  byId: ReadonlyMap<string, TierItem>;
}

interface Selection {
  items: readonly TierItem[];
  index: number;
}

/** One listener for the whole board and pool, as for dragging. Snapshot the reader's
 * current order when they open a tile, including images still offscreen. Cycling
 * only updates this component, never the board, its storage or a quiz's marks. */
export default function MakerViewer({ root, wasDrag, pool, placed, byId }: Props) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const close = useCallback(() => setSelection(null), []);
  const step = useCallback((by: number) => {
    setSelection(current => current && {
      ...current, index: (current.index + by + current.items.length) % current.items.length,
    });
  }, []);
  const names = useOfficialRecordNames();
  // Reuse the translated image controls without bundling the polls catalogue.
  const label = useSiteLabel('polls');

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const open = (event: MouseEvent) => {
      // Keyboard activation has no pointerdown and must work immediately after a drag.
      if (event.defaultPrevented || (event.detail && wasDrag())) return;
      const tile = (event.target as Element).closest<HTMLButtonElement>('button[data-item]');
      if (!tile) return;
      const items = tile.closest('[data-pool-list]') ? pool : placed.flatMap(id => byId.get(id) ?? []);
      const index = items.findIndex(item => item.id === tile.dataset.item);
      if (index < 0) return;
      tile.focus({ preventScroll: true });
      setSelection({ items, index });
    };
    host.addEventListener('click', open);
    return () => host.removeEventListener('click', open);
  }, [root, wasDrag, pool, placed, byId]);

  const count = selection?.items.length ?? 0;
  useEffect(() => {
    if (!count) return;
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'Escape') { close(); return; }
      if (count < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [aria-pressed], [role="slider"], [role="combobox"], [role="tablist"], [role="radiogroup"]')) return;
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close, count, step]);

  if (!selection) return null;
  const item = selection.items[selection.index];
  const navigation = count > 1 && <div className={styles.viewerNav}>
    <button type="button" className="ghost btn-icon" aria-label={label('image.previous', 'Previous')} onClick={() => step(-1)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m12 5-5 5 5 5" /></svg>
    </button>
    <span aria-live="polite" style={{ minWidth: `${String(count).length * 2 + 3}ch` }}>{selection.index + 1} / {count}</span>
    <button type="button" className="ghost btn-icon" aria-label={label('image.next', 'Next')} onClick={() => step(1)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m8 5 5 5-5 5" /></svg>
    </button>
  </div>;
  if (item.kind === 'icons') return <LazyOperatorPreview key={item.id} nativeModal
    item={{ name: item.operator, rarity: item.rarity, icon: item.image }} navigation={navigation} onClose={close} />;
  if (item.kind === 'efOperators') return <EndfieldOperatorPreview key={item.id} item={item} navigation={navigation} onClose={close} />;
  return <Artwork image={item.image} name={officialTileText(item, names).name} dynamic={null}
    gallery={{ navigation, lightBackground: isSvgMark(item) }} onClose={close} />;
}
