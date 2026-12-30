import { canonicalPublicHref } from '../nav/publicRoutes';
import { reviewPaths } from './types';

const MAX_INFERRED_PATHS = 8;

const FEATURE_ROUTES: Record<string, string> = {
  dashboard: '/admin-preview',
  'release-queue': '/admin-preview',
  'site-updates': '/admin-preview',
  'skin-shop-review': '/admin-preview',
  'page-visibility': '/admin-preview',
  sponsors: '/admin-preview',
  ccb: '/game-modes/ccb',
  dps: '/dps-calculator',
  pulls: '/pull-planner',
  gacha: '/gacha-simulator',
  banners: '/pull-planner',
  changelog: '/whats-new',
  operators: '/operators',
  schedule: '/events',
  events: '/events',
  skins: '/skins',
  'skin-planner': '/skins',
  base: '/base',
  music: '/music',
  stages: '/stages',
  enemies: '/stages',
  world: '/world',
  'offline-events': '/world',
  community: '/world',
  polls: '/polls',
  home: '/',
};

// A shared feature can serve several pages, or live under another tool's folder.
// Match the owning path before the folder defaults (e.g. recruitmentCertificates
// belongs to the Pull Planner, not the recruitment calculator).
const SHARED_ROUTES: readonly [RegExp, readonly string[]][] = [
  [/^(?:components|styles)\/recruitment\/|^lib\/gacha\/recruitment\w*\.ts$/, ['/recruitment', '/recruitment/popout']],
  [/^lib\/minigames\/recruitment\w*\.ts$/, ['/games/recruitment-guesser']],
  [/^lib\/gacha\/(?:bannerSchedule|gachaBannerWindows)\.ts$/, ['/schedule', '/pull-planner']],
  [/^lib\/gacha\/(?:bannerDisplayName|bannerTimingLabel)\.ts$/, ['/schedule', '/pull-planner', '/gacha-simulator']],
];

function pagePath(normalized: string): string | null {
  const rest = normalized.slice('pages/'.length);
  if (!/\.(?:tsx?|jsx?)$/i.test(rest)) return null;
  if (/^(?:api|dashboard|dev)\//i.test(rest) || /^_/i.test(rest) || /^(?:404|500|sitemap\.xml)\./i.test(rest)) {
    return null;
  }
  const withoutExt = rest.replace(/\.(?:tsx?|jsx?)$/i, '');
  const segments = withoutExt.split('/');
  const staticSegments: string[] = [];
  for (const segment of segments) {
    if (segment.startsWith('[') && segment.endsWith(']')) break;
    staticSegments.push(segment);
  }
  if (staticSegments[staticSegments.length - 1] === 'index') {
    staticSegments.pop();
  }
  return staticSegments.length ? '/' + staticSegments.join('/') : '/';
}

export function inferReviewPaths(files: readonly string[]): string[] {
  const specific: string[] = [];
  const folders: string[] = [];
  for (const file of files) {
    if (typeof file !== 'string') continue;
    const normalized = file.replace(/\\/g, '/').replace(/^\/+/, '');
    if (normalized.startsWith('pages/')) {
      const page = pagePath(normalized);
      if (page) specific.push(page);
      continue;
    }
    const owner = SHARED_ROUTES.find(([pattern]) => pattern.test(normalized));
    if (owner) {
      specific.push(...owner[1]);
      continue;
    }
    const feature = /^(?:components|lib|styles)\/([^/]+)(?:\/|$)/.exec(normalized)?.[1].toLowerCase();
    if (feature && Object.hasOwn(FEATURE_ROUTES, feature)) folders.push(FEATURE_ROUTES[feature]);
  }

  // GitHub lists files alphabetically. Keep What's new behind the affected pages
  // even when its entry is the first file, and cap only after canonicalization.
  const inferred = new Set<string>();
  for (const candidate of [...specific, ...folders]) {
    try {
      const [valid] = reviewPaths([canonicalPublicHref(candidate)]);
      inferred.add(valid);
    } catch {
      // Ignore invalid or private destinations without losing the other pages.
    }
  }
  if (inferred.delete('/whats-new')) inferred.add('/whats-new');
  return inferred.size ? [...inferred].slice(0, MAX_INFERRED_PATHS) : ['/'];
}
