import { ICONS } from '@/components/layout/NavIcons';
import { LINKS } from '@/lib/nav/navLinks';

// The header's own icon for each address: what the real menu draws beside the page.
const ICON_BY_HREF = new Map(LINKS.map(link => [link.href, link.icon]));
const PAGE = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h8l4 4v14H6V3Z" /><path d="M14 3v4h4" /></svg>;

/** A page's icon from the site header, or a plain page for one the header does not list. */
export default function NavPageIcon({ href, className }: { href: string; className?: string }) {
  return <span className={className} aria-hidden="true">{ICONS[ICON_BY_HREF.get(href) ?? ''] ?? PAGE}</span>;
}
