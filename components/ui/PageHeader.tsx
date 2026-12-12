import type { ReactNode } from 'react';
import BackLink from './BackLink';
import StickyControls from './StickyControls';
import Link from 'next/link';
import SponsoredSlot from './SponsoredSlot';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from './strings';

/** One crumb: a page above this one. */
export interface TrailLink { href: string; label: ReactNode }

interface PageHeaderProps {
  /** Page-specific layout or a shared surface primitive; heading structure stays shared. */
  className?: string;
  /** Where the page sits, when it sits under another page: links to the pages above it
   *  ("Operators", "Game modes"), separated by " / ", in the body face above the title.
   *  Navigation only. The decorative "Rhodes Island // Personnel Archive" line this
   *  replaced said nothing the title did not, on every page, and read as machine-made. */
  trail?: TrailLink[];
  /** The page's one h1. */
  title: ReactNode;
  /** A short lede under the title, in the site's .sub voice. */
  sub?: ReactNode;
  /** Page-wide controls -- search, filters, a primary action -- drawn under the
   *  title in the header's frame. Sticky actions follow the header so its short
   *  height cannot constrain their sticky range. */
  actions?: ReactNode;
  /** Long catalogues: keep compact search/filter controls reachable while scrolling. */
  stickyActions?: boolean;
  /** Less vertical air, for a tool whose first screen should be the tool. The
   *  title stays the same size: slim is spacing, not hierarchy. */
  slim?: boolean;
  /** Tool header with its actions beside the title, keeping the first viewport for content. */
  compact?: boolean;
  /** An id for the h1, when a landmark or a skip link names it. */
  titleId?: string;
  /** A detail page's Back, above the trail and title: to the page before it in this tab, else to the
   *  list it belongs to (`href`, named by `label`). components/ui/BackLink.tsx. */
  back?: { href: string; label: string };
  /** Compact detail trail: Back and the trail share a row above the title. */
  inlineTrail?: boolean;
}

/**
 * The page header every page opens with: an optional trail of parent links, the h1 in Rajdhani
 * 700 uppercase (fluid desktop, 26px on phones), an optional lede and actions, and a --line-soft
 * hairline, all inside the 1320px frame with the --page-gutter.
 *
 * It emits exactly the markup the reference pages (/operators, /gacha) were written
 * with -- a bare <header>, an <h1> -- so the global rules in
 * styles/core/shared.css style it and a page moved onto it cannot drift.
 *
 * Render it as a SIBLING of <main>, never inside it: main has its own gutter, and a
 * header nested in it starts 24px to the right of the content below
 * (tests/browser/page-bounds.spec.ts measures that edge on every route).
 */
export default function PageHeader({ trail, title, sub, actions, stickyActions = false, slim = false, compact = false, titleId, back, inlineTrail = false, className = '' }: PageHeaderProps) {
  const t = useSiteText(COMMON_TEXT);
  // The separators are drawn by CSS (.page-trail li + li::before), so no page spells one.
  const crumbs = trail?.length ? <nav className="page-trail" aria-label={t('trail.label')}><ol>
    {trail.map(crumb => <li key={crumb.href}><Link prefetch={false} href={crumb.href}>{crumb.label}</Link></li>)}
  </ol></nav> : null;
  return (
    <>
    <header className={`page-header${slim ? ' page-header-slim' : ''}${compact ? ' page-header-compact' : ''}${actions && stickyActions ? ' page-header-with-sticky-actions' : ''}${className ? ` ${className}` : ''}`}>
      {inlineTrail ? <div className="page-header-trail">
        {back ? <BackLink href={back.href} label={back.label} /> : null}
        {crumbs}
      </div> : <>
        {back ? <BackLink href={back.href} label={back.label} /> : null}
        {crumbs}
      </>}
      <h1 id={titleId}>{title}</h1>
      {sub ? <p className="sub">{sub}</p> : null}
      {actions && !stickyActions ? <div className="page-header-actions">{actions}</div> : null}
      <SponsoredSlot placement="header" />
    </header>
    {/* Sticky actions sit between the header and <main>, outside both landmarks, so a
        reader jumping by landmark (or skipping to the content) went straight past them.
        Every page that pins its actions pins a search field and its filters (the roster,
        /skins, /synergies, /techniques, the support units, the statistics, the credits),
        which is the search landmark's own definition. */}
    {actions && stickyActions ? <StickyControls className="page-header-sticky-actions"><div className="page-header-actions" role="search" aria-label={t('header.searchFilters')}>{actions}</div></StickyControls> : null}
    </>
  );
}
