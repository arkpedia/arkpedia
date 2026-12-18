import type { KeyboardEvent, ReactNode } from 'react';
import CatalogueLink from '@/components/ui/CatalogueLink';

type Shortcut = { href: string; label: string; icon: ReactNode };

/** Run before the input can consume Escape. Keep Tab native except at the visible ends. */
export function searchDialogKey(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (event.key === 'Tab') {
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input, button, a[href]'))
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
}

export default function SearchShortcuts({ links, hint }: { links: Shortcut[]; hint: string }) {
  return <>
    <p className="site-search-dialog-hint">{hint}</p>
    {links.length > 0 && <div className="site-search-shortcuts">
      {links.map(({ href, label, icon }) => (
        <CatalogueLink key={href} className="site-search-shortcut" href={href}>
          <span aria-hidden="true" className="site-search-shortcut-icon">{icon}</span>
          <span>{label}</span>
        </CatalogueLink>
      ))}
    </div>}
  </>;
}
