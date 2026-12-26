import { COMMON_TEXT } from '@/components/ui/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useId, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/** The companion uses a draggable rail for touch browsers that hide scrollbars.
 * Measure the wrapper before accounting for arrows, so they disappear when
 * the content would fit without them. CSS zoom resizes the row and chips
 * independently of the window. */
export default function CompanionScrollRow({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const t = useSiteText(COMMON_TEXT);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  /** `len` is the visible share of the row, 0-1; `pos` is how far through the scrollable
   *  part we are, 0-1. Together they place the thumb without the CSS needing pixels.
   *  `on` is whether this row is a scroller at all right now. */
  const [rail, setRail] = useState({ on: false, start: false, end: false, len: 1, pos: 0 });

  const read = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const ox = getComputedStyle(el).overflowX;
    const on = ox === 'auto' || ox === 'scroll';
    const fits = el.scrollWidth <= (el.parentElement?.clientWidth ?? el.clientWidth) + 1;
    const max = el.scrollWidth - el.clientWidth;
    const next = {
      on,
      // Leave enough slack for fractional scroll positions.
      start: on && el.scrollLeft > 4,
      end: on && el.scrollLeft < max - 4,
      len: !fits && el.scrollWidth > 0 ? Math.min(1, el.clientWidth / el.scrollWidth) : 1,
      pos: max > 0 ? Math.min(1, Math.max(0, el.scrollLeft / max)) : 0,
    };
    /* Returning the previous object unchanged makes React skip the render. A scroll
       fires this at frame rate and most frames move the thumb by less than a pixel. */
    setRail((prev) => (
      prev.on === next.on && prev.start === next.start && prev.end === next.end
      && Math.abs(prev.len - next.len) < 0.002 && Math.abs(prev.pos - next.pos) < 0.002
        ? prev : next
    ));
  }, []);

  useEffect(() => {
    read();
    /* And again on the next frame, because the first read can be too early to be true.
       Whether this row is a scroller depends on a body class -- .gm-popout is put on by
       the companion page's own effect, and a parent's effect runs AFTER its children's,
       so the first read always happens in a document that has not been told it is a
       pop-out yet. It measured overflow-x: auto, drew a rail, and nothing resized
       afterwards to correct it. One frame later the class is on. */
    const soon = requestAnimationFrame(read);
    const el = ref.current;
    if (!el) return () => cancelAnimationFrame(soon);
    el.addEventListener('scroll', read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => {
      cancelAnimationFrame(soon);
      el.removeEventListener('scroll', read);
      ro.disconnect();
    };
  }, [read, children]);

  // Convert pointer travel in screen pixels to the row's zoomed scroll units.
  const railRef = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const onRailDown = useCallback((e: React.PointerEvent<HTMLSpanElement>) => {
    const el = ref.current;
    const track = railRef.current;
    if (!el || !track) return;
    const max = el.scrollWidth - el.clientWidth;
    const travel = track.getBoundingClientRect().width * (1 - (el.clientWidth / el.scrollWidth));
    if (max <= 0 || travel <= 0) return;
    const startX = e.clientX;
    const startScroll = el.scrollLeft;
    const ratio = max / travel;
    /* Captured on the rail, so a drag that leaves it -- which it will, the thing is
       two pixels tall -- keeps arriving here instead of stopping dead. */
    track.setPointerCapture(e.pointerId);
    setDragging(true);
    const move = (ev: PointerEvent) => {
      el.scrollLeft = startScroll + (ev.clientX - startX) * ratio;
    };
    const up = (ev: PointerEvent) => {
      setDragging(false);
      try { track.releasePointerCapture(ev.pointerId); } catch { /* already gone */ }
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', up);
      track.removeEventListener('pointercancel', up);
    };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
    e.preventDefault();
  }, []);

  const overflows = rail.on && rail.len < 0.999;
  function arrow(direction: -1 | 1) {
    const back = direction < 0;
    const end = back ? !rail.start : !rail.end;
    return (
      <button
        type="button"
        className="btn-bare gm-co-arrow"
        aria-label={t(back ? 'scroll.back' : 'scroll.on', { label })}
        aria-controls={id}
        aria-disabled={end}
        onClick={() => {
          const el = ref.current;
          if (el && !end) el.scrollLeft += direction * el.clientWidth * 0.85;
        }}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
          <path d={back ? 'm12 5-5 5 5 5' : 'm8 5 5 5-5 5'} />
        </svg>
      </button>
    );
  }
  return (
    <div className="gm-co-railwrap">
      {overflows && arrow(-1)}
      <div id={id} className={className} ref={ref}>{children}</div>
      {overflows && arrow(1)}
      {overflows && (
        /* aria-hidden: it reports the scroll position of a box the reader can already
           scroll, which assistive tech announces on its own. */
        <span
          ref={railRef}
          className={`gm-co-rail${dragging ? ' dragging' : ''}`}
          onPointerDown={onRailDown}
          aria-hidden="true"
        >
          <i style={{ width: `${rail.len * 100}%`, left: `${rail.pos * (100 - rail.len * 100)}%` }} />
        </span>
      )}
    </div>
  );
}
