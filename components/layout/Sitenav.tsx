import ArkpediaEditionSwitch from '@/components/edition/ArkpediaEditionSwitch';
import { ICONS } from './NavIcons';
import Link from 'next/link';
import SiteBrandMark from './SiteBrandMark';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useRef, useState } from 'react';
import HeaderUtilities from './HeaderUtilities';
import SiteSearchDialog, { useSiteSearchControl } from './SiteSearch';
import MobileNavDrawer from './MobileNavDrawer';
import type { MobileNavOverride } from '@/lib/nav/mobileNavOverride';
import { isActiveLink, type NavLink } from '@/lib/nav/navLinks';
import { resolveNavigation } from '@/lib/nav/navigationSettings';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { useChangelogUnseen } from '@/lib/changelog/seen';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { useSiteLabel, useSiteText } from '@/lib/i18n/useSiteText';
import { navGroupKey, navItemKey } from '@/lib/nav/strings';
import { getSetting, subscribeSettings } from '@/lib/settings/siteSettings';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { CHROME_TEXT } from './strings';

const groupIcons: Record<string, string> = {
  database: 'grid', guides: 'story', own: 'planner', community: 'friends',
  extras: 'projects', schedule: 'events', about: 'about',
};

export default function SiteNav({ mobileNav }: { mobileNav?: MobileNavOverride }) {
  const router = useRouter();
  const navRef = useRef<HTMLElement | null>(null);
  /* Which menu is open, by label, or null. One at a time: opening a second closes the
     first, the way a menu bar has always worked. */
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const expandRef = useRef<HTMLButtonElement>(null);
  const discovery = usePageDiscovery();
  const t = useSiteText(CHROME_TEXT);
  const navLabel = useSiteLabel('nav');
  const { groups, loose } = useMemo(() => {
    const navigation = resolveNavigation(discovery.navigation);
    return {
      groups: navigation.groups.map(group => ({ ...group, items: group.items.filter(link => pageIsDisclosed(link.href, discovery)) }))
        .filter(group => group.items.length),
      loose: navigation.loose.filter(link => pageIsDisclosed(link.href, discovery)),
    };
  }, [discovery]);

  // The phone bar publishes its own height. A desktop sidebar occupies no top
  // space, even while the wider panel overlays the page.
  const [navHeight, setNavHeight] = useState(0);
  useClientLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const root = document.documentElement;
    const mobile = window.matchMedia('(max-width: 900px)');
    const update = () => {
      if (!el.offsetHeight) return;
      const height = root.dataset.desktopNav === 'left' ? 0 : el.offsetHeight;
      setNavHeight(height);
      root.style.setProperty('--nav-h', `${height}px`);
    };
    const reset = () => {
      setOpenMenu(null);
      setExpanded(false);
      update();
    };
    const apply = () => {
      const mode = getSetting('desktopNav');
      if (getSetting('ambientMotion') === 'off') root.dataset.ambient = 'off';
      else delete root.dataset.ambient;
      if ((root.dataset.desktopNav ?? 'top') !== mode) {
        if (mode === 'left') root.dataset.desktopNav = mode;
        else delete root.dataset.desktopNav;
        reset();
        // Re-anchor an open Settings panel to its relocated button.
        window.dispatchEvent(new Event('resize'));
      }
    };
    apply();
    const unsubscribe = subscribeSettings(apply);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    mobile.addEventListener('change', reset);
    return () => { ro.disconnect(); unsubscribe(); mobile.removeEventListener('change', reset); };
  }, []);

  // Keep the opened group and its first links together, even on a short laptop.
  // Limit scrolling to the navigation list so the page keeps its place.
  useClientLayoutEffect(() => {
    if (!expanded || !openMenu) return;
    const group = navRef.current?.querySelector<HTMLElement>('.site-nav-menu:has(.site-nav-trigger.open)');
    const list = group?.parentElement;
    if (!list || !group) return;
    const bounds = list.getBoundingClientRect();
    const row = group.getBoundingClientRect();
    if (row.bottom > bounds.bottom || row.top < bounds.top) list.scrollTop += row.top - bounds.top - 8;
  }, [expanded, openMenu]);

  /* A click anywhere outside closes the open menu. 'click' and not 'mousedown':
     mousedown fires before mouseup, so closing on it would move whatever was being
     clicked out from under the cursor before the click landed on it. */
  useEffect(() => {
    if (!openMenu && !expanded) return;
    const onClick = (e: Event) => {
      if (navRef.current?.contains(e.target as Node) || (e.target instanceof Element && e.target.closest('.header-action-menu'))) return;
      setOpenMenu(null);
      setExpanded(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!openMenu) {
        setExpanded(false);
        expandRef.current?.focus();
        return;
      }
      setOpenMenu(null);
      /* Back to the button that opened it, or focus is left on a element that has just
         stopped existing and the next Tab starts from the top of the page. */
      navRef.current?.querySelector<HTMLButtonElement>(`[data-menu="${openMenu}"]`)?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('focusin', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('focusin', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu, expanded]);

  /* Following a link closes the menu it was in. The route change is what matters, not
     the click: a browser back button that returns to a page leaves no click behind. */
  useEffect(() => {
    const close = () => { setOpenMenu(null); setExpanded(false); };
    router.events.on('routeChangeStart', close);
    return () => router.events.off('routeChangeStart', close);
  }, [router.events]);

  // A dot on What's new, and on the menu holding it, until the latest entry has been read.
  const changelogUnseen = useChangelogUnseen('arknights');
  const search = useSiteSearchControl();
  const renderLink = (link: NavLink, className: string, iconOnly = false) => (
    <Link
      prefetch={false}
      key={link.href}
      href={link.href}
      title={iconOnly ? navLabel(navItemKey(link.href), link.label) : undefined}
      className={`${className}${iconOnly ? ' site-nav-link-icon-only' : ''}${isActiveLink(link, router.pathname, router.asPath) ? ' active' : ''}`}
    >
      <span className="site-nav-icon" aria-hidden="true">{ICONS[link.icon]}</span>
      <span className={iconOnly ? 'visually-hidden' : undefined}>{navLabel(navItemKey(link.href), link.label)}</span>
      {link.href === "/whats-new" && changelogUnseen && <span className="nav-new-dot" aria-label={t('new')} />}
    </Link>
  );

  return (
    <>
      <nav ref={navRef} className="site-nav site-nav-adaptive" data-expanded={expanded} data-dev={process.env.NODE_ENV === 'development' || undefined}>
        <div className="site-nav-inner">
          <button type="button" className="btn-bare site-nav-expand" ref={expandRef}
            aria-label={t(expanded ? 'menu.collapse' : 'menu.expand')} aria-expanded={expanded}
            title={t(expanded ? 'menu.collapse' : 'menu.expand')}
            onClick={() => { setExpanded(!expanded); setOpenMenu(null); }}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d={expanded ? 'M5 5L15 15M5 15L15 5' : 'M3 5H17M3 10H17M3 15H17'} />
            </svg>
          </button>
          <ArkpediaEditionSwitch>
            <Link prefetch={false} href="/" className="site-brand" aria-label={t('home')}>
              <SiteBrandMark />
              <span className="site-brand-text">ARKPEDIA</span>
            </Link>
          </ArkpediaEditionSwitch>

          <div className="site-nav-links">
            {groups.map((group) => {
              const open = openMenu === group.id;
              const label = navLabel(navGroupKey(group.id), group.label);
              /* The menu lights when the page being read is one of its own. */
              const holdsCurrent = group.items.some((l) => isActiveLink(l, router.pathname, router.asPath));
              return (
                <div key={group.id} className="site-nav-menu">
                  <button
                    type="button"
                    data-menu={group.id}
                    className={`site-nav-trigger${holdsCurrent ? ' active' : ''}${open ? ' open' : ''}`}
                    aria-controls={open ? `site-nav-${group.id}` : undefined}
                    aria-expanded={open}
                    onClick={() => {
                      if (expandRef.current?.offsetWidth) setExpanded(true);
                      setOpenMenu(open ? null : group.id);
                    }}
                  >
                    <span className="site-nav-group-icon" aria-hidden="true">{ICONS[groupIcons[group.id]] ?? ICONS[group.items[0].icon]}</span>
                    <span className="site-nav-menu-label" title={label}>{label}</span>
                    <span className="nav-menu-indicator" aria-hidden="true">
                    {changelogUnseen && group.items.some((l) => l.href === "/whats-new") ? <span className="nav-new-dot" /> : <svg className="site-nav-chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" width="11" height="11" aria-hidden="true">
                      <path d="M5 8 L10 13 L15 8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>}
                    </span>
                  </button>
                  {/* The top bar uses a flyout; the sidebar opens the links in place. */}
                  {open && (
                    <div id={`site-nav-${group.id}`} className="site-nav-pop" aria-label={label}>
                      {group.items.map((l) => renderLink(l, `site-nav-popitem${group.dividersAfter?.includes(l.href) ? ' nav-group-end' : ''}`))}
                    </div>
                  )}
                </div>
              );
            })}

            {loose.map((l) => renderLink(l, 'site-nav-link', l.href === '/support'))}
          </div>

          <HeaderUtilities search={search} onOpen={() => setOpenMenu(null)} />
        </div>
      </nav>
      {/* Holds the fixed nav's place in flow. One height now, so it never changes size
          under the reader. Hidden on mobile, where MobileNavDrawer has its own. Until the
          bar is measured the stylesheet's height stands (an inline 0 moved every desktop
          page down by the bar on hydration: a 0.037 layout shift on each, 2026-10-27). */}
      <div className="site-nav-spacer" style={navHeight ? { height: navHeight } : undefined} aria-hidden="true" />

      <MobileNavDrawer mobileNav={mobileNav} search={search} groups={groups} loose={loose} />
      {/* One pop-up for both bars and the keyboard (Ctrl/Cmd+K, "/"). */}
      <SiteSearchDialog control={search} />
    </>
  );
}
