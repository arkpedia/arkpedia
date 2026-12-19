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
  pulls: '/pulls',
  gacha: '/pulls',
  banners: '/pulls',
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

function inferPath(file: string): string | null {
  const normalized = file.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return null;

  if (normalized.startsWith('pages/')) {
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

  const featureMatch = /^(?:components|lib|styles)\/([^/]+)(?:\/|$)/.exec(normalized);
  if (featureMatch) {
    const feature = featureMatch[1].toLowerCase();
    return FEATURE_ROUTES[feature] ?? null;
  }

  return null;
}

export function inferReviewPaths(files: readonly string[]): string[] {
  const inferred: string[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    if (typeof file !== 'string') continue;
    const candidate = inferPath(file);
    if (!candidate || seen.has(candidate)) continue;
    try {
      const [valid] = reviewPaths([candidate]);
      if (valid && !seen.has(valid)) {
        seen.add(valid);
        inferred.push(valid);
        if (inferred.length >= MAX_INFERRED_PATHS) break;
      }
    } catch {
      // Skip paths rejected by reviewPaths validation.
    }
  }

  return inferred.length ? reviewPaths(inferred) : ['/'];
}
