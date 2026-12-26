import { canonicalPublicHref } from '@/lib/nav/publicRoutes';
import { pageCatalogue } from '@/lib/routes/catalogue.cjs';
import type { NavigationLayout } from '@/lib/nav/navigationSettings';
import type { LiveLanguage } from '@/lib/i18n/languageModel';

export const managedPages = {
  ccb: {
    href: '/game-modes/ccb',
    title: 'Contingency Contract Battleplan',
    terms: ['CCB', 'Contingency Contract'],
  },
  matrix: {
    href: '/game-modes/hcm',
    title: 'Holographic Combat Matrix',
    terms: ['HCM', 'Holographic Combat Matrix'],
  },
  'operator-comparison': {
    href: '/tools/operator-comparison',
    title: 'Operator Comparison',
    terms: ['Compare operators', 'Operator stats', 'Base stats'],
  },
  // The id predates the Enemies view and stays, so a saved Navigation choice still applies.
  'operator-trends': {
    href: '/tools/trends',
    title: 'Trends',
    terms: ['Operator Trends', 'Enemy Trends', 'Powercreep', 'Operator stats', 'Enemy stats', 'Skill stats', 'Release dates', 'Community stats'],
  },
  dps: {
    href: '/dps-calculator',
    title: 'DPS Calculator',
    terms: ['DPS', 'Damage', 'HPS', 'Healing'],
  },
  is: {
    href: '/game-modes/is',
    title: 'Integrated Strategies',
    terms: ['IS', 'IS planner', 'Roguelike'],
  },
  'endfield-operator-build': {
    href: '/endfield/operator-build',
    title: 'Operator Build Simulator',
    terms: ['Endfield', 'Operator planner', 'Gear', 'Level-up materials'],
  },
  'home-screen': {
    href: '/home-screen',
    title: 'Home Screen',
    terms: ['Home backgrounds', 'UI themes', 'Home screen preview'],
  },
  landship: {
    href: '/landship',
    title: 'Rhodes Island Lobby',
    terms: ['Landship', '3D lobby', '3D homepage'],
  },
} as const;

export type ManagedPage = keyof typeof managedPages;
export const publicNavigationPages = new Set(pageCatalogue.flatMap(page =>
  page.nav?.some(entry => !['hidden', 'profile'].includes(entry.group)) ? [page.route] : []));
export type VisibilityPage = ManagedPage | `/${string}`;
/** These planners stay editable in Admin even while listed, outside Menu layout. */
export function isPlannerPage(id: VisibilityPage): boolean {
  return id === 'is' || id === 'endfield-operator-build';
}

export type VisibilityMode = 'unlisted' | 'listed' | 'scheduled';
export interface PageVisibilitySetting {
  id: VisibilityPage;
  mode: VisibilityMode;
  showAt: number | null;
  hideAt: number | null;
  revision: number;
}

export interface PublicPageVisibility {
  listed: ManagedPage[];
  refreshAfterMs: number;
  unlisted?: string[];
  navigation?: NavigationLayout;
  /** The languages every reader is offered. Absent while the site is English only. */
  languages?: LiveLanguage[];
}

export function isManagedPage(id: unknown): id is ManagedPage {
  return typeof id === 'string' && Object.hasOwn(managedPages, id);
}

function isTime(value: unknown): value is number | null {
  return value === null || typeof value === 'number' && Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());
}

export function validPageVisibility(value: unknown): value is PageVisibilitySetting {
  if (!value || typeof value !== 'object') return false;
  const { id, mode, showAt, hideAt, revision } = value as PageVisibilitySetting;
  if (!(isManagedPage(id) || publicNavigationPages.has(id) && !managedPageForHref(id))
      || !Number.isSafeInteger(revision) || revision < 0 || !isTime(showAt) || !isTime(hideAt)) return false;
  if (mode === 'scheduled') {
    return (showAt !== null || hideAt !== null) && (showAt === null || hideAt === null || showAt < hideAt);
  }
  return (mode === 'listed' || mode === 'unlisted') && showAt === null && hideAt === null;
}

export function pageIsListed({ mode, showAt, hideAt }: PageVisibilitySetting, now: number): boolean {
  return mode === 'listed' || mode === 'scheduled' && (showAt === null || showAt <= now) && (hideAt === null || now < hideAt);
}

export function publicPageVisibility(settings: readonly PageVisibilitySetting[], now: number): PublicPageVisibility {
  let refreshAfterMs = 60_000;
  const listed = settings.filter(setting => pageIsListed(setting, now)).map(setting => setting.id).filter(isManagedPage);
  const unlisted = settings.filter(setting => !isManagedPage(setting.id) && !pageIsListed(setting, now)).map(setting => setting.id);
  for (const setting of settings) {
    for (const time of [setting.showAt, setting.hideAt]) {
      if (time !== null && time > now) refreshAfterMs = Math.min(refreshAfterMs, time - now);
    }
  }
  return { listed, refreshAfterMs, ...(unlisted.length ? { unlisted } : {}) };
}

export function managedPageForHref(href: string): ManagedPage | undefined {
  const route = canonicalPublicHref(href).split(/[?#]/, 1)[0];
  return (Object.keys(managedPages) as ManagedPage[]).find(id => managedPages[id].href === route);
}

export function visibilityId(href: string): VisibilityPage {
  return managedPageForHref(href) ?? canonicalPublicHref(href).split(/[?#]/, 1)[0] as `/${string}`;
}

export function defaultPageVisibility(id: VisibilityPage): PageVisibilitySetting {
  return { id, mode: isManagedPage(id) ? 'unlisted' : 'listed', showAt: null, hideAt: null, revision: 0 };
}

export function pageIsDisclosed(href: string, { listed, unlisted }: { listed: readonly ManagedPage[]; unlisted?: readonly string[] }) {
  const id = visibilityId(href);
  return isManagedPage(id) ? listed.includes(id) : !unlisted?.includes(id);
}
