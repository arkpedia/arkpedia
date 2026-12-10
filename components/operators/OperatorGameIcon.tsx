import { useContentUrl } from '@/lib/content/context';
import { ContentImg } from '@/components/content/ContentImage';
import { getEssentialIconPath } from '@/lib/operators/operatorIconPaths';
import { CSSProperties, useRef } from 'react';
import { useAssetUrl } from '@/lib/assets/assetRetry';

/**
 * Which picture to draw: a file, or an essential icon by its English name ("Elite 2",
 * "Potential 3", "M3"). Never the label: the label is reader-facing and translated, so a
 * picture looked up from it would vanish in every language but English.
 */
type IconSource = { src: string; essential?: never } | { essential: string; src?: never };

/** Existing game artwork, with readable ink in both themes and a named tooltip. */
export default function OperatorGameIcon({ label, src, essential, size = 28, color = false }: {
  label: string; size?: number; color?: boolean;
} & IconSource) {
  const url = useContentUrl();
  const path = url(src ?? getEssentialIconPath(essential) ?? '');
  // A mask has no error event: a false 404 is looked at once it is shown (lib/assets/assetRetry.ts).
  const maskRef = useRef<HTMLSpanElement>(null);
  const mask = useAssetUrl(path, maskRef);
  const style: CSSProperties = { width: size, height: size, display: 'inline-block', flexShrink: 0, verticalAlign: 'middle' };
  return color ? (
    // These badges contain blue details as well as the white rank glyph.
    <ContentImg src={path} alt={label} title={label} width={size} height={size} style={{ ...style, objectFit: 'contain', background: '#18212a', borderRadius: 4, padding: 3 }} />
  ) : <span ref={maskRef} role="img" aria-label={label} title={label} style={{ ...style, backgroundColor: 'currentColor', mask: `url("${mask}") center / contain no-repeat`, WebkitMask: `url("${mask}") center / contain no-repeat` }} />;
}

export const STAT_ICONS: Record<string, string> = {
  hp: 'hp', atk: 'atk', def: 'def', res: 'res', dp: 'cost', block: 'block', interval: 'aspd', redeploy: 'redeploy',
};
