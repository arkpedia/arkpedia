import { ContentImg } from '@/components/content/ContentImage';
import { SITE_EDITION } from '@/lib/edition/editions';
import { getEssentialIconPath } from '@/lib/operators/operatorIconPaths';

const staged = SITE_EDITION === 'endfield';
const fallback = '/apple-touch-icon.png';
const logo = getEssentialIconPath('Arkpedia') ?? fallback;

// Keep the release pin and normal asset retries. A failed request can finish
// before hydration, so also check the existing image when the ref attaches.
function recoverMark(image: HTMLImageElement | null) {
  if (image?.complete && !image.naturalWidth && image.getAttribute('src') !== fallback) {
    image.src = fallback;
  }
}

export default function SiteBrandMark({ size = 26 }: { size?: number }) {
  // The standalone export stages the logo itself, without the app's public icons.
  return <ContentImg src={logo} alreadyPinned={staged} width={size} height={size} alt="" className="site-brand-mark-img"
    ref={staged ? undefined : recoverMark} onError={staged ? undefined : event => recoverMark(event.currentTarget)} />;
}
