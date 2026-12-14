import { useEffect, useRef, useState } from 'react';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import styles from './EndfieldMap.module.css';

const url = 'https://game.skport.com/map/endfield?hg_media=skport&hg_link_campaign=tools';

export default function EndfieldMap() {
  const area = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState<'opening' | 'opened' | 'offline' | 'timeout'>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'opening');

  // Size the map from its actual position below the wrapping section controls.
  useClientLayoutEffect(() => {
    const box = area.current;
    const viewport = frame.current;
    if (!box || !viewport) return;
    const measure = () => {
      box.style.setProperty('--map-top', `${Math.ceil(box.getBoundingClientRect().top + window.scrollY)}px`);
      // SKPORT's portrait update notice can put its close button above a short,
      // wide viewport. Give its desktop layout at least 600px on each axis there.
      const { width, height } = viewport.getBoundingClientRect();
      const scale = width >= 440 && height < width * 1.22 ? Math.min(1, width / 600, height / 600) : 1;
      viewport.style.setProperty('--map-scale', String(scale));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    for (const el of document.querySelectorAll('.site-nav, .page-header')) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const offline = () => setState('offline');
    window.addEventListener('offline', offline);
    return () => window.removeEventListener('offline', offline);
  }, []);
  useEffect(() => {
    if (state !== 'opening') return;
    const timer = window.setTimeout(() => setState('timeout'), 25000);
    return () => window.clearTimeout(timer);
  }, [state]);
  useEffect(() => {
    if (!expanded) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [expanded]);

  // Keep the original frame mounted so expanding never resets the selected markers.
  function resize() {
    const dialog = surface.current;
    if (!dialog) return;
    dialog.close();
    if (expanded) dialog.show();
    else dialog.showModal();
    setExpanded(!expanded);
    toggle.current?.focus({ preventScroll: true });
  }

  return <div ref={area} className={styles.area}>
    <dialog ref={surface} open className={styles.surface} aria-label="Official Endfield map"
      onCancel={event => { event.preventDefault(); if (expanded) resize(); }}>
      <div className={styles.controls}>
        <a href={url} className="ghost" target="_blank" rel="noopener noreferrer">Open in SKPORT <ExternalLinkIcon /></a>
        <button type="button" className="ghost" ref={toggle} onClick={resize}>
          {expanded ? 'Exit full screen' : 'Full screen'}
        </button>
      </div>
      <div className={styles.frame} ref={frame}>
        {state === 'offline' || state === 'timeout' ? <div className={styles.message} role="status">
          <span>{state === 'offline' ? 'Connect to the internet to load the map.' : 'SKPORT did not respond.'}</span>
          <button type="button" className="ghost" onClick={() => setState(navigator.onLine ? 'opening' : 'offline')}>Retry</button>
        </div> : <>
          {state === 'opening' && <span className="hint" role="status">Opening SKPORT…</span>}
          {/* Cross-origin load does not prove the map rendered. Always keep the direct link above it. */}
          <iframe title="Interactive Endfield map and markers on SKPORT" src={url}
            referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
            onLoad={() => setState('opened')} onError={() => setState('timeout')} />
        </>}
      </div>
    </dialog>
  </div>;
}
