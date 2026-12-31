import { useRef, useState, type TouchEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { mangaPageImage, type MangaChapter, type MangaMode } from '@/lib/story/mangaReader';
import { STORY_TEXT } from './strings';
import styles from './MangaReader.module.css';

interface Props {
  chapter: MangaChapter;
  setRatio:(ratio:number)=>void; clean:boolean; toggleControls: () => void;
  pages: string[];
  page: number;
  first: number;
  last: number;
  mode: MangaMode;
  zoom: boolean;
  seek: { page:number };
  jump: (number:number) => void;
  reading: 'rtl' | 'ltr';
  onScrollPage: (number:number) => void;
}

function Sheet({ src, chapter, number, visible, width, report }: {
  src:string; chapter:MangaChapter; number:number; visible:boolean; width:number; report?:(ratio:number)=>void;
}) {
  const t = useSiteText(STORY_TEXT);
  const [ratio, setRatio] = useState('1200 / 1691');
  const [loaded, setLoaded] = useState('');
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const url = visible && width ? mangaPageImage(src, width, window.devicePixelRatio) : '';
  return <div className={styles.sheet} style={{ aspectRatio:ratio }} data-page={number}>
    {url && (failed === url
      ? <div className={styles.error} dir="ltr" role="alert">
        <span>{t('comic.failed')}</span>
        <button type="button" className="ghost btn-sm" onClick={() => { setAttempt(value => value + 1); setFailed(''); }}>{t('comic.retry')}</button>
        <a href={src} className="ghost btn-sm" rel="noopener noreferrer" target="_blank">{t('comic.original')}</a>
      </div>
      : <>
        {loaded !== url && <span role="status" dir="ltr" className={styles.pending}>{t('comic.loadingPage', { page:number })}</span>}
        <ContentImg key={url + attempt} src={url} alt={t('comic.alt', { title:chapter.title, page:number, total:chapter.pages })}
          draggable={false} onError={() => setFailed(url)} onLoad={event => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth && naturalHeight) { setRatio(naturalWidth + ' / ' + naturalHeight); report?.(naturalWidth / naturalHeight); }
            setLoaded(url);
          }} />
      </>)}
  </div>;
}

/** Strip placeholders retain their measured ratio after their image has left the viewport.
 * Even a hundred-page chapter has only visible sheets in the browser's image tree. */
export default function MangaReaderPages({ chapter, pages, first, last, mode, zoom, seek, jump, reading, onScrollPage, page, setRatio, clean, toggleControls }: Props) {
  const t = useSiteText(STORY_TEXT);
  const viewport = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x:number; y:number } | null>(null);
  const [visible, setVisible] = useState<number[]>([]);
  const [width, setWidth] = useState(0);
  const strip = mode === 'strip';
  const rtl = reading === 'rtl';
  const position = useRef(page);
  const pair = last !== first;
  useClientLayoutEffect(() => { position.current = page; }, [page]);

  useClientLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const sheet = root.querySelector<HTMLElement>('[data-page]');
    if (!sheet) return;
    function measure() {
      if (!sheet || !root) return;
      setWidth(strip || zoom ? sheet.clientWidth : Math.min(sheet.clientWidth, Math.ceil(root.clientHeight * .75)));
      if (strip) {
        const row = root.querySelector<HTMLElement>('[data-page="' + position.current + '"]');
        if (row) root.scrollTop = row.offsetTop;
      } else {
        root.scrollTop = 0;
        root.scrollLeft = rtl ? root.scrollWidth : 0;
      }
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    return () => resize.disconnect();
  }, [mode, strip, zoom, pair, rtl, seek]);

  useClientLayoutEffect(() => {
    const root = viewport.current;
    if (!strip || !root) return;
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-page]'));
    let pending = 0;
    let previous = root.scrollTop;
    function update() {
      pending = 0;
      if (!root) return;
      const top = root.scrollTop;
      const bottom = top + root.clientHeight;
      const inView: number[] = [];
      let candidate = position.current;
      for (const [i, row] of rows.entries()) {
        if (row.offsetTop >= bottom) break;
        if (row.offsetTop + row.offsetHeight <= top) continue;
        inView.push(i + 1);
        if (row.offsetTop <= top + root.clientHeight * .4) candidate = i + 1;
      }
      setVisible(old => inView.length === old.length && inView.every((item,i) => old[i] === item) ? old : inView);
      if (top !== previous) {
        previous = top;
        onScrollPage(bottom >= root.scrollHeight - 1 && top > 0 ? pages.length : candidate);
      }
    }
    const schedule = () => { if (!pending) pending = requestAnimationFrame(update); };
    update();
    const sizes = new ResizeObserver(schedule);
    sizes.observe(root);
    rows.forEach(row => sizes.observe(row));
    root.addEventListener('scroll', schedule, { passive:true });
    return () => { root.removeEventListener('scroll', schedule); sizes.disconnect(); cancelAnimationFrame(pending); };
  }, [strip, pages.length, seek, onScrollPage]);

  const allowed = !strip && !zoom;
  function start(event: TouchEvent) {
    const point = event.touches[0];
    touch.current = allowed && event.touches.length === 1 && (window.visualViewport?.scale ?? 1) === 1
      ? { x:point.clientX, y:point.clientY } : null;
  }
  function end(event: TouchEvent) {
    const from = touch.current;
    touch.current = null;
    if (!from || event.touches.length || !allowed) return;
    const dx = event.changedTouches[0].clientX - from.x;
    const dy = event.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    jump((dx > 0) === rtl ? last + 1 : first - 1);
  }

  return <div className={styles.stage}>
    <div className={styles.viewport} ref={viewport} data-mode={mode} data-zoom={zoom}
      tabIndex={0} role="region" aria-label={t('comic.reader')} onTouchStart={start} onTouchEnd={end}
      onTouchCancel={() => { touch.current = null; }}>
      <div className={styles.paper} dir={reading}>
        {pages.map((src, i) => {
          const number = i + 1;
          if (!strip && (number < first || number > last)) return null;
          return <Sheet key={number} {...{ chapter, src, number, width }} report={number === first && !strip ? setRatio : undefined} visible={!strip || visible.includes(number)} />;
        })}
      </div>
    </div>
    {allowed && <div className={styles.edges} dir={reading} onTouchStart={start} onTouchEnd={end} onTouchCancel={() => { touch.current = null; }}>
      <button type="button" className="btn-bare" tabIndex={-1} aria-label={t('comic.tapPrevious')} disabled={first === 1}
        onClick={() => jump(first - 1)} />
      <button type="button" className="btn-bare" aria-label={t(clean ? 'comic.show' : 'comic.hide')} onClick={toggleControls} />
      <button type="button" className="btn-bare" tabIndex={-1} aria-label={t('comic.tapNext')} disabled={last === pages.length}
        onClick={() => jump(last + 1)} />
    </div>}
  </div>;
}
