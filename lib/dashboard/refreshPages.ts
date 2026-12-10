export interface RefreshPageGroup {
  id: 'core' | 'community' | 'polls' | 'database';
  label: string;
  routes: readonly RefreshPage[];
}

export const VERSION_CHECK_PAGES = ['/', '/about', '/support', '/schedule', '/skins', '/stages/browse', '/story'] as const;

export const REFRESH_PAGES = [
  // Core & Home
  '/', '/about', '/support', '/schedule', '/skins', '/stages/browse', '/story', '/whats-new',
  // Community & Live Feeds
  '/world', '/world/videos', '/world/youtube-live', '/world/twitch',
  // Polls & Makers
  '/polls', '/polls/tier-list', '/polls/chart-maker', '/polls/favourite-skins', '/polls/power-scale',
  // Database & Planners
  '/operators', '/enemies', '/music', '/farming', '/operator-planner', '/pull-planner', '/skin-planner', '/dps-calculator', '/game-modes',
] as const;

export type RefreshPage = typeof REFRESH_PAGES[number];

export const PAGE_NAMES: Record<RefreshPage, string> = {
  '/': 'Home',
  '/about': 'About',
  '/support': 'Support',
  '/schedule': 'Schedule',
  '/skins': 'Skins',
  '/stages/browse': 'Stages',
  '/story': 'Story',
  '/whats-new': "What's New",
  '/world': 'World',
  '/world/videos': 'Community Videos',
  '/world/youtube-live': 'YouTube Live',
  '/world/twitch': 'Twitch Live',
  '/polls': 'Polls',
  '/polls/tier-list': 'Tier List Maker',
  '/polls/chart-maker': 'Chart Maker',
  '/polls/favourite-skins': 'Favourite Skins',
  '/polls/power-scale': 'Power Scale',
  '/operators': 'Operators',
  '/enemies': 'Enemies',
  '/music': 'Music',
  '/farming': 'Farming',
  '/operator-planner': 'Operator Planner',
  '/pull-planner': 'Pull Planner',
  '/skin-planner': 'Skin Planner',
  '/dps-calculator': 'DPS Calculator',
  '/game-modes': 'Game Modes',
};

export const REFRESH_PAGE_GROUPS: readonly RefreshPageGroup[] = [
  { id: 'core', label: 'Core & Home', routes: ['/', '/about', '/support', '/schedule', '/skins', '/stages/browse', '/story', '/whats-new'] },
  { id: 'community', label: 'Community & Live Feeds', routes: ['/world', '/world/videos', '/world/youtube-live', '/world/twitch'] },
  { id: 'polls', label: 'Polls & Makers', routes: ['/polls', '/polls/tier-list', '/polls/chart-maker', '/polls/favourite-skins', '/polls/power-scale'] },
  { id: 'database', label: 'Database & Planners', routes: ['/operators', '/enemies', '/music', '/farming', '/operator-planner', '/pull-planner', '/skin-planner', '/dps-calculator', '/game-modes'] },
];

const FORBIDDEN_PREFIXES = new Set(['api', 'dashboard', 'admin-preview', '_next']);

/**
 * Validate and normalize an arbitrary root-relative public route for manual revalidation.
 * Returns null for external URLs, protocol-relative paths, traversal segments, query/hash
 * fragments, or internal/admin routes (`/api/*`, `/dashboard/*`, `/admin-preview`, `/_next/*`).
 */
export function normalizeRefreshPath(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (/[?#\\\s]/.test(trimmed) || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.includes('//')) return null;

  const normalized = trimmed.length > 1 ? trimmed.replace(/\/+$/, '') : '/';
  if (!normalized || normalized.includes('//')) return null;

  const segments = normalized === '/' ? [] : normalized.slice(1).split('/');
  const decodedSegments: string[] = [];
  for (const segment of segments) {
    if (!segment) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      !decoded
      || decoded === '.'
      || decoded === '..'
      || decoded.includes('/')
      || decoded.includes('\\')
      || /[\u0000-\u001f\u007f]/.test(decoded)
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }

  if (decodedSegments.length > 0 && FORBIDDEN_PREFIXES.has(decodedSegments[0].toLowerCase())) {
    return null;
  }

  return normalized;
}

export interface MaintenanceStatus {
  published: string | null;
  checkedAt: string;
  historyAvailable: boolean;
  pages: {
    route: RefreshPage;
    href: string;
    served: string | null;
    lastRefresh: string | null;
    versionChecked?: boolean;
  }[];
}

export interface BatchRefreshSummary {
  succeeded: string[];
  failed: { route: string; error: string }[];
}
