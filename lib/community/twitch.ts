export interface TwitchStream {
  userLogin: string;
  displayName: string;
  title: string;
  gameName: string;
  viewerCount: number;
  thumbnailUrl: string;
  startedAt: string;
  url: string;
}

// In-memory cache for the app access token within a single server
// instance -- avoids requesting a new token on every live-feed refresh.
// Tokens are valid for ~60 days, so a simple module-level
// cache is more than enough here.
let cachedToken: { token: string; expiresAt: number } | null = null;

// Category IDs change rarely; cache this metadata separately from live results.
const CATEGORY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const categories = new Map<string, { id: string; expiresAt: number }>();

async function getAppAccessToken(clientId: string, clientSecret: string): Promise<string | null> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  try {
    const res = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.access_token) return null;
    cachedToken = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in - 60) * 1000, // refresh a minute early
    };
    return cachedToken.token;
  } catch {
    return null;
  }
}

export async function getLiveTwitchStreams(
  categoryName: string,
  limit: number,
  clientId: string | undefined,
  clientSecret: string | undefined
): Promise<TwitchStream[]> {
  // Search can still show videos if Twitch is unavailable.
  return await readLiveTwitchStreams(categoryName, limit, clientId, clientSecret) ?? [];
}

/** null means the category could not be checked. An empty array is a successful check. */
export async function readLiveTwitchStreams(
  categoryName: string,
  limit: number,
  clientId: string | undefined,
  clientSecret: string | undefined
): Promise<TwitchStream[] | null> {
  if (!clientId || !clientSecret || !categoryName) return null;

  const token = await getAppAccessToken(clientId, clientSecret);
  if (!token) return null;

  const headers = {
    'Client-Id': clientId,
    Authorization: `Bearer ${token}`,
  };

  // Resolve the category/game name only when its cached metadata has expired.
  const cachedCategory = categories.get(categoryName);
  let gameId = cachedCategory && cachedCategory.expiresAt > Date.now()
    ? cachedCategory.id : null;
  if (!gameId) {
    try {
      const gameRes = await fetch(
        `https://api.twitch.tv/helix/games?name=${encodeURIComponent(categoryName)}`,
        { headers, cache: 'no-store', signal: AbortSignal.timeout(5000) }
      );
      if (!gameRes.ok) {
        if (gameRes.status === 401) cachedToken = null;
        return null;
      }
      const gameData = await gameRes.json();
      const game = gameData.data?.[0];
      if (game?.name && game.name.toLowerCase() !== categoryName.toLowerCase()) return null;
      gameId = game?.id || null;
      if (gameId) categories.set(categoryName, { id: gameId, expiresAt: Date.now() + CATEGORY_CACHE_TTL_MS });
    } catch {
      return null;
    }
  }
  if (!gameId) return null;

  const streams: TwitchStream[] = [];
  try {
    const res = await fetch(
      `https://api.twitch.tv/helix/streams?game_id=${gameId}&first=${Math.min(limit, 100)}`,
      { headers, cache: 'no-store', signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) {
      if (res.status === 401) cachedToken = null;
      return null;
    }
    const data = await res.json();
    if (!Array.isArray(data.data)) return null;
    for (const item of data.data) {
      // Never label a different category or a non-live entry as live in this edition.
      if (item.type !== 'live' || item.game_id !== gameId) continue;
      streams.push({
        userLogin: item.user_login,
        displayName: item.user_name,
        title: item.title,
        gameName: item.game_name,
        viewerCount: item.viewer_count,
        thumbnailUrl: (item.thumbnail_url as string).replace('{width}', '440').replace('{height}', '248'),
        startedAt: item.started_at,
        url: `https://www.twitch.tv/${item.user_login}`,
      });
    }
  } catch {
    return null;
  }

  return streams;
}
