/** Artwork follows the game ID, including the two Endministrator variants. */
export function splashUrl(id: string) {
  return `/endfield/splash/${encodeURIComponent(id)}.webp`;
}

/** The tall card of the game's headhunting results. */
export function gachaUrl(id: string) {
  return `/endfield/gacha/${encodeURIComponent(id)}.webp`;
}

/** The same operator link that Studio's character selector generates. */
export function studioUrl(id: string) {
  return `https://studio.warfarin.wiki/char?id=${encodeURIComponent(id)}`;
}

export interface PotentialArt {
  id: string;
  level: number;
  title?: string;
  artist?: string;
  thumbnail?: string;
}

export function potentialUrl(id: string, thumbnail = false) {
  return `/endfield/potential/${thumbnail ? 'thumb/' : ''}${encodeURIComponent(id)}.webp`;
}

export interface Artwork {
  url: string;
  label: string;
  alt: string;
  thumbnail?: string;
  artist?: string;
  level?: number;
}

export function artworkList(name: string, base: string, portrait: string, potential: PotentialArt[]): Artwork[] {
  const label = base === portrait ? 'Portrait' : 'Splash art';
  return [
    { url: base, label, alt: `${name} ${label.toLowerCase()}`, thumbnail: portrait },
    ...potential.map(({ id, level, title, artist, thumbnail }) => {
      const label = `Potential ${level}${title ? ' · ' + title : ''}`;
      return { url: potentialUrl(id), label, thumbnail, artist, level, alt: `${name} · ${label}` };
    }),
  ];
}

export function stepArtwork(current: number, direction: number, count: number) {
  return (current + direction + count) % count;
}

/** Attribute nodes in the build controls and the printed material plan. */
export const nodeGlyph = 'M12 1 8 5l4 4 4-4ZM5 12l-4 4 4 4 4-4Zm14 0-4 4 4 4 4-4ZM12 9v3m-5 2 5-2 5 2';
