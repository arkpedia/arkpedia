import { isQueuePanelOpen, queuePanelHref } from '@/lib/music/queuePanelHref';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import MusicQueue from './MusicQueue';
import { openMusicPlayer, usePlayerVisibility } from '@/lib/music/playerVisibility';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';

export default function QueuePanel() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useClientLayoutEffect(() => setMounted(true), []);
  const opened = mounted && isQueuePanelOpen(router);
  const visibility = usePlayerVisibility();
  const close = useRef<HTMLAnchorElement>(null);
  const panel = useRef<HTMLElement>(null);
  useClientLayoutEffect(() => {
    if (!opened) return;
    openMusicPlayer();
    // A direct queue link expands the player and runs this effect again. The
    // popup's own Close link will disappear, so return to the new toggle.
    const trigger = panel.current?.contains(document.activeElement) ? null : document.activeElement;
    const mobile = window.matchMedia('(max-width: 999px)');
    const content = document.querySelector<HTMLElement>('.music-workspace-content') ?? document.getElementById('page-content');
    const toggle = document.getElementById('music-transport-queue');
    const sync = () => {
      if (content) content.inert = mobile.matches;
      if (!mobile.matches && toggle) panel.current?.style.setProperty('--queue-anchor-x', toggle.getBoundingClientRect().left + 'px');
    };
    let returnFocus = true;
    let nestedDismissal = false;
    const nestedPopupOpen = () => [...document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="menu"]')]
      .some(element => element !== panel.current && element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible' && !element.closest('[hidden], [inert], [aria-hidden="true"]'));
    const pointerDown = () => {
      // A gesture that dismisses a song menu belongs to that menu, even if it
      // unmounts before the document receives the ensuing click.
      nestedDismissal = nestedPopupOpen();
    };
    const outside = (event: MouseEvent) => {
      const target = event.target;
      const dismissingNested = nestedDismissal;
      nestedDismissal = false;
      if (dismissingNested || mobile.matches || event.defaultPrevented || !(target instanceof Element) || (panel.current && event.composedPath().includes(panel.current))) return;
      if (event.composedPath().some(element => element instanceof Element && element.matches('.music-player-bottombar, .music-floating-toggle, dialog, [role="dialog"], [role="menu"], a[href]'))) return;
      returnFocus = false;
      close.current?.click();
    };
    sync();
    window.addEventListener('resize', sync);
    document.addEventListener('pointerdown', pointerDown, true);
    document.addEventListener('click', outside);
    // A notice can open before a direct link finishes loading the player.
    // A modal blocks focus outside it. Retry only if dismissal leaves no focus.
    const modal = document.activeElement?.closest('dialog[open]');
    let pendingFocus: MutationObserver | undefined;
    if (modal) {
      pendingFocus = new MutationObserver((_, observer) => {
        if (modal.isConnected && modal.hasAttribute('open')) return;
        observer.disconnect();
        if (document.activeElement === document.body) close.current?.focus({ preventScroll: true });
      });
      pendingFocus.observe(modal, { attributes: true, attributeFilter: ['open'] });
      if (modal.parentNode) pendingFocus.observe(modal.parentNode, { childList: true });
    } else close.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || nestedPopupOpen()) return;
      if (event.composedPath().some(element => element instanceof Element && element !== panel.current && element.matches('[role="dialog"], dialog'))) return;
      // Drag cancellation runs at window level; let it consume Escape first.
      window.setTimeout(() => { if (!event.defaultPrevented) close.current?.click(); }, 0);
    };
    document.addEventListener('keydown', escape);
    return () => {
      pendingFocus?.disconnect();
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', sync);
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('click', outside);
      if (content) content.inert = false;
      if (returnFocus) (trigger instanceof HTMLElement && trigger.isConnected && trigger !== document.body && trigger.getClientRects().length ? trigger : toggle)?.focus({ preventScroll: true });
    };
  }, [opened, visibility, router.pathname]);
  if (!opened) return null;
  return createPortal(<aside ref={panel} id="music-queue-popup" role="dialog" className="music-queue-drawer panel" aria-label={text('queuePanel.label')}>
    <MusicQueue shown close={<Link prefetch={false} ref={close} className="ghost btn-sm music-queue-close" href={queuePanelHref(router, false)} shallow replace scroll={false}>{text('queuePanel.close')}</Link>} />
  </aside>, document.body);
}
