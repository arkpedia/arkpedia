import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import SponsoredSlot from '@/components/ui/SponsoredSlot';
import XButton from '@/components/ui/XButton';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import SiteFooter from '@/components/layout/SiteFooter';
import GameArt from './GameArt';
import { ServerClock, ServerProvider, Settings } from './Server';
import GameIcon from './GameIcon';
import styles from './Navigation.module.css';
import EndfieldEditionSwitch from './EndfieldEditionSwitch';

import { useChangelogUnseen } from '@/lib/changelog/seen';
import { ICONS } from '@/components/layout/NavIcons';
import { aboutItems, footerLinks } from '../lib/about';
import { SITE_EDITION } from '@/lib/edition/editions';
import { sharedPage } from '@/lib/edition/routes';
import { ownPath, siteHref } from '../lib/siteHref';
import ModalDialog from '@/components/ui/ModalDialog';
import Search, { SiteSearchTrigger, useSiteSearchControl } from './Search';

export function Footer() {
  const { pathname } = useRouter();
  const operator = ownPath(pathname) === '/operators/[slug]';
  return <SiteFooter note="Unofficial fan reference. Game content belongs to its respective owners."
    links={footerLinks} className={operator ? styles.operator : undefined} />;
}

interface Item { href: string; label: string; icon?: string; sharedIcon?: string; /** Not one of this edition's own addresses. */ other?: true }

const groups: { label: string; items: Item[] }[] = [
  { label: 'Database', items: [
    { href: '/operators', label: 'Operators', icon: 'operators' },
    ...(process.env.NEXT_PUBLIC_ENDFIELD_SKINS ? [{ href: '/skins', label: 'Skins', sharedIcon: 'skins' }] : []),
    ...(process.env.NEXT_PUBLIC_ENDFIELD_REFERENCE ? [{ href: '/weapons', label: 'Weapons', icon: 'weapons' }] : []),
    ...(SITE_EDITION !== 'endfield' || process.env.NEXT_PUBLIC_ENDFIELD_GEAR
      ? [{ href: '/gear', label: 'Gear', sharedIcon: 'planner' }] : []),
    { href: '/archive', label: 'Archive', icon: 'archive' },
    { href: 'https://wiki.skport.com/endfield', label: 'SKPORT Wiki', sharedIcon: 'story' },
  ] },
  { label: 'Tools', items: [
    { href: '/operator-build', label: 'Operator build simulator', icon: 'operators' },
    { href: '/skport', label: 'SKPORT tools', sharedIcon: 'planner' },
    { href: '/archive?section=maps', label: 'Interactive map', icon: 'maps' },
    { href: '/gacha-simulator', label: 'Gacha simulator' },
    { href: '/polls/tier-list', label: 'Tier list maker' },
    { href: '/polls/chart-maker', label: 'Chart maker' },
  ] },
];

const quickLinks: Item[] = [
  { href: '/calendar', label: 'Calendar', icon: 'versions' },
  { href: '/music', label: 'Music', icon: 'music' },
  { href: '/news', label: 'News', icon: 'news' },
  { href: '/world', label: 'Community', sharedIcon: 'community' },
];
const about = { label: 'About', items: aboutItems };

function Brand() {
  return <Link href={siteHref('/')} className="site-brand" aria-label="Arkpedia Endfield home" prefetch={false}>
    <GameArt src="/essential-icons/Arkpedia.webp" width={26} height={26} alt="" className="site-brand-mark-img" />
    <span className="site-brand-text">ARKPEDIA</span>
  </Link>;
}

