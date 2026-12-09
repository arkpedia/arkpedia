/** Canonical routes; games are listed below only when their pages are present. */
export const GAME_PATHS = {
  operator: '/games/operator-guesser',
  music: '/games/music-guesser',
  palette: '/games/color-palette',
  recruitment: '/games/recruitment-guesser',
  stage: '/games/stage-guesser',
} as const;

/** Shared by the Games hub, in-game links, and site navigation. A game's name and description
 *  are worded by its id (components/minigames/strings.ts `game.<id>.*`). */
export const GAMES = [
  // Operator games.
  {
    id: 'operator',
    href: GAME_PATHS.operator,
    icon: 'guesser',
  },
  // Music games.
  {
    id: 'music',
    href: GAME_PATHS.music,
    icon: 'music',
  },
  // Visual and recruitment games.
  {
    id: 'palette',
    href: GAME_PATHS.palette,
    icon: 'theme',
  },
  {
    id: 'stage',
    href: GAME_PATHS.stage,
    icon: 'stages',
  },
  {
    id: 'recruitment',
    href: GAME_PATHS.recruitment,
    icon: 'recruitment',
  },
] as const;

export function isGamePath(pathname: string): boolean {
  return pathname === '/games' || pathname.startsWith('/games/');
}
