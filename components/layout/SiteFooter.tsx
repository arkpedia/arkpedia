import Link from 'next/link';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import styles from './SiteFooter.module.css';

export interface FooterLink {
  href: string;
  label: string;
  /** Another site: marked with the external-link icon. */
  external?: boolean;
}

/**
 * The quiet line under every page of both editions: the fan-site note and a few links. Each
 * edition passes its own words and links (components/layout/ArkpediaFooter.tsx, the Endfield
 * site's Footer in endfield/components/Navigation.tsx), so the two keep one footer.
 *
 * It sits after PageContent. Where the floating music player needs room, the footer moves up
 * into the bottom room <main> keeps for it and carries that room itself
 * (styles/music/music.css), so a page's own layout is the same with or without it.
 */
export default function SiteFooter({ note, links, className }: { note: string; links: FooterLink[]; className?: string }) {
  return (
    <footer className={`hint ${styles.footer}${className ? ` ${className}` : ''}`} data-site-footer="">
      <span className={styles.note}>{note}</span>
      {links.map(link => link.external
        ? <a key={link.href} href={link.href}>{link.label} <ExternalLinkIcon /></a>
        : <Link key={link.href} href={link.href} prefetch={false}>{link.label}</Link>)}
    </footer>
  );
}
