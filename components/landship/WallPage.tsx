import { LANDSHIP_TEXT } from './strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { canFramePath } from '@/lib/nav/wallPage.mjs';
import { CLOSE_WALL, frameSource } from '@/lib/nav/pageTrail';
import s from './WallPage.module.css';

// The client and Worker use the same allowlist. The old Events address
// redirects to Schedule, so open its destination directly.
function roomPath(href: unknown) {
  if (typeof href !== 'string' || !/^\/[\w-]/.test(href)) return null;
  const url = new URL(href, window.location.origin);
  if (url.pathname === '/events') url.pathname = '/schedule';
  if (url.origin !== window.location.origin || !canFramePath(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}

function ordinaryLink(event: MouseEvent, selector = 'a[href]') {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return null;
  const link = (event.target as Element).closest<HTMLAnchorElement>(selector);
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  return link;
}

export function useWallPage(lobby: boolean) {
  const router = useRouter();
  const href = lobby ? roomPath(router.query.page) : null;
  const close = useCallback(() => {
    void router.replace({ pathname: '/landship', query: { scene: 'lobby' } }, undefined, {
      shallow: true,
      scroll: false,
    });
  }, [router]);
  const open = useCallback(
    (value: string) => {
      const page = roomPath(value);
      if (!page) return;
      void router.push({ pathname: '/landship', query: { scene: 'lobby', page } }, undefined, {
        shallow: true,
        scroll: false,
      });
    },
    [router],
  );

  useEffect(() => {
    if (!lobby) return;
    const follow = (event: MouseEvent) => {
      const link = ordinaryLink(event,
        '.site-nav a,.mobile-nav-bar a,.mobile-nav-drawer a,[data-display] a,dialog[open] a',
      );
      if (!link || link.origin !== location.origin) return;
      if (link.pathname === '/' || link.pathname === '/landship') {
        event.preventDefault();
        close();
      } else {
        const page = roomPath(link.pathname + link.search + link.hash);
        if (page) {
          event.preventDefault();
          // Let the preview's own cancel handler release focus and scroll locks.
          link.closest('dialog')?.requestClose();
          open(page);
        }
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && href && !event.defaultPrevented && !document.querySelector('dialog[open]')) close();
    };
    document.addEventListener('click', follow, true);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', follow, true);
      window.removeEventListener('keydown', escape);
    };
  }, [lobby, href, open, close]);
  return { href, open, close };
}

// The surrounding room provides the actual nav. Scope the embedded layout to
// this document, leaving the same page untouched when opened normally.
const layout = `
html {--nav-h:0px!important;}
.site-nav, .mobile-nav-bar, .mobile-nav-drawer, .site-nav-spacer, .mobile-nav-spacer, .scanbar,
[data-site-footer], [data-music-widget], .statistics-prompt, nextjs-portal {display:none!important}
`;

export default function WallPage({ href, close }: { href: string; close: () => void }) {
  const t = useSiteText(LANDSHIP_TEXT);
  const router = useRouter();
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState('');
  useEffect(() => {
    const frame = ref.current!;
    let cleanup = () => {};
    function loaded() {
      cleanup();
      const doc = frame.contentDocument;
      if (!doc || doc.URL === 'about:blank') return;
      const css = doc.createElement('style');
      css.textContent = layout;
      doc.head.append(css);
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !doc.querySelector('dialog[open]')) close();
      };
      // Guard before Next handles links. Private or unrelated destinations
      // must open as ordinary top pages even during a client-side transition.
      const guard = (event: MouseEvent) => {
        const link = ordinaryLink(event);
        if (!link || link.origin !== location.origin) return;
        if (link.pathname === '/landship' || link.pathname === '/') {
          event.preventDefault();
          close();
        } else if (!roomPath(link.pathname)) {
          event.preventDefault();
          void router.push(link.pathname + link.search + link.hash);
        }
      };
      // Let Next and its Back link handle their own transitions first. A
      // plain reader link that still needs a document must opt in again.
      const follow = (event: MouseEvent) => {
        const link = ordinaryLink(event);
        if (!link || link.origin !== location.origin) return;
        if (link.pathname === doc.location.pathname && link.search === doc.location.search) return;
        const page = roomPath(link.pathname + link.search + link.hash);
        if (page) link.href = frameSource(page);
      };
      doc.addEventListener('click', guard, true);
      doc.addEventListener('click', follow);
      doc.addEventListener('keydown', onKey);
      const update = () => setTitle(doc.title.replace(/\s+[—–|•]\s+Arkpedia.*$/i, ''));
      const observer = new MutationObserver(update);
      observer.observe(doc.head, { childList: true, subtree: true, characterData: true });
      cleanup = () => {
        observer.disconnect();
        doc.removeEventListener('click', guard, true);
        doc.removeEventListener('click', follow);
        doc.removeEventListener('keydown', onKey);
        css.remove();
      };
      update();
      setReady(true);
      frame.focus({ preventScroll: true });
    }
    frame.addEventListener('load', loaded);
    frame.addEventListener(CLOSE_WALL, close);
    if (frame.contentDocument?.readyState === 'complete') loaded();
    return () => {
      frame.removeEventListener('load', loaded);
      frame.removeEventListener(CLOSE_WALL, close);
      cleanup();
    };
  }, [close, router]);

  return (
    <section className={s.frame} aria-label={t('wall.display')}>
      <div className={s.bar}>
        <button className="btn-bare" onClick={close} aria-label={t('wall.return')}>
          <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M26 10H2l8-8M2 10l8 8" />
          </svg>
          {t('wall.lobby')}
        </button>
        <span>{title || t('wall.title')}</span>
        <button className="btn-bare" onClick={close} aria-label={t('wall.close')}>
          <kbd>Esc</kbd> ×
        </button>
      </div>
      {!ready && (
        <div className={s.wait} role="status">
          {t('wall.loading')}
        </div>
      )}
      <iframe ref={ref} data-wall-page="" title={title || t('wall.page')} src={frameSource(href)} style={{ opacity: ready ? 1 : 0 }} />
    </section>
  );
}
