// Shared by the lobby and the response policy in the site Worker. Only add
// public reader pages here. New navigation entries must not opt in by default.
const readerPaths = new Set([
  '/about', '/artists', '/base', '/community/projects', '/community/statistics',
  '/community/support-units', '/credits', '/dps-calculator', '/enemies', '/farming',
  '/gacha-simulator', '/game-modes', '/games', '/home-screen', '/manga', '/music',
  '/obtain-method', '/operator-planner', '/operators', '/polls', '/polls/chart-maker',
  '/polls/power-scale', '/polls/tier-list', '/privacy', '/pull-planner', '/recruitment',
  '/reward-tracker', '/schedule', '/selector-tickets', '/skin-planner', '/skins',
  '/stages', '/story', '/story/read', '/support', '/synergies', '/techniques',
  '/tools/operator-comparison', '/tools/trends', '/voice-actors', '/whats-new',
  '/world', '/world/twitch', '/world/videos', '/world/youtube-live',
]);

/** Takes the encoded pathname from a URL. The only variable routes are the
 * two reader detail pages, each with one unambiguous path segment. */
export function canFramePath(pathname) {
  if (readerPaths.has(pathname)) return true;
  const detail = /^\/(?:events|operators)\/([^/]+)$/.exec(pathname);
  if (!detail) return false;
  try {
    const name = decodeURIComponent(detail[1]);
    return name !== '.' && name !== '..' && !/[/\\%?#\p{Cc}]/u.test(name);
  } catch {
    return false;
  }
}
