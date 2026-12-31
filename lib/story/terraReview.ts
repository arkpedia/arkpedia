// Each private build keeps its own atlas, relief tiles, motion and reference gallery.
export const TERRA_REVIEW_ROOT = '/local-terra-v50';
export const TERRA_FALLBACK_ROOT = '/local-terra-fallback-v50';
export const TERRA_INTRO_ROOT = '/local-terra-intro-v6';

/** Only the opted-in preview origin can display private 3D and reference art
 * beyond loopback. The proxy enforces network and request access separately. */
export function canShowTerraReview(
  page: Pick<Location, 'host' | 'hostname' | 'port'> | undefined = typeof window === 'undefined' ? undefined : window.location,
) {
  if (!page || process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1') return false;
  if (['127.0.0.1', 'localhost', '[::1]'].includes(page.hostname)) return true;
  return !!page.port && page.host === process.env.NEXT_PUBLIC_LOCAL_TERRA_LAN_HOST;
}