// Only the main app hosts the account providers. The static site links there from Settings.
export default function Navigation({ profileMenu, accountSettings }: {
  profileMenu?: ReactNode;
  accountSettings?: ReactNode;
}) {
  const router = useRouter();
  const nav = useRef<HTMLElement>(null);
  const buildListed = usePageVisibility().includes('endfield-operator-build');
  const bar = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState('');
  const [drawer, setDrawer] = useState(false);
  const search = useSiteSearchControl();
  const unseen = useChangelogUnseen('endfield') && SITE_EDITION !== 'endfield';

  useEffect(() => {
    const desktop = nav.current, mobile = bar.current;
    if (!desktop || !mobile) return;
    const resize = new ResizeObserver(() => {
      const height = desktop.offsetHeight || mobile.offsetHeight;
      document.documentElement.style.setProperty('--nav-h', `${height}px`);
      if (desktop.offsetHeight) setDrawer(false);
      else setMenu('');
    });
    resize.observe(desktop);
    resize.observe(mobile);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const closeMenu = () => setMenu('');
    // Once the page is there: the drawer holds the edition switch, whose sweep covers the change.
    const closeDrawer = () => setDrawer(false);
    router.events.on('routeChangeStart', closeMenu);
    router.events.on('routeChangeComplete', closeDrawer);
    return () => { router.events.off('routeChangeStart', closeMenu); router.events.off('routeChangeComplete', closeDrawer); };
  }, [router.events]);
  useEffect(() => {
    if (search.open) { setDrawer(false); setMenu(''); }
  }, [search.open]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest('.site-nav-menu'))) setMenu('');
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        nav.current?.querySelector<HTMLButtonElement>('[data-menu][aria-expanded=true]')?.focus();
        setMenu('');
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  // A page both editions have goes by its own name (lib/edition/routes.ts).
  const pathname = sharedPage(router.pathname) ?? ownPath(router.pathname);
  function active(item: Item) {
    if (item.href.startsWith('/archive')) {
      return pathname === '/archive' && (router.query.section === 'maps') === item.href.includes('?section=maps');
    }
    return !item.other && (pathname === item.href || pathname.startsWith(item.href + '/'));
  }
  function entry(item: Item, style: string) {
    const { href, label, icon, sharedIcon, other } = item;
    if (href === '/operator-build' && !buildListed) return null;
    const glyph = sharedIcon ? ICONS[sharedIcon] : icon && <GameIcon kind="nav" value={icon} />;
    const body = <>{glyph && <span className="site-nav-icon" aria-hidden="true">{glyph}</span>}{label}
      {href === '/whats-new' && unseen && <span className="nav-new-dot" aria-label="New" />}</>;
    if (href.startsWith('https://')) return <a key={href} className={style} href={href} target="_blank" rel="noopener noreferrer">
      {body} <ExternalLinkIcon />
    </a>;
    return <Link key={href} prefetch={false} className={style + (active(item) ? ' active' : '')} href={other ? href : siteHref(href)}
      aria-current={active(item) ? 'page' : undefined} onClick={() => { setMenu(''); setDrawer(false); }}>{body}</Link>;
  }
  function group({ label, items }: typeof groups[number]) {
    const open = menu === label;
    const id = `menu-${label.toLowerCase()}`;
    return <div key={label} className="site-nav-menu">
      <button type="button" data-menu={label} className={`site-nav-trigger${items.some(active) ? ' active' : ''}${open ? ' open' : ''}`}
        aria-controls={open ? id : undefined} aria-expanded={open} onClick={() => setMenu(open ? '' : label)}>
        <span className="site-nav-menu-label">{label}</span>
        <span className="nav-menu-indicator" aria-hidden="true">
          {unseen && items === about.items ? <span className="nav-new-dot" /> : <svg className="site-nav-chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" width="11" height="11">
            <path d="M5 8 L10 13 L15 8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>}
        </span>
      </button>
      {open && <div className="site-nav-pop" id={id}>{items.map(item => entry(item, 'site-nav-popitem'))}</div>}
    </div>;
  }
  return <ServerProvider>
    <nav ref={nav} aria-label="Main" className={`site-nav ${styles.desktop}`}>
      <div className="site-nav-inner">
        <EndfieldEditionSwitch><Brand /></EndfieldEditionSwitch>
        <div className="site-nav-links">
          {groups.map(group)}
          {quickLinks.map(item => entry(item, 'site-nav-link'))}
          {group(about)}
        </div>
        <div className={`header-utility-actions ${styles.utilities}`}>
          <SiteSearchTrigger control={search} variant="bar" />
          <Settings accountSettings={accountSettings} />
          <ServerClock variant="bar" />
          {profileMenu}
        </div>
      </div>
    </nav>
    <div className="site-nav-spacer" aria-hidden="true" />
    <div ref={bar} className={`mobile-nav-bar ${styles.mobile}`} role="navigation" aria-label="Main">
      <button type="button" className="mobile-nav-menu-btn" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={drawer} onClick={() => setDrawer(true)}>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="20" height="20">
          <path d="M3 5h14M3 10h14M3 15h14" />
        </svg>
      </button>
      <EndfieldEditionSwitch><Brand /></EndfieldEditionSwitch>
      <div className={`header-utility-actions ${styles.utilities}`}>
        <ServerClock variant="mobile" />
        <SiteSearchTrigger control={search} variant="mobile" />
        <Settings accountSettings={accountSettings} />
        {profileMenu}
      </div>
    </div>
    <div className="mobile-nav-spacer" aria-hidden="true" />
    {drawer && <ModalDialog className={styles.drawer} overlayClassName={`${styles.overlay} ef-nav-drawer`} ariaLabel="Navigation" onClose={() => setDrawer(false)}>
      <div className={styles.top}>
        <EndfieldEditionSwitch place="drawer"><Brand /></EndfieldEditionSwitch>
        <XButton label="Close menu" onClick={() => setDrawer(false)} />
      </div>
      <div className={styles.clock}><ServerClock variant="drawer" /><SponsoredSlot placement="mobile-menu" /></div>
      <nav className="mobile-nav-drawer-links" aria-label="Pages">
        {[groups[0], { label: 'More', items: quickLinks }, groups[1], about].map(({ label, items }) =>
          <div className="mobile-nav-group" key={label}>
            <h2 className="section-title">{label}</h2>
            {items.map(item => entry(item, 'mobile-nav-drawer-link'))}
          </div>)}
      </nav>
    </ModalDialog>}
    {search.open && <Search control={search} />}
  </ServerProvider>;
}
