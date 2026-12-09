import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BASE_TEXT } from './strings';

/** Keep the base's floor plan intact at every width; zoom reveals the room tiles. */
export default function BaseMap({ children }: { children: ReactNode }) {
  const t = useSiteText(BASE_TEXT);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 974, height: 774 });
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const [minimumZoom, setMinimumZoom] = useState(1);
  const minimumZoomRef = useRef(1);
  const userZoomed = useRef(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const moved = useRef(false);
  const wheelFocus = useRef<{ cx: number; cy: number; ax: number; ay: number; left: number; top: number } | null>(null);

  const fittedZoom = useCallback(() => {
    if (!viewport.current || !content.current) return 1;
    // Whole percentage steps match the slider and stay inside the viewport.
    const available = viewport.current;
    const grid = content.current;
    return Math.min(1, Math.max(0.01, Math.floor(Math.min(
      (available.clientWidth - 16) / grid.offsetWidth,
      (available.clientHeight - 16) / grid.offsetHeight,
    ) * 100) / 100));
  }, []);

  const fit = useCallback(() => {
    if (!viewport.current) return;
    const next = fittedZoom();
    wheelFocus.current = null;
    minimumZoomRef.current = next;
    setMinimumZoom(next);
    zoomRef.current = next;
    setZoom(next);
    viewport.current.scrollTo(0, 0);
  }, [fittedZoom]);

  const zoomAt = useCallback((value: number, x?: number, y?: number, preserveFocus = false) => {
    const view = viewport.current;
    if (!view) return;
    const next = Math.min(2.5, value <= minimumZoomRef.current + 1e-9 ? minimumZoomRef.current : value);
    if (next === zoomRef.current) return;
    const anchorX = x ?? view.clientWidth / 2;
    const anchorY = y ?? view.clientHeight / 2;
    const originXBefore = (canvas.current?.offsetLeft ?? 0) + (content.current?.offsetLeft ?? 8);
    const originYBefore = (canvas.current?.offsetTop ?? 0) + (content.current?.offsetTop ?? 8);
    const prev = preserveFocus ? wheelFocus.current : null;
    const reuse = prev
      && Math.abs(anchorX - prev.ax) < 0.5
      && Math.abs(anchorY - prev.ay) < 0.5
      && Math.abs(view.scrollLeft - prev.left) <= 1
      && Math.abs(view.scrollTop - prev.top) <= 1;
    const left = reuse ? prev.cx : (view.scrollLeft + anchorX - originXBefore) / zoomRef.current;
    const top = reuse ? prev.cy : (view.scrollTop + anchorY - originYBefore) / zoomRef.current;
    userZoomed.current = true;
    zoomRef.current = next;
    flushSync(() => setZoom(next));
    const originXAfter = (canvas.current?.offsetLeft ?? 0) + (content.current?.offsetLeft ?? 8);
    const originYAfter = (canvas.current?.offsetTop ?? 0) + (content.current?.offsetTop ?? 8);
    const expectedLeft = left * next + originXAfter - anchorX;
    const expectedTop = top * next + originYAfter - anchorY;
    view.scrollLeft = expectedLeft;
    view.scrollTop = expectedTop;
    if (preserveFocus) {
      const clampedByEdge = Math.abs(view.scrollLeft - expectedLeft) > 1.5
        || Math.abs(view.scrollTop - expectedTop) > 1.5;
      wheelFocus.current = clampedByEdge ? null : { cx: left, cy: top, ax: anchorX, ay: anchorY, left: view.scrollLeft, top: view.scrollTop };
    } else {
      wheelFocus.current = null;
    }
  }, []);

  useEffect(() => {
    const view = viewport.current, grid = content.current;
    if (!view || !grid) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: grid.offsetWidth, height: grid.offsetHeight });
      const minimum = fittedZoom();
      minimumZoomRef.current = minimum;
      setMinimumZoom(minimum);
      // Staffing can change a row's height. Resize its scrollable canvas without
      // resetting a view the reader has already panned to that room.
      if (!userZoomed.current || zoomRef.current < minimum) fit();
    });
    observer.observe(view);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [fit, fittedZoom]);

  useEffect(() => {
    const view = viewport.current;
    if (!view) return;
    let pinch: { distance: number; zoom: number } | null = null;
    let touchStart: { x: number; y: number } | null = null;
    const distance = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const box = view.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.clientHeight : 1;
      const delta = Math.max(-200, Math.min(200, e.deltaY * unit));
      const factor = Math.exp(-delta * 0.002);
      zoomAt(zoomRef.current * factor, e.clientX - box.left - view.clientLeft, e.clientY - box.top - view.clientTop, true);
    };
    const start = (e: TouchEvent) => {
      moved.current = false;
      touchStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      if (e.touches.length === 2) {
        e.preventDefault();
        pinch = { distance: distance(e), zoom: zoomRef.current };
      }
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length === 2 || (e.touches.length === 1 && touchStart && (Math.abs(e.touches[0].clientX - touchStart.x) > 4 || Math.abs(e.touches[0].clientY - touchStart.y) > 4))) moved.current = true;
      if (e.touches.length !== 2 || !pinch) return;
      e.preventDefault();
      const box = view.getBoundingClientRect();
      zoomAt(
        pinch.zoom * distance(e) / pinch.distance,
        (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left - view.clientLeft,
        (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top - view.clientTop,
      );
    };
    const end = () => { pinch = null; };
    view.addEventListener('wheel', wheel, { passive: false });
    view.addEventListener('touchstart', start, { passive: false });
    view.addEventListener('touchmove', move, { passive: false });
    view.addEventListener('touchend', end);
    view.addEventListener('touchcancel', end);
    return () => {
      view.removeEventListener('wheel', wheel);
      view.removeEventListener('touchstart', start);
      view.removeEventListener('touchmove', move);
      view.removeEventListener('touchend', end);
      view.removeEventListener('touchcancel', end);
    };
  }, [zoomAt]);

  return <section className="base-map" aria-label={t('map.label')}>
    <div className="base-map-controls">
      <button type="button" className="ghost" aria-label={t('map.zoomOut')} disabled={zoom <= minimumZoom} onClick={() => zoomAt(zoomRef.current / 1.2)}>−</button>
      <input type="range" aria-label={t('map.zoom')} min={minimumZoom} max="2.5" step="0.01" value={zoom} onChange={event => zoomAt(Number(event.target.value))} />
      <button type="button" className="ghost" aria-label={t('map.zoomIn')} onClick={() => zoomAt(zoomRef.current * 1.2)}>+</button>
      <span className="base-map-zoom-value">{Math.round(zoom * 100)}%</span>
      <button type="button" className="ghost" onClick={() => { userZoomed.current = false; fit(); }}>{t('map.fit')}</button>
    </div>
    <div ref={viewport} className="base-map-viewport" aria-label={t('map.viewport')}
      onDragStart={event => event.preventDefault()}
      onMouseDown={event => {
        if (event.button !== 0) return;
        moved.current = false;
        drag.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
      }}
      onMouseMove={event => {
        if (!drag.current) return;
        const dx = event.clientX - drag.current.x, dy = event.clientY - drag.current.y;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved.current = true;
        if (moved.current) event.currentTarget.scrollTo(drag.current.left - dx, drag.current.top - dy);
      }}
      onMouseUp={() => { drag.current = null; }} onMouseLeave={() => { drag.current = null; }}
      onClickCapture={event => {
        if (moved.current && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); }
        moved.current = false;
      }}>
      <div ref={canvas} className="base-map-canvas" style={{ width: size.width * zoom + 16, height: size.height * zoom + 16 }}>
        <div ref={content} className="base-map-content" style={{ transform: `scale(${zoom})` }}>{children}</div>
      </div>
    </div>
  </section>;
}
