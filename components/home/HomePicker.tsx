import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { HOME_THUMBNAILS } from '@/lib/home/previews';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import styles from './HomeScreen.module.css';

type Props = {
  label: string;
  items: { id: string; name: string }[];
  selected: string;
  onSelect: (id: string) => void;
};

export default function HomePicker({ label, items, selected, onSelect }: Props) {
  const t = useSiteText(COMMON_TEXT);
  const group = useId();
  const [ends, setEnds] = useState({ top: true, bottom: false });
  const grid = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const list = grid.current;
    if (!list) return;
    function measure() {
      if (!list) return;
      const top = list.scrollTop <= 1;
      const bottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
      setEnds(current => current.top === top && current.bottom === bottom ? current : { top, bottom });
    }
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    list.addEventListener('scroll', measure);
    return () => {
      list.removeEventListener('scroll', measure);
      resize.disconnect();
    };
  }, []);

  // Reveal a linked or keyboard-selected tile without scrolling the player off screen.
  useLayoutEffect(() => {
    const list = grid.current;
    const tile = list?.querySelector('input:checked')?.parentElement;
    if (!list || !tile) return;
    const top = tile.offsetTop;
    const bottom = top + tile.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [selected]);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const list = event.currentTarget;
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    const current = items.findIndex(item => item.id === selected);
    const next = {
      ArrowLeft: current - 1, ArrowRight: current + 1,
      ArrowUp: current - columns, ArrowDown: current + columns,
      Home: 0, End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(next, items.length - 1));
    if (index === current) return;
    list.querySelectorAll('input')[index].focus({ preventScroll: true });
    onSelect(items[index].id);
  }

  function arrow(direction: -1 | 1) {
    const up = direction === -1;
    const end = up ? ends.top : ends.bottom;
    const title = t(up ? 'scroll.back' : 'scroll.on', { label });
    return <button type="button" className="ghost btn-icon" title={title} aria-label={title}
      aria-controls={group} aria-disabled={end} onClick={() => {
        const list = grid.current;
        if (list && !end) list.scrollTop += direction * (list.clientHeight + parseFloat(getComputedStyle(list).rowGap));
      }}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d={up ? 'm5 12 5-5 5 5' : 'm5 8 5 5 5-5'} />
      </svg>
    </button>;
  }

  const activeName = items.find(item => item.id === selected)?.name;
  return <div className={styles.picker}>
    <div className={styles.heading}>
      <h2 className="section-title">{label}</h2>
      <span title={activeName}>{activeName}</span>
      <div className={styles.arrows}>{arrow(-1)}{arrow(1)}</div>
    </div>
    <div id={group} className={styles.grid} ref={grid} role="radiogroup" aria-label={label} onKeyDown={navigate}>
      {items.map(({ id, name }) => <label key={id} className={styles.choice} title={name}>
        <input type="radio" name={group} value={id} checked={selected === id} onChange={() => onSelect(id)} />
        {id === 'none' ? <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 3l18 18M6 6H2v12h12m4 0h4V6H10M5 15l4-4 2 2m4-4 4 4" />
        </svg> : <ContentImg src={`${HOME_THUMBNAILS}/${id}.webp`} alt="" draggable={false} />}
        <span>{name}</span>
        {selected === id && <svg aria-hidden="true" className={styles.check} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m3 8 3 3 7-7" />
        </svg>}
      </label>)}
    </div>
  </div>;
}
